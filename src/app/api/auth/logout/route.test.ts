import { NextRequest } from "next/server";
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { GET, POST } from "./route";
import {
  createMemorySessionStore,
  createSessionService,
  type SessionAuditEvent,
  type SessionService,
} from "@/lib/auth/sessionService";
import { signAuthToken } from "../../../../lib/auth/sessionStore";

/**
 * اختبارات GET/POST /api/auth/logout بخدمة جلسات حقيقية بمخزن ذاكرة
 * (قرار المدير 19 ديسمبر 2026: الجلسات في قاعدة البيانات، والإبطال
 * فوري ويبقى بعد إعادة التشغيل). أحداث التدقيق تُلتقط من كاتب الخدمة.
 */
const sessionTest = vi.hoisted(() => ({
  service: null as unknown as SessionService,
  audits: [] as SessionAuditEvent[],
  now: 0,
}));
vi.mock("@/lib/auth/supabaseSessionStore", () => ({
  getSessionService: () => sessionTest.service,
}));

const ENDPOINT_URL = "http://localhost:3000/api/auth/logout";
const MIN = 60 * 1000;

beforeEach(() => {
  process.env.AUTH_SECRET = "test-only-secret-value";
  sessionTest.now = Date.parse("2026-12-19T16:00:00.000Z");
  sessionTest.audits = [];
  sessionTest.service = createSessionService({
    store: createMemorySessionStore(),
    readSettings: async () => ({ maxMinutes: 60, idleMinutes: 30 }),
    writeAudit: async (event) => {
      sessionTest.audits.push(event);
    },
    getAccountStatus: async () => "active",
    now: () => sessionTest.now,
  });
});

afterEach(() => {
  delete process.env.AUTH_SECRET;
  vi.clearAllMocks();
});

function buildRequest(
  method: "POST" | "GET",
  token?: string,
  body?: Record<string, unknown>,
): NextRequest {
  const headers = new Headers();
  if (token) {
    headers.set("authorization", `Bearer ${token}`);
  }
  if (body !== undefined) {
    headers.set("content-type", "application/json");
  }
  return new NextRequest(ENDPOINT_URL, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

/** سياق مسار فارغ — المعالجات المغلَّفة بـ withErrorHandler تتطلب سياقًا ولا تستخدمه. */
const EMPTY_CONTEXT: { params: Promise<Record<string, string | string[]>> } = {
  params: Promise.resolve({}),
};
const callGET = (request: NextRequest) => GET(request, EMPTY_CONTEXT);
const callPOST = (request: NextRequest) => POST(request, EMPTY_CONTEXT);

describe("POST /api/auth/logout", () => {
  it("1. ينهي الجلسة الحالية ويبطل رمز المصادقة فوراً في أي طلب لاحق (§3.4 + معيار القبول 1 و2 و4)", async () => {
    const { session, token } = await sessionTest.service.createSession({ userId: "usr_vitest_101" });

    const beforeRes = await callGET(buildRequest("GET", token));
    expect(beforeRes.status).toBe(200);

    const logoutRes = await callPOST(buildRequest("POST", token));
    const logoutJson = await logoutRes.json();
    expect(logoutRes.status).toBe(200);
    expect(logoutJson.success).toBe(true);

    const afterRes = await callGET(buildRequest("GET", token));
    const afterJson = await afterRes.json();
    expect(afterRes.status).toBe(401);
    expect(afterJson.error.code).toBe("UNAUTHENTICATED");

    const logoutAudits = sessionTest.audits.filter((event) => event.action === "AUTH_LOGOUT");
    expect(logoutAudits.length).toBe(1);
    expect(logoutAudits[0].sessionId).toBe(session.id);
    expect(logoutAudits[0].actorId).toBe("usr_vitest_101");
    expect(JSON.stringify(logoutAudits)).not.toContain(token);
  });

  it("2. الجلسة المنتهية: GET يعيد SESSION_EXPIRED والخروج بها ينجح 200 (§3.4 #2 + قرار 12)", async () => {
    const { token } = await sessionTest.service.createSession({ userId: "usr_vitest_102" });
    sessionTest.now += 31 * MIN; // انقضت مدة الخمول

    const checkRes = await callGET(buildRequest("GET", token));
    const checkJson = await checkRes.json();
    expect(checkRes.status).toBe(401);
    expect(checkJson.error.code).toBe("SESSION_EXPIRED");

    const logoutRes = await callPOST(buildRequest("POST", token));
    const logoutJson = await logoutRes.json();
    expect(logoutRes.status).toBe(200);
    expect(logoutJson.success).toBe(true);
  });

  it("3. يحافظ على استقلالية جلسات الأجهزة الأخرى عند تسجيل الخروج من الجهاز الحالي (§3.4 #4 + معيار القبول 3)", async () => {
    const deviceA = await sessionTest.service.createSession({ userId: "usr_vitest_103" });
    const deviceB = await sessionTest.service.createSession({ userId: "usr_vitest_103" });

    const logoutARes = await callPOST(buildRequest("POST", deviceA.token));
    expect(logoutARes.status).toBe(200);

    const checkARes = await callGET(buildRequest("GET", deviceA.token));
    expect(checkARes.status).toBe(401);

    const checkBRes = await callGET(buildRequest("GET", deviceB.token));
    const checkBJson = await checkBRes.json();
    expect(checkBRes.status).toBe(200);
    expect(checkBJson.authenticated).toBe(true);
    expect(checkBJson.sessionId).toBe(deviceB.session.id);
  });

  it("4. يرفض الطلب غير المصادق عليه أو غير المطابق للجلسة بـ 401 ويحقق التكافؤ عند التكرار (§3.4 #1 و#3 + معيار القبول 5)", async () => {
    const unauthRes = await callPOST(buildRequest("POST"));
    const unauthJson = await unauthRes.json();
    expect(unauthRes.status).toBe(401);
    expect(unauthJson.success).toBe(false);
    expect(unauthJson.error.code).toBe("UNAUTHENTICATED");

    const sessionOne = await sessionTest.service.createSession({ userId: "usr_vitest_104" });
    const mismatchRes = await callPOST(
      buildRequest("POST", sessionOne.token, { sessionId: "sess_vitest_other" }),
    );
    expect(mismatchRes.status).toBe(401);

    const firstLogout = await callPOST(buildRequest("POST", sessionOne.token));
    expect(firstLogout.status).toBe(200);
    const auditsAfterFirst = sessionTest.audits.filter(
      (event) => event.action === "AUTH_LOGOUT",
    ).length;

    const secondLogout = await callPOST(buildRequest("POST", sessionOne.token));
    const secondJson = await secondLogout.json();
    expect(secondLogout.status).toBe(200);
    expect(secondJson.success).toBe(true);
    expect(
      sessionTest.audits.filter((event) => event.action === "AUTH_LOGOUT").length,
    ).toBe(auditsAfterFirst);
  });

  it("5. رمز حقيقي بلا صف جلسة (منتهٍ أصلاً): الخروج به ينجح 200 تكافؤيًا", async () => {
    const { token: expiredToken } = signAuthToken({
      userId: "usr_vitest_105",
      sessionId: "sess_vitest_expired",
      ttlMs: -10_000,
    });
    const res = await callPOST(buildRequest("POST", expiredToken));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
  });
});

import { NextRequest } from "next/server";
import { describe, expect, it, beforeAll } from "vitest";
import { GET, POST } from "./route";
import { createSession, signAuthToken } from "../../../../lib/auth/sessionStore";
import { getActivityLogs } from "../../../../lib/audit/activityLogger";

const ENDPOINT_URL = "http://localhost:3000/api/auth/logout";

// سرّ التوقيع من البيئة فقط (لا قيمة احتياطية مكتوبة منذ 2026-12-13) —
// الاختبارات تحقن قيمة اختبارية صريحة.
beforeAll(() => {
  process.env.AUTH_SECRET = "test-only-secret-value";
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

describe("POST /api/auth/logout", () => {
  it("1. ينهي الجلسة الحالية ويبطل رمز المصادقة فوراً في أي طلب لاحق (§3.4 + معيار القبول 1 و2 و4)", async () => {
    const { token } = createSession({
      sessionId: "sess_vitest_active_a",
      userId: "usr_vitest_101",
      loginEventId: "evt_login_101",
    });

    const beforeRes = await GET(buildRequest("GET", token));
    expect(beforeRes.status).toBe(200);

    const logsBefore = getActivityLogs().length;
    const logoutRes = await POST(buildRequest("POST", token));
    const logoutJson = await logoutRes.json();

    expect(logoutRes.status).toBe(200);
    expect(logoutJson.success).toBe(true);

    const afterRes = await GET(buildRequest("GET", token));
    expect(afterRes.status).toBe(401);

    const logsAfter = getActivityLogs();
    expect(logsAfter.length).toBe(logsBefore + 1);
    const lastLog = logsAfter[logsAfter.length - 1];
    expect(lastLog.eventType).toBe("AUTH_LOGOUT");
    expect(lastLog.sessionId).toBe("sess_vitest_active_a");
    expect(lastLog.userId).toBe("usr_vitest_101");
    expect(JSON.stringify(lastLog)).not.toContain(token);
  });

  it("2. يعالج الجلسة منتهية الصلاحية أصلاً بإضافة بصمة الرمز لقائمة الإبطال وإرجاع 200 OK (§3.4 #2)", async () => {
    const { token: expiredToken } = signAuthToken({
      userId: "usr_vitest_102",
      sessionId: "sess_vitest_expired",
      ttlMs: -10_000,
    });

    const res = await POST(buildRequest("POST", expiredToken));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
  });

  it("3. يحافظ على استقلالية جلسات الأجهزة الأخرى عند تسجيل الخروج من الجهاز الحالي (§3.4 #4 + معيار القبول 3)", async () => {
    const deviceA = createSession({
      sessionId: "sess_vitest_dev_a",
      userId: "usr_vitest_103",
    });
    const deviceB = createSession({
      sessionId: "sess_vitest_dev_b",
      userId: "usr_vitest_103",
    });

    const logoutARes = await POST(buildRequest("POST", deviceA.token));
    expect(logoutARes.status).toBe(200);

    const checkARes = await GET(buildRequest("GET", deviceA.token));
    expect(checkARes.status).toBe(401);

    const checkBRes = await GET(buildRequest("GET", deviceB.token));
    const checkBJson = await checkBRes.json();
    expect(checkBRes.status).toBe(200);
    expect(checkBJson.authenticated).toBe(true);
    expect(checkBJson.sessionId).toBe("sess_vitest_dev_b");
  });

  it("4. يرفض الطلب غير المصادق عليه أو غير المطابق للجلسة بـ 401 ويحقق التكافؤ عند التكرار (§3.4 #1 و#3 + معيار القبول 5)", async () => {
    const unauthRes = await POST(buildRequest("POST"));
    const unauthJson = await unauthRes.json();
    expect(unauthRes.status).toBe(401);
    expect(unauthJson.success).toBe(false);

    const sessionOne = createSession({
      sessionId: "sess_vitest_one",
      userId: "usr_vitest_104",
    });
    const mismatchRes = await POST(
      buildRequest("POST", sessionOne.token, { sessionId: "sess_vitest_other" }),
    );
    expect(mismatchRes.status).toBe(401);

    const firstLogout = await POST(buildRequest("POST", sessionOne.token));
    expect(firstLogout.status).toBe(200);
    const countAfterFirst = getActivityLogs().length;

    const secondLogout = await POST(buildRequest("POST", sessionOne.token));
    const secondJson = await secondLogout.json();
    expect(secondLogout.status).toBe(200);
    expect(secondJson.success).toBe(true);
    expect(getActivityLogs().length).toBe(countAfterFirst);
  });
});

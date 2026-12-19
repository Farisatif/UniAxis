import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";
import { GET as logoutGET } from "../logout/route";
import { __clearAllAttemptsForTests } from "../../../../lib/auth/rateLimit";
import { hashPassword } from "../../../../lib/auth/password";

/**
 * اختبارات POST /api/auth/login بتمثيل (mock) وحدة عميل admin دون قاعدة
 * بيانات حقيقية، وAUTH_SECRET=test-secret في بيئة الاختبار.
 * كلمة المرور هنا لمستخدم وهمي في الذاكرة فقط (وليست كلمة مرور بذرة SQL).
 */
vi.mock("@/lib/supabase/admin", () => ({ getAdminClient: vi.fn() }));

/**
 * خدمة الجلسات في الاختبار: الخدمة الحقيقية بمخزن ذاكرة (قرار المدير
 * 19 ديسمبر 2026 — الجلسات في قاعدة البيانات) — المسار ينشئ جلسة
 * حقيقية في المخزن المُمثَّل، وGET الخروج يتحقق منها بالمخزن نفسه.
 */
const sessionTest = vi.hoisted(() => ({
  service: null as unknown as SessionService,
  audits: [] as SessionAuditEvent[],
  db: null as FakeDb | null,
}));
vi.mock("@/lib/auth/supabaseSessionStore", () => ({
  getSessionService: () => sessionTest.service,
}));

import { getAdminClient } from "@/lib/supabase/admin";
import {
  createMemorySessionStore,
  createSessionService,
  type SessionAuditEvent,
  type SessionService,
} from "@/lib/auth/sessionService";

const mockedGetAdminClient = vi.mocked(getAdminClient);

const ACTIVE_EMAIL = "login.test@alnasser.edu.ye";
const ACTIVE_PASSWORD = "correct-password-1";
const DISABLED_EMAIL = "login.disabled@alnasser.edu.ye";
const UNKNOWN_EMAIL = "nobody@alnasser.edu.ye";

type Row = Record<string, unknown>;

interface FakeDb {
  users: Row[];
  user_roles: Row[];
  roles: Row[];
  user_departments: Row[];
  academic_departments: Row[];
  auditLogs: Row[];
  /** خطأ إدراج مُصطنع في audit_logs (null = الإدراج ينجح) — لاختبار الفشل المغلق. */
  insertError: { message: string } | null;
}

interface MockQueryBuilder {
  select: (columns?: string) => MockQueryBuilder;
  eq: (column: string, value: unknown) => MockQueryBuilder;
  in: (column: string, values: unknown[]) => MockQueryBuilder;
  maybeSingle: () => Promise<{ data: Row | null; error: null }>;
  insert: (row: Row | Row[]) => Promise<{ data: null; error: { message: string } | null }>;
  then: (resolve: (value: { data: Row[]; error: null }) => void) => void;
}

/** عميل Supabase مُمثَّل: from/select/eq/in/maybeSingle/insert، مع التقاط إدراجات audit_logs. */
function makeMockClient(db: FakeDb): SupabaseClient {
  const client = {
    from(table: string) {
      const source: Row[] =
        table === "audit_logs"
          ? db.auditLogs
          : ((db as unknown as Record<string, Row[]>)[table] ?? []);
      let selected: Row[] = source;
      const builder: MockQueryBuilder = {
        select() {
          return builder;
        },
        eq(column, value) {
          selected = selected.filter((row) => row[column] === value);
          return builder;
        },
        in(column, values) {
          selected = selected.filter((row) => values.includes(row[column]));
          return builder;
        },
        async maybeSingle() {
          return { data: selected[0] ?? null, error: null };
        },
        async insert(row) {
          if (db.insertError) {
            return { data: null, error: db.insertError };
          }
          const rows = Array.isArray(row) ? row : [row];
          db.auditLogs.push(...rows);
          return { data: null, error: null };
        },
        then(resolve) {
          resolve({ data: selected, error: null });
        },
      };
      return builder;
    },
  };
  return client as unknown as SupabaseClient;
}

function buildLoginRequest(
  body: unknown,
  rawBody?: string,
  extraHeaders?: Record<string, string>,
): NextRequest {
  return new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", ...(extraHeaders ?? {}) },
    body: rawBody ?? JSON.stringify(body),
  });
}

function buildLogoutGetRequest(token: string): NextRequest {
  return new NextRequest("http://localhost:3000/api/auth/logout", {
    method: "GET",
    headers: { authorization: `Bearer ${token}` },
  });
}

/**
 * سياق مسار فارغ — معالج الدخول المغلَّف بـ withErrorHandler يتطلب سياقًا
 * (params)، ولا يستخدمه المعالج نفسه.
 */
const EMPTY_CONTEXT: { params: Promise<Record<string, string | string[]>> } = {
  params: Promise.resolve({}),
};

function callLogin(request: NextRequest) {
  return POST(request, EMPTY_CONTEXT);
}

let db: FakeDb;

beforeEach(async () => {
  process.env.AUTH_SECRET = "test-secret";
  __clearAllAttemptsForTests();
  const activeHash = await hashPassword(ACTIVE_PASSWORD);
  db = {
    users: [
      {
        id: "user-active-1",
        full_name: "مستخدم اختبار الدخول",
        email: ACTIVE_EMAIL,
        status: "active",
        password_hash: activeHash,
      },
      {
        id: "user-disabled-1",
        full_name: "مستخدم اختبار معطّل",
        email: DISABLED_EMAIL,
        status: "disabled",
        password_hash: activeHash,
      },
    ],
    user_roles: [{ user_id: "user-active-1", role_id: "role-1", scope_id: null }],
    roles: [{ id: "role-1", name: "test_role", description: "دور اختبار" }],
    user_departments: [
      {
        user_id: "user-active-1",
        department_id: "dept-1",
        membership_status: "active",
      },
    ],
    academic_departments: [{ id: "dept-1", code: "TEST", name: "قسم الاختبار", status: "active" }],
    auditLogs: [],
    insertError: null,
  };
  mockedGetAdminClient.mockReturnValue(makeMockClient(db));

  sessionTest.db = db;
  sessionTest.audits = [];
  sessionTest.service = createSessionService({
    store: createMemorySessionStore(),
    readSettings: async () => ({ maxMinutes: 60, idleMinutes: 30 }),
    writeAudit: async (event) => {
      sessionTest.audits.push(event);
    },
    getAccountStatus: async (userId) => {
      const found = sessionTest.db?.users.find((user) => user.id === userId);
      return typeof found?.status === "string" ? found.status : null;
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("POST /api/auth/login", () => {
  it("1. دخول ناجح: 200 + {token, user:{id,email,name,roles[],departments[]}} + سجل نجاح، وبلا كلمة مرور في أي استجابة أو سجل", async () => {
    const res = await callLogin(
      buildLoginRequest({ email: ACTIVE_EMAIL, password: ACTIVE_PASSWORD }),
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBeUndefined();
    expect(typeof json.token).toBe("string");
    expect(json.token.split(".").length).toBe(2);
    expect(json.user).toEqual({
      id: "user-active-1",
      email: ACTIVE_EMAIL,
      name: "مستخدم اختبار الدخول",
      roles: [{ id: "role-1", name: "test_role" }],
      departments: [{ id: "dept-1", name: "قسم الاختبار" }],
    });
    expect(JSON.stringify(json)).not.toContain(ACTIVE_PASSWORD);

    expect(db.auditLogs.length).toBe(1);
    expect(db.auditLogs[0]).toMatchObject({
      actor_id: "user-active-1",
      action: "AUTH_LOGIN_SUCCESS",
      entity_type: "user",
      entity_id: "user-active-1",
      result: "SUCCESS",
    });
    expect(typeof db.auditLogs[0].id).toBe("string");
    expect(typeof db.auditLogs[0].occurred_at).toBe("string");
    expect(JSON.stringify(db.auditLogs)).not.toContain(ACTIVE_PASSWORD);
  });

  it("2. كلمة مرور خاطئة: 401 INVALID_CREDENTIALS بالرسالة الموحدة + سجل فشل + زيادة العدّاد", async () => {
    const res = await callLogin(
      buildLoginRequest({ email: ACTIVE_EMAIL, password: "wrong-password-9" }),
    );
    const json = await res.json();

    expect(res.status).toBe(401);
    expect(json.error.code).toBe("INVALID_CREDENTIALS");
    expect(json.error.httpStatus).toBe(401);
    expect(json.error.message).toBe("بيانات الدخول غير صحيحة. تحقق من البيانات وحاول مرة أخرى.");
    expect(JSON.stringify(json)).not.toContain("wrong-password-9");

    expect(db.auditLogs.length).toBe(1);
    expect(db.auditLogs[0]).toMatchObject({
      actor_id: "user-active-1",
      action: "AUTH_LOGIN_FAILED",
      entity_type: "user",
      entity_id: "user-active-1",
      result: "FAILED",
    });
  });

  it("3. بريد غير موجود: نفس رمز ورسالة 401 تمامًا دون تمييز عن كلمة المرور الخاطئة", async () => {
    const wrongPasswordRes = await callLogin(
      buildLoginRequest({ email: ACTIVE_EMAIL, password: "wrong-password-9" }),
    );
    const wrongPasswordJson = await wrongPasswordRes.json();

    const unknownRes = await callLogin(
      buildLoginRequest({ email: UNKNOWN_EMAIL, password: "wrong-password-9" }),
    );
    const unknownJson = await unknownRes.json();

    expect(unknownRes.status).toBe(401);
    expect(unknownJson.error.code).toBe("INVALID_CREDENTIALS");
    expect(unknownJson.error.message).toBe(wrongPasswordJson.error.message);
    // جسما الخطأ متطابقان تمامًا عدا requestId (يُولَّد جديدًا لكل طلب).
    expect(unknownJson.error).toEqual(wrongPasswordJson.error);
    expect(unknownJson.success).toBe(wrongPasswordJson.success);

    expect(db.auditLogs.length).toBe(2);
    expect(db.auditLogs[1]).toMatchObject({
      actor_id: null,
      action: "AUTH_LOGIN_FAILED",
      entity_type: "user",
      entity_id: null,
      result: "FAILED",
    });
  });

  it("4. حساب معطّل: 403 ACCOUNT_DISABLED، ويُسجَّل دون زيادة العدّاد (6 محاولات معطّلة كلها 403 لا 429)", async () => {
    for (let i = 0; i < 6; i++) {
      const res = await callLogin(
        buildLoginRequest({ email: DISABLED_EMAIL, password: ACTIVE_PASSWORD }),
      );
      const json = await res.json();
      expect(res.status).toBe(403);
      expect(json.error.code).toBe("ACCOUNT_DISABLED");
      expect(json.error.httpStatus).toBe(403);
      expect(json.error.message).toBe("هذا الحساب معطّل. تواصل مع الإدارة.");
    }
    expect(db.auditLogs.length).toBe(6);
    expect(db.auditLogs.every((row) => row.result === "FAILED")).toBe(true);
  });

  it("5. حقل ناقص: 422 VALIDATION_FAILED مع details لكل حقل", async () => {
    const emptyRes = await callLogin(buildLoginRequest({}));
    const emptyJson = await emptyRes.json();
    expect(emptyRes.status).toBe(422);
    expect(emptyJson.error.code).toBe("VALIDATION_FAILED");
    expect(emptyJson.error.details).toEqual([
      { field: "email", code: "REQUIRED", message: "البريد الجامعي مطلوب." },
      { field: "password", code: "REQUIRED", message: "كلمة المرور مطلوبة." },
    ]);

    const emailOnlyRes = await callLogin(buildLoginRequest({ email: ACTIVE_EMAIL }));
    const emailOnlyJson = await emailOnlyRes.json();
    expect(emailOnlyRes.status).toBe(422);
    expect(emailOnlyJson.error.details).toEqual([
      { field: "password", code: "REQUIRED", message: "كلمة المرور مطلوبة." },
    ]);

    const badEmailRes = await callLogin(
      buildLoginRequest({ email: "not-an-email", password: "x" }),
    );
    const badEmailJson = await badEmailRes.json();
    expect(badEmailRes.status).toBe(422);
    expect(badEmailJson.error.details).toEqual([
      {
        field: "email",
        code: "INVALID",
        message: "صيغة البريد الجامعي غير صحيحة.",
      },
    ]);
  });

  it("6. تجاوز حد المحاولات: 429 بعد 5 فاشلة، وفك الإيقاف بعد 15 دقيقة", async () => {
    vi.useFakeTimers();
    for (let i = 0; i < 5; i++) {
      const res = await callLogin(
        buildLoginRequest({ email: UNKNOWN_EMAIL, password: "wrong-password-9" }),
      );
      expect(res.status).toBe(401);
    }
    const limitedRes = await callLogin(
      buildLoginRequest({ email: UNKNOWN_EMAIL, password: "wrong-password-9" }),
    );
    const limitedJson = await limitedRes.json();
    expect(limitedRes.status).toBe(429);
    expect(limitedJson.error.code).toBe("RATE_LIMITED");
    expect(limitedJson.error.httpStatus).toBe(429);
    expect(limitedJson.error.message).toBe("كثرت المحاولات. انتظر قليلاً ثم أعد المحاولة.");

    vi.advanceTimersByTime(15 * 60 * 1000 + 1000);
    const afterUnlockRes = await callLogin(
      buildLoginRequest({ email: UNKNOWN_EMAIL, password: "wrong-password-9" }),
    );
    expect(afterUnlockRes.status).toBe(401);
  });

  it("7. قبول الرمز في طلب محمي: GET /api/auth/logout برأس Bearer بالرمز الصادر يعيد {authenticated:true, userId, sessionId}", async () => {
    const loginRes = await callLogin(
      buildLoginRequest({ email: ACTIVE_EMAIL, password: ACTIVE_PASSWORD }),
    );
    const loginJson = await loginRes.json();
    expect(loginRes.status).toBe(200);

    const protectedRes = await logoutGET(buildLogoutGetRequest(loginJson.token as string), EMPTY_CONTEXT);
    const protectedJson = await protectedRes.json();
    expect(protectedRes.status).toBe(200);
    expect(protectedJson.authenticated).toBe(true);
    expect(protectedJson.userId).toBe("user-active-1");
    expect(typeof protectedJson.sessionId).toBe("string");
    expect(protectedJson.sessionId.length).toBeGreaterThan(0);
  });

  it("8. غياب AUTH_SECRET: فشل مغلق 500 INTERNAL_ERROR قبل إصدار أي رمز", async () => {
    delete process.env.AUTH_SECRET;
    const res = await callLogin(
      buildLoginRequest({ email: ACTIVE_EMAIL, password: ACTIVE_PASSWORD }),
    );
    const json = await res.json();
    expect(res.status).toBe(500);
    expect(json.error.code).toBe("INTERNAL_ERROR");
  });

  it("9. JSON مشوّه: 400 BAD_REQUEST عبر withErrorHandler", async () => {
    const res = await callLogin(buildLoginRequest(undefined, "{invalid json"));
    const json = await res.json();
    expect(res.status).toBe(400);
    expect(json.error.code).toBe("BAD_REQUEST");
  });

  it("10. فشل إدراج سجل النجاح في audit_logs: 500 INTERNAL_ERROR دون إصدار رمز", async () => {
    db.insertError = { message: "audit insert failed" };
    const res = await callLogin(
      buildLoginRequest({ email: ACTIVE_EMAIL, password: ACTIVE_PASSWORD }),
    );
    const json = await res.json();
    expect(res.status).toBe(500);
    expect(json.error.code).toBe("INTERNAL_ERROR");
    expect(json.token).toBeUndefined();
    expect(db.auditLogs.length).toBe(0);
  });

  it("11. فشل إدراج سجل الفشل في audit_logs: 500 INTERNAL_ERROR بدل 401", async () => {
    db.insertError = { message: "audit insert failed" };
    const res = await callLogin(
      buildLoginRequest({ email: ACTIVE_EMAIL, password: "wrong-password-9" }),
    );
    const json = await res.json();
    expect(res.status).toBe(500);
    expect(json.error.code).toBe("INTERNAL_ERROR");
    expect(db.auditLogs.length).toBe(0);
  });

  it("12. Idempotency-Key: تكرار إرسال الدخول بالمفتاح نفسه يعيد الجلسة والرمز نفسيهما (قرار المدير 10)", async () => {
    const headers = { "idempotency-key": "login-attempt-xyz" };
    const first = await callLogin(
      buildLoginRequest({ email: ACTIVE_EMAIL, password: ACTIVE_PASSWORD }, undefined, headers),
    );
    const firstJson = await first.json();
    const second = await callLogin(
      buildLoginRequest({ email: ACTIVE_EMAIL, password: ACTIVE_PASSWORD }, undefined, headers),
    );
    const secondJson = await second.json();

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(secondJson.token).toBe(firstJson.token);
    const sessions = await sessionTest.service.listActiveSessions("user-active-1");
    expect(sessions.length).toBe(1);
  });
});

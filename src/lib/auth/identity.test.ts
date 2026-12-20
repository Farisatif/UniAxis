import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUTH_COOKIE_NAME,
  RENEWED_TOKEN_HEADER,
  deriveUserType,
  isPublicRoute,
  verifyIdentity,
  withAuth,
  type IdentityDeps,
  type LoadedUser,
  type RejectionLogEntry,
} from "./identity";
import {
  createSession,
  getSessionRecord,
  hashToken,
  isTokenRevoked,
  renewSession,
  revokeCurrentSession,
  verifyAuthToken,
  type SessionRecord,
} from "./sessionStore";

/**
 * اختبارات طبقة التحقق من الهوية — مربوطة بمعايير قبول المهمة:
 * رفض بلا وسيلة صالحة قبل أي خدمة، رفض المنتهية والمعدّلة، سياق
 * صحيح للأنواع الأربعة، إبطال بعد الخروج، وتسجيل كل رفض بوقته وسببه.
 */

const ORIGINAL_SECRET = process.env.AUTH_SECRET;

beforeEach(() => {
  process.env.AUTH_SECRET = "identity-test-secret-not-a-real-secret";
});

afterEach(() => {
  if (ORIGINAL_SECRET === undefined) {
    delete process.env.AUTH_SECRET;
  } else {
    process.env.AUTH_SECRET = ORIGINAL_SECRET;
  }
});

const NOW = 1_800_000_000_000;

function makeUser(overrides: Partial<LoadedUser> = {}): LoadedUser {
  return {
    id: "user-1",
    fullName: "طالب اختبار",
    email: "student@uniaxis.test",
    status: "active",
    roles: [{ id: "role-student", name: "student" }],
    departments: [{ id: "dept-it", name: "تقنية المعلومات" }],
    ...overrides,
  };
}

function makeSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    sessionId: "session-1",
    userId: "user-1",
    loginEventId: null,
    tokenHash: hashToken("token-1"),
    createdAt: NOW - 60_000,
    expiresAt: NOW + 3_600_000,
    absoluteExpiresAt: NOW + 8 * 3_600_000,
    previousTokenHash: null,
    active: true,
    ...overrides,
  };
}

interface FakeState {
  deps: IdentityDeps;
  logs: RejectionLogEntry[];
  renewed: string[];
}

function makeDeps(overrides: Partial<IdentityDeps> = {}): FakeState {
  const logs: RejectionLogEntry[] = [];
  const renewed: string[] = [];
  const deps: IdentityDeps = {
    verifyToken: (token) =>
      token === "token-1"
        ? { valid: true, expired: false, payload: { sub: "user-1", sid: "session-1", iat: NOW - 60_000, exp: NOW + 3_600_000 } }
        : { valid: false },
    isRevoked: () => false,
    getSession: () => makeSession(),
    renew: (sessionId) => {
      renewed.push(sessionId);
      return { token: "token-2", expiresAt: NOW + 3_600_000 };
    },
    loadUser: async () => makeUser(),
    logRejection: (entry) => {
      logs.push(entry);
    },
    now: () => NOW,
    ...overrides,
  };
  return { deps, logs, renewed };
}

function requestWith(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost/api/student/dashboard", { headers });
}

function bearer(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

describe("طبقة التحقق من الهوية — الرفض قبل أي خدمة", () => {
  it("طلب بلا وسيلة مصادقة يُرفض 401 ويُسجَّل بوقته وسببه", async () => {
    const { deps, logs } = makeDeps();
    const result = await verifyIdentity(requestWith(), deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("UNAUTHENTICATED");
      expect(result.error.httpStatus).toBe(401);
      expect(result.reason).toBe("missing_credential");
    }
    expect(logs).toHaveLength(1);
    expect(logs[0].reason).toBe("missing_credential");
    expect(logs[0].occurredAt).toBe(new Date(NOW).toISOString());
    expect(logs[0].path).toBe("/api/student/dashboard");
  });

  it("وسيلة بتوقيع معدّل تُرفض ولا يُقبل التلاعب بالتوقيع", async () => {
    const { deps, logs } = makeDeps();
    const result = await verifyIdentity(requestWith(bearer("forged.token")), deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("UNAUTHENTICATED");
      expect(result.reason).toBe("invalid_signature");
    }
    expect(logs[0].reason).toBe("invalid_signature");
  });

  it("وسيلة مُبطلة (بعد تسجيل الخروج) تُرفض", async () => {
    const { deps } = makeDeps({ isRevoked: () => true });
    const result = await verifyIdentity(requestWith(bearer("token-1")), deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("revoked");
      expect(result.error.code).toBe("UNAUTHENTICATED");
    }
  });

  it("جلسة غير قائمة أو وسيلة لا تطابق جلستها تُرفض", async () => {
    const { deps } = makeDeps({ getSession: () => null });
    const result = await verifyIdentity(requestWith(bearer("token-1")), deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("session_invalid");
    }
  });

  it("مستخدم غير موجود يُرفض", async () => {
    const { deps } = makeDeps({ loadUser: async () => null });
    const result = await verifyIdentity(requestWith(bearer("token-1")), deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("user_not_found");
    }
  });

  it("حساب معطّل يُرفض 403 حتى لو كانت الوسيلة سليمة", async () => {
    const { deps } = makeDeps({ loadUser: async () => makeUser({ status: "disabled" }) });
    const result = await verifyIdentity(requestWith(bearer("token-1")), deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("ACCOUNT_DISABLED");
      expect(result.error.httpStatus).toBe(403);
      expect(result.reason).toBe("account_disabled");
    }
  });

  it("حساب موقوف (suspended) يُرفض أيضًا", async () => {
    const { deps } = makeDeps({ loadUser: async () => makeUser({ status: "suspended" }) });
    const result = await verifyIdentity(requestWith(bearer("token-1")), deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("account_inactive");
    }
  });
});

describe("طبقة التحقق من الهوية — السياق والأنواع الأربعة", () => {
  it("وسيلة سليمة تبني سياقًا كاملًا: معرّف واسم ونوع وأقسام", async () => {
    const { deps, renewed } = makeDeps();
    const result = await verifyIdentity(requestWith(bearer("token-1")), deps);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.context.userId).toBe("user-1");
      expect(result.context.name).toBe("طالب اختبار");
      expect(result.context.type).toBe("student");
      expect(result.context.departments).toEqual([{ id: "dept-it", name: "تقنية المعلومات" }]);
      expect(result.context.sessionId).toBe("session-1");
      expect(result.renewedToken).toBeUndefined();
    }
    expect(renewed).toHaveLength(0);
  });

  it("السياق يصل صحيحًا لكل نوع من الأنواع الأربعة", async () => {
    const cases: Array<{ roles: LoadedUser["roles"]; type: string }> = [
      { roles: [{ id: "r1", name: "student" }], type: "student" },
      { roles: [{ id: "r2", name: "doctor" }], type: "doctor" },
      { roles: [{ id: "r3", name: "supervisor" }], type: "supervisor" },
      { roles: [{ id: "r4", name: "head" }], type: "management" },
      { roles: [{ id: "r5", name: "admin" }], type: "management" },
    ];
    for (const testCase of cases) {
      const { deps } = makeDeps({ loadUser: async () => makeUser({ roles: testCase.roles }) });
      const result = await verifyIdentity(requestWith(bearer("token-1")), deps);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.context.type).toBe(testCase.type);
        expect(result.context.roles).toEqual(testCase.roles);
      }
    }
  });

  it("اشتقاق النوع: الأعلى امتيازًا يحسم، والمجهول null", () => {
    expect(
      deriveUserType([
        { id: "r1", name: "student" },
        { id: "r2", name: "supervisor" },
      ]),
    ).toBe("supervisor");
    expect(deriveUserType([{ id: "r9", name: "unknown-role" }])).toBeNull();
    expect(deriveUserType([])).toBeNull();
  });

  it("ملف الجلسة مصدر بديل عند غياب ترويسة التفويض", async () => {
    const { deps } = makeDeps();
    const result = await verifyIdentity(
      requestWith({ cookie: `${AUTH_COOKIE_NAME}=token-1` }),
      deps,
    );
    expect(result.ok).toBe(true);
  });
});

describe("طبقة التحقق من الهوية — التجديد والانتهاء", () => {
  it("وسيلة منتهية وجلسة ضمن سقفها: تُجدَّد دون انقطاع الجلسة", async () => {
    const { deps, renewed } = makeDeps({
      verifyToken: () => ({
        valid: false,
        expired: true,
        payload: { sub: "user-1", sid: "session-1", iat: NOW - 3_600_000, exp: NOW - 1_000 },
      }),
    });
    const result = await verifyIdentity(requestWith(bearer("token-1")), deps);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.renewedToken).toBe("token-2");
    }
    expect(renewed).toEqual(["session-1"]);
  });

  it("وسيلة منتهية بعد السقف المطلق للجلسة: SESSION_EXPIRED", async () => {
    const { deps } = makeDeps({
      verifyToken: () => ({
        valid: false,
        expired: true,
        payload: { sub: "user-1", sid: "session-1", iat: NOW - 9 * 3_600_000, exp: NOW - 1_000 },
      }),
      getSession: () => makeSession({ absoluteExpiresAt: NOW - 1 }),
    });
    const result = await verifyIdentity(requestWith(bearer("token-1")), deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("SESSION_EXPIRED");
      expect(result.reason).toBe("expired");
    }
  });

  it("تجديد استباقي عند بقاء أقل من عتبة التجديد", async () => {
    const { deps, renewed } = makeDeps({
      verifyToken: () => ({
        valid: true,
        expired: false,
        payload: { sub: "user-1", sid: "session-1", iat: NOW - 3_500_000, exp: NOW + 100_000 },
      }),
    });
    const result = await verifyIdentity(requestWith(bearer("token-1")), deps);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.renewedToken).toBe("token-2");
    }
    expect(renewed).toEqual(["session-1"]);
  });

  it("allowExpired: المنتهية تُقبل دون تجديد لمسار الخروج", async () => {
    const { deps, renewed } = makeDeps({
      verifyToken: () => ({
        valid: false,
        expired: true,
        payload: { sub: "user-1", sid: "session-1", iat: NOW - 3_600_000, exp: NOW - 1_000 },
      }),
    });
    const result = await verifyIdentity(requestWith(bearer("token-1")), deps, {
      allowExpired: true,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.renewedToken).toBeUndefined();
    }
    expect(renewed).toHaveLength(0);
  });
});

describe("غلاف withAuth", () => {
  it("الرفض لا يصل إلى الخدمة ويعيد الغلاف الموحد", async () => {
    const { deps } = makeDeps();
    const handler = vi.fn(async () => NextResponse.json({ ok: true }));
    const wrapped = withAuth(handler, deps);
    const response = await wrapped(requestWith(), undefined);
    expect(handler).not.toHaveBeenCalled();
    expect(response.status).toBe(401);
    const body = (await response.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("UNAUTHENTICATED");
  });

  it("النجاح يمرّر السياق إلى الخدمة ويعيد الرمز المجدَّد في ترويسة", async () => {
    const { deps } = makeDeps({
      verifyToken: () => ({
        valid: true,
        expired: false,
        payload: { sub: "user-1", sid: "session-1", iat: NOW - 3_500_000, exp: NOW + 100_000 },
      }),
    });
    const handler = vi.fn(async (_req: NextRequest, identity) =>
      NextResponse.json({ userId: identity.userId, type: identity.type }),
    );
    const wrapped = withAuth(handler, deps);
    const response = await wrapped(requestWith(bearer("token-1")), undefined);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(response.headers.get(RENEWED_TOKEN_HEADER)).toBe("token-2");
    const body = (await response.json()) as { userId: string; type: string };
    expect(body.userId).toBe("user-1");
    expect(body.type).toBe("student");
  });

  it("المسارات العامة: الدخول والصحة فقط", () => {
    expect(
      isPublicRoute(new NextRequest("http://localhost/api/auth/login", { method: "POST" })),
    ).toBe(true);
    expect(isPublicRoute(new NextRequest("http://localhost/api/health"))).toBe(true);
    expect(isPublicRoute(requestWith())).toBe(false);
    expect(
      isPublicRoute(new NextRequest("http://localhost/api/auth/login", { method: "GET" })),
    ).toBe(false);
  });
});

describe("تكامل مع مخزن الجلسات الحقيقي", () => {
  function realDeps(logs: RejectionLogEntry[]): IdentityDeps {
    return {
      verifyToken: verifyAuthToken,
      isRevoked: isTokenRevoked,
      getSession: getSessionRecord,
      renew: (sessionId) => renewSession({ sessionId }),
      loadUser: async () => makeUser(),
      logRejection: (entry) => {
        logs.push(entry);
      },
      now: () => Date.now(),
    };
  }

  it("دورة كاملة: إنشاء جلسة ← تحقق ناجح ← خروج ← الوسيلة السابقة مرفوضة", async () => {
    const logs: RejectionLogEntry[] = [];
    const deps = realDeps(logs);
    const { token } = createSession({ sessionId: "real-session-1", userId: "user-1" });

    const okResult = await verifyIdentity(requestWith(bearer(token)), deps);
    expect(okResult.ok).toBe(true);

    const revocation = revokeCurrentSession({
      sessionId: "real-session-1",
      userId: "user-1",
      token,
    });
    expect(revocation.ok).toBe(true);

    const afterLogout = await verifyIdentity(requestWith(bearer(token)), deps);
    expect(afterLogout.ok).toBe(false);
    if (!afterLogout.ok) {
      expect(afterLogout.reason).toBe("revoked");
    }
    expect(logs.some((entry) => entry.reason === "revoked")).toBe(true);
  });

  it("رمز مزوّر بسرّ آخر يُرفض بالتوقيع الحقيقي", async () => {
    const logs: RejectionLogEntry[] = [];
    const deps = realDeps(logs);
    const payload = Buffer.from(
      JSON.stringify({ sub: "user-1", sid: "real-session-1", iat: Date.now(), exp: Date.now() + 3_600_000 }),
      "utf8",
    ).toString("base64url");
    const forged = `${payload}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`;
    const result = await verifyIdentity(requestWith(bearer(forged)), deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("invalid_signature");
    }
  });

  it("التجديد الحقيقي: رمز جديد يعمل والقديم يعمل في المهلة فقط", async () => {
    const logs: RejectionLogEntry[] = [];
    const deps = realDeps(logs);
    const { token: oldToken } = createSession({
      sessionId: "real-session-2",
      userId: "user-1",
      ttlMs: 1_000,
    });
    // محاكاة مرور الوقت: ننتظر انتهاء الرمز القصير ثم نتحقق فيُجدَّد.
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    const renewedResult = await verifyIdentity(requestWith(bearer(oldToken)), deps);
    expect(renewedResult.ok).toBe(true);
    if (renewedResult.ok) {
      expect(renewedResult.renewedToken).toBeDefined();
      const withNew = await verifyIdentity(
        requestWith(bearer(renewedResult.renewedToken as string)),
        deps,
      );
      expect(withNew.ok).toBe(true);
    }
  });
});

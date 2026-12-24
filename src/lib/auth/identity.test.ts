import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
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
  revokeCurrentSession,
  touchSession,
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
    lastActivityAt: NOW - 60_000,
    active: true,
    ...overrides,
  };
}

interface FakeState {
  deps: IdentityDeps;
  logs: RejectionLogEntry[];
  touched: string[];
}

function makeDeps(overrides: Partial<IdentityDeps> = {}): FakeState {
  const logs: RejectionLogEntry[] = [];
  const touched: string[] = [];
  const deps: IdentityDeps = {
    verifyToken: (token) =>
      token === "token-1"
        ? {
            valid: true,
            expired: false,
            payload: { sub: "user-1", sid: "session-1", iat: NOW - 60_000, exp: NOW + 3_600_000 },
          }
        : { valid: false },
    isRevoked: () => false,
    getSession: () => makeSession(),
    touch: (sessionId) => {
      touched.push(sessionId);
      return true;
    },
    loadUser: async () => makeUser(),
    logRejection: (entry) => {
      logs.push(entry);
    },
    now: () => NOW,
    ...overrides,
  };
  return { deps, logs, touched };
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
    const { deps, touched } = makeDeps();
    const result = await verifyIdentity(requestWith(bearer("token-1")), deps);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.context.userId).toBe("user-1");
      expect(result.context.name).toBe("طالب اختبار");
      expect(result.context.type).toBe("student");
      expect(result.context.departments).toEqual([{ id: "dept-it", name: "تقنية المعلومات" }]);
      expect(result.context.sessionId).toBe("session-1");
    }
    // طلب ناجح يحدّث وقت آخر نشاط للجلسة.
    expect(touched).toEqual(["session-1"]);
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

  it("ملف الجلسة (cookie) لا يُقبل مصدرًا: الترويسة فقط", async () => {
    const { deps } = makeDeps();
    const result = await verifyIdentity(
      requestWith({ cookie: "uniaxis.auth.token=token-1" }),
      deps,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("missing_credential");
    }
  });
});

describe("طبقة التحقق من الهوية — الانتهاء وآخر نشاط", () => {
  it("وسيلة منتهية تُرفض SESSION_EXPIRED (التجديد ضمن مهام الجلسات)", async () => {
    const { deps, touched } = makeDeps({
      verifyToken: () => ({
        valid: false,
        expired: true,
        payload: { sub: "user-1", sid: "session-1", iat: NOW - 3_600_000, exp: NOW - 1_000 },
      }),
    });
    const result = await verifyIdentity(requestWith(bearer("token-1")), deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("SESSION_EXPIRED");
      expect(result.reason).toBe("expired");
    }
    expect(touched).toHaveLength(0);
  });

  it("طلب ناجح يحدّث وقت آخر نشاط، والمرفوض لا يحدّثه", async () => {
    const { deps, touched } = makeDeps();
    const okResult = await verifyIdentity(requestWith(bearer("token-1")), deps);
    expect(okResult.ok).toBe(true);
    expect(touched).toEqual(["session-1"]);

    const rejected = await verifyIdentity(requestWith(bearer("forged.token")), deps);
    expect(rejected.ok).toBe(false);
    expect(touched).toEqual(["session-1"]);
  });

  it("allowExpired: المنتهية تُقبل دون تجديد لمسار الخروج", async () => {
    const { deps } = makeDeps({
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
  });

  it("allowRevoked: المُبطلة تُقبل لمسار الخروج وحده وتبقى مرفوضة لغيره", async () => {
    const { deps } = makeDeps({ isRevoked: () => true });
    const strict = await verifyIdentity(requestWith(bearer("token-1")), deps);
    expect(strict.ok).toBe(false);
    const forLogout = await verifyIdentity(requestWith(bearer("token-1")), deps, {
      allowExpired: true,
      allowRevoked: true,
    });
    expect(forLogout.ok).toBe(true);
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

  it("النجاح يمرّر السياق إلى الخدمة", async () => {
    const { deps } = makeDeps();
    const handler = vi.fn(async (_req: NextRequest, identity) =>
      NextResponse.json({ userId: identity.userId, type: identity.type }),
    );
    const wrapped = withAuth(handler, deps);
    const response = await wrapped(requestWith(bearer("token-1")), undefined);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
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
      touch: touchSession,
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
      JSON.stringify({
        sub: "user-1",
        sid: "real-session-1",
        iat: Date.now(),
        exp: Date.now() + 3_600_000,
      }),
      "utf8",
    ).toString("base64url");
    const forged = `${payload}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`;
    const result = await verifyIdentity(requestWith(bearer(forged)), deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("invalid_signature");
    }
  });

  it("آخر نشاط حقيقي: طلب ناجح يقدّم lastActivityAt في سجل الجلسة", async () => {
    const logs: RejectionLogEntry[] = [];
    const deps = realDeps(logs);
    const { token, session } = createSession({
      sessionId: "real-session-2",
      userId: "user-1",
    });
    const before = session.lastActivityAt;
    await new Promise((resolve) => setTimeout(resolve, 5));
    const result = await verifyIdentity(requestWith(bearer(token)), deps);
    expect(result.ok).toBe(true);
    const after = getSessionRecord("real-session-2");
    expect(after?.lastActivityAt).toBeGreaterThan(before);
  });
});

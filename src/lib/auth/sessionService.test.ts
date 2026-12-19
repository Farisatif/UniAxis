import { describe, expect, it, beforeEach, afterEach } from "vitest";
import {
  createMemorySessionStore,
  createSessionService,
  summarizeDevice,
  type SessionAuditEvent,
  type SessionService,
  type SessionSettings,
} from "./sessionService";
import { signAuthToken } from "./sessionStore";

/**
 * اختبارات دورة حياة الجلسات (مهمة «إدارة الجلسات» §3.5 + قرارات
 * المدير 19 ديسمبر 2026) — خدمة حقيقية بمخزن ذاكرة وساعة متحكم بها،
 * بلا قاعدة بيانات حقيقية.
 */

const MIN = 60 * 1000;

let now: number;
let settings: SessionSettings;
let audits: SessionAuditEvent[];
let accountStatus: string;
let service: SessionService;

beforeEach(() => {
  process.env.AUTH_SECRET = "session-service-test-secret";
  now = Date.parse("2026-12-19T16:00:00.000Z");
  settings = { maxMinutes: 60, idleMinutes: 30 };
  audits = [];
  accountStatus = "active";
  service = createSessionService({
    store: createMemorySessionStore(),
    readSettings: async () => ({ ...settings }),
    writeAudit: async (event) => {
      audits.push(event);
    },
    getAccountStatus: async () => accountStatus,
    now: () => now,
  });
});

afterEach(() => {
  delete process.env.AUTH_SECRET;
});

describe("إنشاء الجلسة والتحقق منها", () => {
  it("إنشاء: حالة نشطة، انتهاء خمول 30 دقيقة وسقف مطلق 60، والرمز يتحقق", async () => {
    const { session, token, reused } = await service.createSession({ userId: "u1" });
    expect(reused).toBe(false);
    expect(session.status).toBe("active");
    expect(Date.parse(session.expiresAt) - Date.parse(session.issuedAt)).toBe(30 * MIN);
    expect(Date.parse(session.absoluteExpiresAt) - Date.parse(session.issuedAt)).toBe(60 * MIN);
    expect(session.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(session)).not.toContain(token);

    const validation = await service.validateToken(token);
    expect(validation).toEqual({ ok: true, userId: "u1", sessionId: session.id });
  });

  it("رمز بلا جلسة في المخزن أو مزوّر: UNAUTHENTICATED", async () => {
    const { token } = signAuthToken({ userId: "u1", sessionId: "no-such-session" });
    expect(await service.validateToken(token)).toEqual({ ok: false, code: "UNAUTHENTICATED" });
    expect(await service.validateToken("forged.token")).toEqual({
      ok: false,
      code: "UNAUTHENTICATED",
    });
  });
});

describe("انتهاء الخمول والنافذة المنزلقة (§3.5)", () => {
  it("انقضاء مدة الخمول بلا نشاط: SESSION_EXPIRED وتُوسم الجلسة منتهية", async () => {
    const { session, token } = await service.createSession({ userId: "u1" });
    now += 31 * MIN;
    expect(await service.validateToken(token)).toEqual({ ok: false, code: "SESSION_EXPIRED" });
    const listed = await service.listActiveSessions("u1");
    expect(listed.find((row) => row.id === session.id)).toBeUndefined();
  });

  it("النشاط يزلق النافذة، والمدة القصوى سقف مطلق لا يتجاوزه نشاط", async () => {
    const { token } = await service.createSession({ userId: "u1" });
    now += 20 * MIN;
    expect((await service.validateToken(token)).ok).toBe(true);
    now += 25 * MIN; // المجموع 45 — الخمول من آخر نشاط 25 فقط
    expect((await service.validateToken(token)).ok).toBe(true);
    now += 16 * MIN; // المجموع 61 — تجاوز السقف المطلق رغم النشاط
    expect(await service.validateToken(token)).toEqual({ ok: false, code: "SESSION_EXPIRED" });
  });
});

describe("التجديد (§3.5)", () => {
  it("تجديد قبل الانتهاء: رمز محدّث، السابق يُبطل فورًا، والعمل يستمر", async () => {
    const { token } = await service.createSession({ userId: "u1" });
    now += 20 * MIN;
    const renewal = await service.renewSession(token);
    expect(renewal.ok).toBe(true);
    if (!renewal.ok) throw new Error("renewal failed");
    expect(renewal.token).not.toBe(token);
    expect(Date.parse(renewal.expiresAt)).toBe(now + 30 * MIN);
    expect(Date.parse(renewal.absoluteExpiresAt)).toBe(Date.parse("2026-12-19T16:00:00.000Z") + 60 * MIN);

    expect(await service.validateToken(token)).toEqual({ ok: false, code: "UNAUTHENTICATED" });
    expect((await service.validateToken(renewal.token)).ok).toBe(true);
  });

  it("رفض تجديد المنتهية (SESSION_EXPIRED) والمُبطلة (UNAUTHENTICATED)", async () => {
    const expired = await service.createSession({ userId: "u1" });
    now += 31 * MIN;
    expect(await service.renewSession(expired.token)).toEqual({
      ok: false,
      code: "SESSION_EXPIRED",
    });

    const revoked = await service.createSession({ userId: "u1" });
    await service.revokeSession({ token: revoked.token });
    expect(await service.renewSession(revoked.token)).toEqual({
      ok: false,
      code: "UNAUTHENTICATED",
    });
  });

  it("أكثر من 10 تجديدات في 5 دقائق: حدث session.refresh_suspicious واحد", async () => {
    let { token } = await service.createSession({ userId: "u1" });
    for (let i = 0; i < 11; i++) {
      const renewal = await service.renewSession(token);
      if (!renewal.ok) throw new Error("renewal failed");
      token = renewal.token;
      now += 10 * 1000;
    }
    const suspicious = audits.filter((event) => event.action === "session.refresh_suspicious");
    expect(suspicious.length).toBe(1);

    // نافذة جديدة بعد 5 دقائق: العدّاد يتصفر فلا حدث جديد عند تجديدات قليلة.
    now += 6 * MIN;
    for (let i = 0; i < 3; i++) {
      const renewal = await service.renewSession(token);
      if (!renewal.ok) throw new Error("renewal failed");
      token = renewal.token;
    }
    expect(audits.filter((event) => event.action === "session.refresh_suspicious").length).toBe(1);
  });
});

describe("الإبطال (§3.5)", () => {
  it("إبطال يدوي: فوري الأثر، تكافؤ عند التكرار، وحدث AUTH_LOGOUT واحد", async () => {
    const { token } = await service.createSession({ userId: "u1" });
    const first = await service.revokeSession({ token });
    expect(first).toMatchObject({ ok: true, alreadyRevoked: false });
    expect(await service.validateToken(token)).toEqual({ ok: false, code: "UNAUTHENTICATED" });

    const second = await service.revokeSession({ token });
    expect(second).toMatchObject({ ok: true, alreadyRevoked: true });
    expect(audits.filter((event) => event.action === "AUTH_LOGOUT").length).toBe(1);
  });

  it("إبطال كل الجلسات عدا الحالية (تغيير كلمة المرور): الحالية تبقى والباقي يُبطل", async () => {
    const current = await service.createSession({ userId: "u1" });
    const otherA = await service.createSession({ userId: "u1" });
    const otherB = await service.createSession({ userId: "u1" });

    const { revokedCount } = await service.revokeAllSessions({
      userId: "u1",
      exceptSessionId: current.session.id,
    });
    expect(revokedCount).toBe(2);
    expect((await service.validateToken(current.token)).ok).toBe(true);
    expect(await service.validateToken(otherA.token)).toEqual({
      ok: false,
      code: "UNAUTHENTICATED",
    });
    expect(await service.validateToken(otherB.token)).toEqual({
      ok: false,
      code: "UNAUTHENTICATED",
    });
    expect(audits.some((event) => event.action === "SESSION_REVOKE_ALL")).toBe(true);
  });

  it("تعطيل الحساب: التحقق يعيد ACCOUNT_DISABLED ويُبطل الجلسة (FR-010)", async () => {
    const { token } = await service.createSession({ userId: "u1" });
    accountStatus = "disabled";
    expect(await service.validateToken(token)).toEqual({ ok: false, code: "ACCOUNT_DISABLED" });
    accountStatus = "active";
    // الجلسة أُبطلت عند اكتشاف التعطيل — لا تعود حتى لو أعيد تفعيل الحساب.
    expect(await service.validateToken(token)).toEqual({ ok: false, code: "UNAUTHENTICATED" });
  });
});

describe("حد التزامن وعدم التكرار", () => {
  it("الجلسة الرابعة تُبطل الأقدم ولا يُرفض الدخول الجديد (حد 3)", async () => {
    const first = await service.createSession({ userId: "u1" });
    now += 1 * MIN;
    await service.createSession({ userId: "u1" });
    now += 1 * MIN;
    await service.createSession({ userId: "u1" });
    now += 1 * MIN;
    const fourth = await service.createSession({ userId: "u1" });

    expect((await service.validateToken(fourth.token)).ok).toBe(true);
    expect(await service.validateToken(first.token)).toEqual({
      ok: false,
      code: "UNAUTHENTICATED",
    });
    expect((await service.listActiveSessions("u1")).length).toBe(3);
    expect(audits.some((event) => event.action === "SESSION_REVOKED")).toBe(true);
  });

  it("Idempotency-Key: التكرار يعيد الجلسة والرمز نفسيهما دون جلسة ثانية", async () => {
    const first = await service.createSession({ userId: "u1", idempotencyKey: "login-attempt-1" });
    const second = await service.createSession({ userId: "u1", idempotencyKey: "login-attempt-1" });
    expect(second.reused).toBe(true);
    expect(second.session.id).toBe(first.session.id);
    expect(second.token).toBe(first.token);
    expect((await service.listActiveSessions("u1")).length).toBe(1);

    const other = await service.createSession({ userId: "u1", idempotencyKey: "login-attempt-2" });
    expect(other.reused).toBe(false);
    expect(other.session.id).not.toBe(first.session.id);
  });
});

describe("التنظيف والإعدادات واستعلام الإدارة", () => {
  it("التنظيف الكسول: المُبطلة قبل 31 يومًا تُحذف، وقبل 29 يومًا تبقى للتدقيق", async () => {
    const old = await service.createSession({ userId: "u1" });
    await service.revokeSession({ token: old.token });
    now += 29 * 24 * 60 * MIN;
    await service.createSession({ userId: "u1" }); // يطلق التنظيف — 29 يومًا لا حذف بعد
    expect((await service.listActiveSessions("u1")).length).toBe(1);

    now += 2 * 24 * 60 * MIN; // صارت المُبطلة قبل 31 يومًا
    await service.createSession({ userId: "u1" });
    // الجلسة القديمة محذوفة: رمزها لا يجد صفًا فيعود UNAUTHENTICATED.
    expect(await service.validateToken(old.token)).toEqual({
      ok: false,
      code: "UNAUTHENTICATED",
    });
  });

  it("تغيير إعدادات المدد يطبَّق على الجلسات الجديدة فقط (قرار 13)", async () => {
    const { token } = await service.createSession({ userId: "u1" });
    settings = { maxMinutes: 10, idleMinutes: 5 };
    now += 20 * MIN; // أطول من خمول الإعداد الجديد، أقصر من خمول الجلسة المختوم (30)
    expect((await service.validateToken(token)).ok).toBe(true);

    const fresh = await service.createSession({ userId: "u2" });
    expect(Date.parse(fresh.session.absoluteExpiresAt) - Date.parse(fresh.session.issuedAt)).toBe(
      10 * MIN,
    );
    expect(fresh.session.idleTimeoutMinutes).toBe(5);
  });

  it("استعلام الإدارة: الحقول المعتمدة بلا تجزئات رموز، والمنتهية لا تظهر", async () => {
    const { session } = await service.createSession({
      userId: "u1",
      deviceSummary: "Chrome / Windows",
    });
    const listed = await service.listActiveSessions("u1");
    expect(listed.length).toBe(1);
    expect(listed[0]).toMatchObject({
      id: session.id,
      userId: "u1",
      deviceSummary: "Chrome / Windows",
      status: "active",
      statusLabel: "نشطة",
    });
    expect(JSON.stringify(listed)).not.toContain("tokenHash");
    expect(JSON.stringify(listed)).not.toContain(session.tokenHash);
  });
});

describe("ملخص الجهاز", () => {
  it("يحلّل المتصفح والنظام دون تخزين User-Agent الخام", () => {
    const chromeUa =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
    expect(summarizeDevice(chromeUa)).toBe("Chrome / Windows");
    const safariUa =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
    expect(summarizeDevice(safariUa)).toBe("Safari / iOS");
    expect(summarizeDevice(null)).toBeNull();
    expect(summarizeDevice("")).toBeNull();
  });
});

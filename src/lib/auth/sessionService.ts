import crypto from "crypto";
import { hashToken, signTokenPayload, verifyAuthToken } from "./sessionStore";

/**
 * خدمة إدارة الجلسات — دورة حياة جلسة UniAxis كاملة في الخادم
 * (مهمة «إدارة الجلسات»، قرارات المدير 19 ديسمبر 2026).
 *
 * المخزن قاعدة البيانات (جدول user_sessions) لا ذاكرة العملية: الإبطال
 * يبقى بعد إعادة التشغيل وينتشر بين نسخ الخادم. الخدمة تعمل عبر واجهة
 * مخزن قابلة للحقن (Supabase في الإنتاج، ذاكرة في الاختبارات) على نمط
 * خدمة تقديم الطلبات.
 *
 * الحسمات المنفذة حرفيًا:
 * - مدة قصوى 60 دقيقة ومدة خمول 30 دقيقة من إعدادات النظام (مفتاح واحد
 *   للقصوى)، وتُختم القيمتان في صف الجلسة عند إنشائها فلا يؤثر تغيير
 *   الإعدادات في الجلسات القائمة (قرارا 2 و13).
 * - حد التزامن 3 جلسات نشطة؛ عند بلوغه يُبطل الأقدم ولا يُرفض الدخول
 *   الجديد (قرار 3).
 * - التجديد نافذة منزلقة مع النشاط: كل طلب مصادق يحدّث آخر نشاط ويمدّد
 *   الانتهاء، والمدة القصوى سقف مطلق لا يتجاوزه أي تجديد (قرار 4).
 *   ونقطة التجديد المستقلة تدوّر الرمز: تصدر محدّثًا وتُبطل السابق
 *   بتغيير تجزئته المخزنة (قرار 14 + المهمة §3.3).
 * - أكثر من 10 تجديدات في 5 دقائق لجلسة واحدة حدث تدقيق باسم
 *   session.refresh_suspicious (قرار 5).
 * - التنظيف كسول عند الوصول، وحذف المنتهية والمُبطلة بعد 30 يومًا
 *   (قرار 6).
 * - تجزئة SHA-256 للرمز في token_hash — لا رمز خام أبدًا (قرار 8).
 * - Idempotency-Key على الدخول يعيد الجلسة نفسها عند التكرار (قرار 10):
 *   الرمز يُعاد اشتقاقه من حقول الجلسة المخزنة (التوقيع حتمي) ويُتحقق
 *   من تجزئته قبل إعادته.
 * - الجلسة المُبطلة UNAUTHENTICATED والمنتهية SESSION_EXPIRED (قرار 12).
 * - حالة صريحة في عمود status: نشطة/منتهية/مُبطلة (قرار 15) —
 *   الانتقالات: نشطة ← منتهية (انقضاء الخمول أو السقف)، نشطة ← مُبطلة
 *   (خروج/تعطيل حساب/إبطال إداري/تجاوز حد التزامن)، ولا خروج من حالة
 *   نهائية. توثيق كامل في SESSION_MANAGEMENT.md.
 *
 * تعطيل الحساب يطبَّق على الجلسات النشطة (FR-010): التحقق يعيد قراءة
 * حالة الحساب، وغير النشط تُبطل جلسته فورًا ويعود ACCOUNT_DISABLED.
 */

export type SessionStatus = "active" | "expired" | "revoked";

export const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  active: "نشطة",
  expired: "منتهية",
  revoked: "مُبطلة",
};

export interface DbSessionRecord {
  id: string;
  userId: string;
  issuedAt: string;
  /** الانتهاء المنزلق الحالي (آخر نشاط + مدة الخمول، بسقف المدة القصوى). */
  expiresAt: string;
  /** السقف المطلق: الإنشاء + المدة القصوى — لا يتجاوزه أي تجديد. */
  absoluteExpiresAt: string;
  /** مدة الخمول مختومة عند الإنشاء (قرار 13). */
  idleTimeoutMinutes: number;
  lastActivityAt: string;
  status: SessionStatus;
  revokedAt: string | null;
  tokenHash: string;
  deviceSummary: string | null;
  loginIdempotencyKey: string | null;
  renewalsInWindow: number;
  renewalWindowStartedAt: string | null;
}

/** تعارض إدراج (مفتاح عدم تكرار مكرر لجلسة نشطة) — تعالجه الخدمة بإعادة الجلسة القائمة. */
export class SessionStoreConflictError extends Error {
  constructor(message = "تعارض إدراج جلسة: مفتاح عدم تكرار قائم لجلسة نشطة.") {
    super(message);
    this.name = "SessionStoreConflictError";
  }
}

export interface SessionStorePort {
  insert(session: DbSessionRecord): Promise<DbSessionRecord>;
  update(session: DbSessionRecord): Promise<DbSessionRecord>;
  getById(id: string): Promise<DbSessionRecord | null>;
  /** الجلسات النشطة للمستخدم مرتبة بالإنشاء تصاعديًا (الأقدم أولًا). */
  listActiveByUser(userId: string): Promise<DbSessionRecord[]>;
  /** أحدث جلسة بالمفتاح (أيًا كانت حالتها) — الخدمة تحسم إعادة الاستخدام. */
  getByIdempotencyKey(userId: string, key: string): Promise<DbSessionRecord | null>;
  /** حذف المنتهية والمُبطلة التي تجاوز لحظتها النهائية الحد — يعيد عدد المحذوف. */
  deleteTerminalBefore(cutoffIso: string): Promise<number>;
}

export interface SessionSettings {
  maxMinutes: number;
  idleMinutes: number;
}

/** القيم المعتمدة بقرار المدير 19 ديسمبر 2026 — احتياط فقط عند غياب صف الإعداد. */
export const DEFAULT_SESSION_SETTINGS: SessionSettings = { maxMinutes: 60, idleMinutes: 30 };

export const MAX_ACTIVE_SESSIONS = 3;
export const SUSPICIOUS_RENEWAL_LIMIT = 10;
export const SUSPICIOUS_WINDOW_MS = 5 * 60 * 1000;
export const SESSION_RETENTION_DAYS = 30;

export interface SessionAuditEvent {
  actorId: string | null;
  action: string;
  sessionId: string | null;
  result: "SUCCESS" | "FAILED";
}

export interface SessionServiceDeps {
  store: SessionStorePort;
  readSettings: () => Promise<SessionSettings>;
  writeAudit: (event: SessionAuditEvent) => Promise<void>;
  getAccountStatus: (userId: string) => Promise<string | null>;
  now?: () => number;
  idGen?: () => string;
}

export type SessionFailureCode = "UNAUTHENTICATED" | "SESSION_EXPIRED" | "ACCOUNT_DISABLED";

export type SessionValidation =
  | { ok: true; userId: string; sessionId: string }
  | { ok: false; code: SessionFailureCode };

export type SessionRenewal =
  | {
      ok: true;
      token: string;
      sessionId: string;
      expiresAt: string;
      absoluteExpiresAt: string;
    }
  | { ok: false; code: SessionFailureCode };

export interface AdminSessionView {
  id: string;
  userId: string;
  issuedAt: string;
  lastActivityAt: string;
  expiresAt: string;
  absoluteExpiresAt: string;
  deviceSummary: string | null;
  status: SessionStatus;
  statusLabel: string;
}

/**
 * ملخص جهاز محلَّل (متصفح/نظام) من ترويسة User-Agent — لا يُخزَّن الخام
 * أبدًا (قرار المدير 9).
 */
export function summarizeDevice(userAgent: string | null | undefined): string | null {
  if (!userAgent || !userAgent.trim()) {
    return null;
  }
  const ua = userAgent;
  let browser = "متصفح غير معروف";
  if (/Edg\//.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/.test(ua)) browser = "Opera";
  else if (/Firefox\//.test(ua)) browser = "Firefox";
  else if (/Chrome\//.test(ua)) browser = "Chrome";
  else if (/Safari\//.test(ua)) browser = "Safari";

  let os = "نظام غير معروف";
  if (/Windows NT/.test(ua)) os = "Windows";
  else if (/Android/.test(ua)) os = "Android";
  else if (/iPhone|iPad|iPod/.test(ua)) os = "iOS";
  else if (/Mac OS X|Macintosh/.test(ua)) os = "macOS";
  else if (/Linux/.test(ua)) os = "Linux";

  return `${browser} / ${os}`;
}

/** مخزن ذاكرة للاختبارات — نفس واجهة مخزن Supabase وقواعده (تعارض المفتاح النشط). */
export function createMemorySessionStore(): SessionStorePort {
  const byId = new Map<string, DbSessionRecord>();
  const clone = (record: DbSessionRecord): DbSessionRecord => structuredClone(record);
  return {
    async insert(session) {
      if (session.loginIdempotencyKey) {
        const clash = [...byId.values()].some(
          (row) =>
            row.userId === session.userId &&
            row.loginIdempotencyKey === session.loginIdempotencyKey &&
            row.status === "active",
        );
        if (clash) {
          throw new SessionStoreConflictError();
        }
      }
      byId.set(session.id, clone(session));
      return clone(session);
    },
    async update(session) {
      byId.set(session.id, clone(session));
      return clone(session);
    },
    async getById(id) {
      const found = byId.get(id);
      return found ? clone(found) : null;
    },
    async listActiveByUser(userId) {
      return [...byId.values()]
        .filter((row) => row.userId === userId && row.status === "active")
        .sort((a, b) => a.issuedAt.localeCompare(b.issuedAt))
        .map(clone);
    },
    async getByIdempotencyKey(userId, key) {
      const rows = [...byId.values()]
        .filter((row) => row.userId === userId && row.loginIdempotencyKey === key)
        .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
      return rows[0] ? clone(rows[0]) : null;
    },
    async deleteTerminalBefore(cutoffIso) {
      let deleted = 0;
      for (const [id, row] of byId.entries()) {
        const terminalAt =
          row.status === "revoked" ? row.revokedAt : row.status === "expired" ? row.expiresAt : null;
        if (terminalAt && terminalAt < cutoffIso) {
          byId.delete(id);
          deleted += 1;
        }
      }
      return deleted;
    },
  };
}

export function createSessionService(deps: SessionServiceDeps) {
  const { store, readSettings, writeAudit, getAccountStatus } = deps;
  const nowMs = deps.now ?? (() => Date.now());
  const idGen = deps.idGen ?? (() => crypto.randomUUID());

  const iso = (ms: number): string => new Date(ms).toISOString();
  const parse = (value: string): number => Date.parse(value);

  let lastCleanupAt = 0;

  /**
   * تنظيف كسول عند الوصول (قرار 6): حذف المنتهية والمُبطلة بعد 30 يومًا
   * من لحظتها النهائية. مخنوق بمرة كل 10 دقائق لكل نسخة خادم. أعمال
   * صيانة لا أمن: فشلها لا يُسقط الطلب ويُعاد في النافذة التالية —
   * بخلاف مسارات الأمان الفاشلة مغلقًا في هذه الخدمة.
   */
  async function maybeCleanup(now: number): Promise<void> {
    if (now - lastCleanupAt < 10 * 60 * 1000) {
      return;
    }
    lastCleanupAt = now;
    try {
      const cutoff = iso(now - SESSION_RETENTION_DAYS * 24 * 60 * 60 * 1000);
      await store.deleteTerminalBefore(cutoff);
    } catch {
      // صيانة دورية بأفضل جهد — تُعاد المحاولة في النافذة التالية.
    }
  }

  function isPastExpiry(row: DbSessionRecord, now: number): boolean {
    return now >= parse(row.expiresAt) || now >= parse(row.absoluteExpiresAt);
  }

  /** الجلسات النشطة فعليًا: المنقضية تُوسم منتهية وتُحفظ، والباقي مرتب بالأقدم. */
  async function listActivesMarkingExpired(
    userId: string,
    now: number,
  ): Promise<DbSessionRecord[]> {
    const rows = await store.listActiveByUser(userId);
    const actives: DbSessionRecord[] = [];
    for (const row of rows) {
      if (isPastExpiry(row, now)) {
        row.status = "expired";
        await store.update(row);
      } else {
        actives.push(row);
      }
    }
    return actives.sort((a, b) => a.issuedAt.localeCompare(b.issuedAt));
  }

  async function revokeRecord(
    row: DbSessionRecord,
    now: number,
    actorId: string | null,
    auditAction: string,
  ): Promise<void> {
    row.status = "revoked";
    row.revokedAt = iso(now);
    await store.update(row);
    await writeAudit({ actorId, action: auditAction, sessionId: row.id, result: "SUCCESS" });
  }

  /** إعادة اشتقاق رمز جلسة قائمة من حقولها المخزنة والتحقق من تجزئته. */
  function rederiveToken(row: DbSessionRecord): string | null {
    const token = signTokenPayload({
      sub: row.userId,
      sid: row.id,
      iat: parse(row.issuedAt),
      exp: parse(row.absoluteExpiresAt),
    });
    return hashToken(token) === row.tokenHash ? token : null;
  }

  function normalizeIdempotencyKey(key: string | null | undefined): string | null {
    if (!key) return null;
    const trimmed = key.trim();
    // مفتاح أطول من 200 حرف يُتجاهل (لا يُقتطع صامتًا حتى لا تتصادم مفاتيح مختلفة).
    return trimmed.length > 0 && trimmed.length <= 200 ? trimmed : null;
  }

  /**
   * فحوص الجلسة المشتركة بين التحقق والتجديد: توقيع ← صف ← تجزئة ←
   * مُبطلة (UNAUTHENTICATED) ← منتهية (SESSION_EXPIRED) ← حساب معطّل
   * (تُبطل الجلسة ثم ACCOUNT_DISABLED — FR-010).
   */
  async function loadValidSession(
    token: string,
  ): Promise<{ row: DbSessionRecord } | { failure: SessionFailureCode }> {
    const verified = verifyAuthToken(token);
    if (!verified.payload) {
      return { failure: "UNAUTHENTICATED" };
    }
    const { sub, sid } = verified.payload;
    const row = await store.getById(sid);
    if (!row || row.userId !== sub) {
      return { failure: "UNAUTHENTICATED" };
    }
    if (hashToken(token) !== row.tokenHash) {
      // رمز مُدوَّر عنه أو مزوّر التجزئة — لا جلسة صالحة به.
      return { failure: "UNAUTHENTICATED" };
    }
    if (row.status === "revoked") {
      return { failure: "UNAUTHENTICATED" };
    }
    const now = nowMs();
    if (row.status === "expired" || isPastExpiry(row, now)) {
      if (row.status === "active") {
        row.status = "expired";
        await store.update(row);
      }
      return { failure: "SESSION_EXPIRED" };
    }
    const accountStatus = await getAccountStatus(sub);
    if (accountStatus !== "active") {
      row.status = "revoked";
      row.revokedAt = iso(now);
      await store.update(row);
      return { failure: "ACCOUNT_DISABLED" };
    }
    return { row };
  }

  function slideExpiry(row: DbSessionRecord, now: number): void {
    row.lastActivityAt = iso(now);
    row.expiresAt = iso(
      Math.min(now + row.idleTimeoutMinutes * 60 * 1000, parse(row.absoluteExpiresAt)),
    );
  }

  return {
    /**
     * إنشاء جلسة عند دخول ناجح: مدد من الإعدادات مختومة في الصف، حد
     * تزامن 3 بإبطال الأقدم، ومفتاح عدم تكرار يعيد الجلسة نفسها.
     */
    async createSession(input: {
      userId: string;
      deviceSummary?: string | null;
      idempotencyKey?: string | null;
    }): Promise<{ session: DbSessionRecord; token: string; reused: boolean }> {
      const now = nowMs();
      await maybeCleanup(now);
      const key = normalizeIdempotencyKey(input.idempotencyKey);

      if (key) {
        const existing = await store.getByIdempotencyKey(input.userId, key);
        if (existing && existing.status === "active" && !isPastExpiry(existing, now)) {
          const token = rederiveToken(existing);
          if (token) {
            slideExpiry(existing, now);
            const saved = await store.update(existing);
            return { session: saved, token, reused: true };
          }
        }
      }

      const settings = await readSettings();

      const actives = await listActivesMarkingExpired(input.userId, now);
      while (actives.length >= MAX_ACTIVE_SESSIONS) {
        const oldest = actives.shift();
        if (!oldest) break;
        await revokeRecord(oldest, now, input.userId, "SESSION_REVOKED");
      }

      const id = idGen();
      const absoluteMs = now + settings.maxMinutes * 60 * 1000;
      const expiresMs = Math.min(now + settings.idleMinutes * 60 * 1000, absoluteMs);
      const token = signTokenPayload({ sub: input.userId, sid: id, iat: now, exp: absoluteMs });
      const record: DbSessionRecord = {
        id,
        userId: input.userId,
        issuedAt: iso(now),
        expiresAt: iso(expiresMs),
        absoluteExpiresAt: iso(absoluteMs),
        idleTimeoutMinutes: settings.idleMinutes,
        lastActivityAt: iso(now),
        status: "active",
        revokedAt: null,
        tokenHash: hashToken(token),
        deviceSummary: input.deviceSummary ?? null,
        loginIdempotencyKey: key,
        renewalsInWindow: 0,
        renewalWindowStartedAt: null,
      };

      try {
        const saved = await store.insert(record);
        return { session: saved, token, reused: false };
      } catch (error) {
        // سباق إرسال مكرر: الإدراج الثاني يصطدم بالفهرس الفريد فيعيد الجلسة القائمة.
        if (key && error instanceof SessionStoreConflictError) {
          const existing = await store.getByIdempotencyKey(input.userId, key);
          if (existing && existing.status === "active") {
            const replay = rederiveToken(existing);
            if (replay) {
              return { session: existing, token: replay, reused: true };
            }
          }
        }
        throw error;
      }
    },

    /**
     * التحقق من رمز في طلب محمي: فحوص الجلسة ثم انزلاق النشاط (آخر
     * نشاط + تمديد الانتهاء بسقف المدة القصوى).
     */
    async validateToken(token: string): Promise<SessionValidation> {
      const loaded = await loadValidSession(token);
      if ("failure" in loaded) {
        return { ok: false, code: loaded.failure };
      }
      const now = nowMs();
      slideExpiry(loaded.row, now);
      await store.update(loaded.row);
      return { ok: true, userId: loaded.row.userId, sessionId: loaded.row.id };
    },

    /**
     * تجديد الجلسة النشطة: تدوير الرمز (جديد يُصدر والسابق يُبطل بتغيير
     * التجزئة) وتمديد الانتهاء بسقف المدة القصوى. المنتهية والمُبطلة
     * تُرفضان. التجديدات المشبوهة تُسجَّل قبل الحفظ (فشل مغلق).
     */
    async renewSession(token: string): Promise<SessionRenewal> {
      const loaded = await loadValidSession(token);
      if ("failure" in loaded) {
        return { ok: false, code: loaded.failure };
      }
      const row = loaded.row;
      const now = nowMs();

      let windowStart = row.renewalWindowStartedAt ? parse(row.renewalWindowStartedAt) : null;
      let count = row.renewalsInWindow;
      if (windowStart === null || now - windowStart > SUSPICIOUS_WINDOW_MS) {
        windowStart = now;
        count = 1;
      } else {
        count += 1;
      }
      if (count > SUSPICIOUS_RENEWAL_LIMIT) {
        await writeAudit({
          actorId: row.userId,
          action: "session.refresh_suspicious",
          sessionId: row.id,
          result: "SUCCESS",
        });
      }

      const newToken = signTokenPayload({
        sub: row.userId,
        sid: row.id,
        iat: now,
        exp: parse(row.absoluteExpiresAt),
      });
      row.tokenHash = hashToken(newToken);
      row.renewalsInWindow = count;
      row.renewalWindowStartedAt = iso(windowStart);
      slideExpiry(row, now);
      await store.update(row);

      return {
        ok: true,
        token: newToken,
        sessionId: row.id,
        expiresAt: row.expiresAt,
        absoluteExpiresAt: row.absoluteExpiresAt,
      };
    },

    /**
     * إبطال جلسة الرمز نفسه (تسجيل الخروج): فوري الأثر لأن التحقق يقرأ
     * الصف. تكافؤ عند التكرار: المُبطلة أصلًا تنجح دون حدث تدقيق ثانٍ،
     * والمنتهية تنجح بوسمها منتهية. الحفظ قبل التدقيق حتى لا يبقى
     * الإبطال رهين نجاح سجل التدقيق.
     */
    async revokeSession(input: {
      token: string;
      sessionId?: string | null;
    }): Promise<
      { ok: true; alreadyRevoked: boolean; sessionId: string } | { ok: false; code: "UNAUTHENTICATED" }
    > {
      const verified = verifyAuthToken(input.token);
      if (!verified.payload) {
        return { ok: false, code: "UNAUTHENTICATED" };
      }
      const { sub, sid } = verified.payload;
      if (input.sessionId && input.sessionId !== sid) {
        return { ok: false, code: "UNAUTHENTICATED" };
      }
      const row = await store.getById(sid);
      if (!row) {
        // رمز حقيقي بلا صف (قبل الترحيل أو بعد حذف الاحتفاظ): لا يصلح
        // للتحقق أصلًا، فالخروج به ناجح تكافؤيًا.
        return { ok: true, alreadyRevoked: true, sessionId: sid };
      }
      if (row.userId !== sub || hashToken(input.token) !== row.tokenHash) {
        return { ok: false, code: "UNAUTHENTICATED" };
      }
      if (row.status === "revoked") {
        return { ok: true, alreadyRevoked: true, sessionId: sid };
      }
      const now = nowMs();
      if (row.status === "expired" || isPastExpiry(row, now)) {
        if (row.status === "active") {
          row.status = "expired";
          await store.update(row);
        }
        return { ok: true, alreadyRevoked: true, sessionId: sid };
      }
      row.status = "revoked";
      row.revokedAt = iso(now);
      await store.update(row);
      await writeAudit({ actorId: sub, action: "AUTH_LOGOUT", sessionId: sid, result: "SUCCESS" });
      return { ok: true, alreadyRevoked: false, sessionId: sid };
    },

    /**
     * إبطال كل جلسات مستخدم نشطة (حاجة أمنية/تعطيل/تغيير كلمة مرور) —
     * عدا جلسة مستثناة عند تمريرها (قرار 11: تغيير كلمة المرور يبقي
     * الجلسة الحالية).
     */
    async revokeAllSessions(input: {
      userId: string;
      exceptSessionId?: string | null;
      actorId?: string | null;
    }): Promise<{ revokedCount: number }> {
      const now = nowMs();
      const actives = await listActivesMarkingExpired(input.userId, now);
      let revokedCount = 0;
      for (const row of actives) {
        if (input.exceptSessionId && row.id === input.exceptSessionId) {
          continue;
        }
        row.status = "revoked";
        row.revokedAt = iso(now);
        await store.update(row);
        revokedCount += 1;
      }
      if (revokedCount > 0) {
        await writeAudit({
          actorId: input.actorId ?? input.userId,
          action: "SESSION_REVOKE_ALL",
          sessionId: null,
          result: "SUCCESS",
        });
      }
      return { revokedCount };
    },

    /** جلسات مستخدم النشطة لاستعلام الإدارة — بلا تجزئات رموز أبدًا (قرار 7). */
    async listActiveSessions(userId: string): Promise<AdminSessionView[]> {
      const now = nowMs();
      await maybeCleanup(now);
      const actives = await listActivesMarkingExpired(userId, now);
      return actives.map((row) => ({
        id: row.id,
        userId: row.userId,
        issuedAt: row.issuedAt,
        lastActivityAt: row.lastActivityAt,
        expiresAt: row.expiresAt,
        absoluteExpiresAt: row.absoluteExpiresAt,
        deviceSummary: row.deviceSummary,
        status: row.status,
        statusLabel: SESSION_STATUS_LABELS[row.status],
      }));
    },
  };
}

export type SessionService = ReturnType<typeof createSessionService>;

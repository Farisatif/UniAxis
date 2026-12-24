// UniAxis — آلية استعادة الحساب (مهمة «استعادة الحساب»، 19 ديسمبر 2026)
// مكانها المقصود في المستودع: src/lib/auth/recoveryService.mjs
//
// النطاق (نص المهمة الحي): طلب الاستعادة برسالة موحدة لا تكشف وجود الحساب،
// رمز عشوائي قوي يُخزَّن تجزئته فقط وصلاحيته 30 دقيقة وأحادي الاستخدام
// ويُبطل ما قبله، تعيين كلمة مرور جديدة بقواعد القوة وبنفس تجزئة الحسابات
// (scrypt كما في src/lib/auth/password.ts)، إبطال كل الجلسات، وتسجيل حدث
// الاستعادة دون أي أسرار. خارج النطاق: الشاشات، الرسائل النصية، أسئلة
// الأمان، وإعادة التعيين اليدوية من الإدارة.
//
// الاعتماديات تُحقن (users / tokens / mailer / invalidateSessions / audit)
// لتربط في الإنتاج بـ Supabase وخدمة البريد وsessionStore؛ الافتراضي هنا
// مخازن ذاكرة للاختبار. الرمز الصريح يذهب لقناة الإرسال فقط: لا يُخزَّن،
// ولا يُسجَّل في السجلات، ولا يظهر في أي استجابة.

import crypto from "node:crypto";
import { promisify } from "node:util";

export const RECOVERY_CONFIG = {
  tokenTtlMs: 30 * 60 * 1000, // 30 دقيقة (نص المهمة)
  maxRequestsPerWindow: 3, // حد طلبات الاستعادة للحساب
  windowMs: 60 * 60 * 1000, // خلال ساعة
};

/** الرسالة الموحدة دائماً — لا تكشف وجود الحساب من عدمه. */
export const RECOVERY_UNIFORM_MESSAGE =
  "إن كان الحساب موجوداً وفعّالاً، فسيصلك رمز استعادة إلى بريدك الجامعي.";

export class RecoveryServiceError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function fail(code, message) {
  throw new RecoveryServiceError(code, message);
}

// نفس تجزئة الحسابات المعتمدة في password.ts: scrypt N=16384 r=8 p=1
// keylen=64، ملح 16 بايت، الصيغة scrypt$N$r$p$saltHex$hashHex.
const scryptAsync = promisify(crypto.scrypt);
export async function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(16);
  const hash = await scryptAsync(plainPassword, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export async function verifyPassword(plainPassword, storedHash) {
  const parts = String(storedHash ?? "").split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const salt = Buffer.from(parts[4], "hex");
  const expected = Buffer.from(parts[5], "hex");
  if (!salt.length || !expected.length) return false;
  const derived = await scryptAsync(plainPassword, salt, expected.length, {
    N: Number(parts[1]),
    r: Number(parts[2]),
    p: Number(parts[3]),
  });
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

/** قواعد قوة كلمة المرور: 8 أحرف على الأقل، حرف ورقم. */
export function validatePasswordStrength(password) {
  const value = String(password ?? "");
  if (value.length < 8) fail("WEAK_PASSWORD", "كلمة المرور يجب ألا تقل عن 8 أحرف.");
  if (!/[A-Za-z\u0600-\u06FF]/.test(value) || !/\d/.test(value)) {
    fail("WEAK_PASSWORD", "كلمة المرور يجب أن تجمع حرفاً ورقماً على الأقل.");
  }
}

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

/** مخازن ذاكرة افتراضية — نفس واجهات ربط Supabase المقصودة. */
export function createMemoryRecoveryStores(users = []) {
  const userById = new Map(users.map((u) => [u.id, { ...u }]));
  const tokenRows = [];
  return {
    users: {
      async findByIdentifier(identifier) {
        const key = String(identifier).trim().toLowerCase();
        return (
          [...userById.values()].find(
            (u) => u.email?.toLowerCase() === key || u.username?.toLowerCase() === key,
          ) ?? null
        );
      },
      async updatePasswordHash(userId, passwordHash) {
        const user = userById.get(userId);
        if (user) user.passwordHash = passwordHash;
      },
      async getById(userId) {
        return userById.get(userId) ?? null;
      },
    },
    tokens: {
      async insert(row) {
        tokenRows.push({ ...row });
      },
      async invalidateAllForUser(userId, at) {
        for (const row of tokenRows) {
          if (row.userId === userId && !row.usedAt && !row.invalidatedAt) row.invalidatedAt = at;
        }
      },
      async findByHash(tokenHash) {
        return tokenRows.find((r) => r.tokenHash === tokenHash) ?? null;
      },
      async markUsed(tokenHash, at) {
        const row = tokenRows.find((r) => r.tokenHash === tokenHash);
        if (row) row.usedAt = at;
      },
      async countRecentForUser(userId, sinceIso) {
        return tokenRows.filter((r) => r.userId === userId && r.createdAt >= sinceIso).length;
      },
      _rows: tokenRows, // للاختبارات فقط: إثبات أن الصريح غير مخزّن
    },
  };
}

export function createRecoveryService({
  users,
  tokens,
  mailer, // { sendRecoveryToken(email, token) } — قناة الإرسال المعتمدة
  invalidateSessions = async () => {}, // إبطال كل جلسات المستخدم (sessionStore)
  audit = async () => {}, // سجل أنشطة دون أسرار
  now = () => new Date(),
  hashPasswordFn = hashPassword,
} = {}) {
  if (!users || !tokens || !mailer) {
    throw new Error("createRecoveryService يحتاج users وtokens وmailer.");
  }
  // حد الطلبات لكل معرّف (حتى لغير الموجود) حتى لا يُستنزف البريد/النظام.
  const requestLog = new Map();

  return {
    /**
     * طلب الاستعادة: الرد موحد دائماً. لا يُصدر رمز إلا لحساب فعّال،
     * ويُبطل أي رموز سابقة، ويُسلَّم الصريح للبريد فقط.
     */
    async requestRecovery(identifier) {
      const key = String(identifier ?? "")
        .trim()
        .toLowerCase();
      const at = now();
      const recent = (requestLog.get(key) ?? []).filter(
        (t) => at.getTime() - t < RECOVERY_CONFIG.windowMs,
      );
      recent.push(at.getTime());
      requestLog.set(key, recent);
      if (recent.length > RECOVERY_CONFIG.maxRequestsPerWindow) {
        // نفس الرسالة الموحدة — التقييد صامت حتى لا يكشف شيئاً.
        return { message: RECOVERY_UNIFORM_MESSAGE };
      }
      const user = key ? await users.findByIdentifier(key) : null;
      if (user && user.status === "active") {
        await tokens.invalidateAllForUser(user.id, at.toISOString());
        const token = crypto.randomBytes(32).toString("base64url");
        await tokens.insert({
          userId: user.id,
          tokenHash: hashToken(token), // التجزئة فقط — لا الرمز نفسه
          createdAt: at.toISOString(),
          expiresAt: new Date(at.getTime() + RECOVERY_CONFIG.tokenTtlMs).toISOString(),
          usedAt: null,
          invalidatedAt: null,
        });
        await mailer.sendRecoveryToken(user.email, token);
        await audit({ action: "AUTH_RECOVERY_REQUESTED", userId: user.id, at: at.toISOString() });
      }
      return { message: RECOVERY_UNIFORM_MESSAGE };
    },

    /**
     * تعيين كلمة المرور الجديدة: تحقق الرمز وصلاحيته وعدم استخدامه قبل
     * أي تغيير، ثم القوة، ثم التجزئة، ثم إبطال الجلسات، ثم التسجيل.
     */
    async resetPassword(token, newPassword) {
      validatePasswordStrength(newPassword);
      const tokenHash = hashToken(String(token ?? ""));
      const row = await tokens.findByHash(tokenHash);
      const at = now();
      if (!row || row.usedAt || row.invalidatedAt || new Date(row.expiresAt) <= at) {
        fail("INVALID_RECOVERY_TOKEN", "رمز الاستعادة غير صحيح أو منتهي الصلاحية.");
      }
      const user = await users.getById(row.userId);
      if (!user || user.status !== "active") {
        fail("INVALID_RECOVERY_TOKEN", "رمز الاستعادة غير صحيح أو منتهي الصلاحية.");
      }
      await users.updatePasswordHash(user.id, await hashPasswordFn(newPassword));
      await tokens.markUsed(tokenHash, at.toISOString());
      await tokens.invalidateAllForUser(user.id, at.toISOString());
      await invalidateSessions(user.id);
      await audit({ action: "AUTH_PASSWORD_RECOVERED", userId: user.id, at: at.toISOString() });
      return { ok: true, message: "تم تعيين كلمة المرور الجديدة. سجّل الدخول بها." };
    },
  };
}

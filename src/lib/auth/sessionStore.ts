import crypto from "crypto";

/**
 * طبقة الرموز فقط — توقيع وتحقق وتجزئة (HMAC-SHA256، حمولة sub/sid/iat/exp).
 *
 * مخزن الجلسات نفسه انتقل إلى قاعدة البيانات (جدول user_sessions) بقرار
 * المدير في 19 ديسمبر 2026: الإبطال يجب أن يبقى بعد إعادة التشغيل وينتشر
 * بين نسخ الخادم، فلا ذاكرة عملية بعد اليوم. دورة حياة الجلسة كاملة في
 * sessionService.ts؛ وهذا الملف لا يعرف إلا الرمز.
 *
 * مفتاح التوقيع من البيئة فقط — لا قيمة احتياطية مكتوبة أبدًا.
 * غياب AUTH_SECRET فشل مغلق: التوقيع يرمي خطأ إعداد، والتحقق يرفض كل رمز.
 * (أُزيلت القيمة الحرفية المنشورة في موجة إصلاح المدير 2026-12-13.)
 */

export interface TokenPayload {
  sub: string;
  sid: string;
  iat: number;
  exp: number;
}

export interface VerifiedTokenResult {
  valid: boolean;
  expired?: boolean;
  payload?: TokenPayload;
}

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET ?? "";
  if (!secret) {
    throw new Error(
      "مفتاح توقيع المصادقة AUTH_SECRET غير مضبوط — أضفه إلى ‎.env.local‎ (خادم فقط).",
    );
  }
  return secret;
}

function tryGetAuthSecret(): string | null {
  const secret = process.env.AUTH_SECRET ?? "";
  return secret ? secret : null;
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/**
 * توقيع حمولة محددة حرفيًا. التوقيع حتمي: الحمولة نفسها تعطي الرمز نفسه
 * دائمًا — وهو ما يجعل إعادة اشتقاق رمز جلسة قائمة من حقولها المخزنة
 * (sub/sid/iat/exp) ممكنة دون تخزين الرمز الخام أبدًا (قرار المدير 8).
 */
export function signTokenPayload(payload: TokenPayload): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", getAuthSecret())
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

export function signAuthToken(params: { userId: string; sessionId: string; ttlMs?: number }): {
  token: string;
  expiresAt: number;
} {
  const now = Date.now();
  const ttlMs = params.ttlMs ?? 3_600_000;
  const payload: TokenPayload = {
    sub: params.userId,
    sid: params.sessionId,
    iat: now,
    exp: now + ttlMs,
  };
  return {
    token: signTokenPayload(payload),
    expiresAt: payload.exp,
  };
}

export function verifyAuthToken(token: string): VerifiedTokenResult {
  if (!token || typeof token !== "string") {
    return { valid: false };
  }
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false };
  }
  const [encodedPayload, signature] = parts;
  const secret = tryGetAuthSecret();
  if (!secret) {
    // بلا مفتاح بيئة لا يُقبل أي رمز — فشل مغلق لا قبول افتراضي.
    return { valid: false };
  }
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");

  const sigBuf = Buffer.from(signature, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as Partial<TokenPayload>;

    if (
      typeof parsed.sub !== "string" ||
      !parsed.sub ||
      typeof parsed.sid !== "string" ||
      !parsed.sid ||
      typeof parsed.exp !== "number"
    ) {
      return { valid: false };
    }

    const payload: TokenPayload = {
      sub: parsed.sub,
      sid: parsed.sid,
      iat: typeof parsed.iat === "number" ? parsed.iat : Date.now(),
      exp: parsed.exp,
    };

    if (payload.exp <= Date.now()) {
      return { valid: false, expired: true, payload };
    }

    return { valid: true, expired: false, payload };
  } catch {
    return { valid: false };
  }
}

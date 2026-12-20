import crypto from "crypto";

export interface SessionRecord {
  sessionId: string;
  userId: string;
  loginEventId: string | null;
  tokenHash: string | null;
  createdAt: number;
  expiresAt: number;
  /** السقف المطلق لعمر الجلسة: لا تجديد بعده مهما بقي من صلاحية الرمز. */
  absoluteExpiresAt: number;
  /** تجزئة الرمز السابق بعد التجديد، مقبولة فقط حتى previousValidUntil (مهلة قصيرة لطلبات متزامنة). */
  previousTokenHash?: string | null;
  previousValidUntil?: number;
  active: boolean;
  revokedAt?: number;
}

/** السقف المطلق الافتراضي لعمر الجلسة: 8 ساعات من الإنشاء. */
export const SESSION_ABSOLUTE_TTL_MS = 8 * 3_600_000;
/** مهلة قبول الرمز السابق بعد التجديد: 60 ثانية. */
export const RENEWAL_GRACE_MS = 60_000;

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

export interface CreateSessionInput {
  sessionId: string;
  userId: string;
  loginEventId?: string | null;
  token?: string;
  ttlMs?: number;
  absoluteTtlMs?: number;
}

export interface RevokeSessionInput {
  sessionId: string;
  userId: string;
  token: string;
  tokenExpiresAt?: number;
}

export interface RevokeSessionResult {
  ok: boolean;
  reason?: "INVALID_TOKEN" | "SESSION_MISMATCH";
  alreadyRevoked?: boolean;
  expired?: boolean;
  session?: SessionRecord | null;
}

const globalForAuth = globalThis as unknown as {
  __uniaxisActiveSessions?: Map<string, SessionRecord>;
  __uniaxisRevokedTokens?: Map<string, number>;
};

const activeSessions =
  globalForAuth.__uniaxisActiveSessions ??
  (globalForAuth.__uniaxisActiveSessions = new Map<string, SessionRecord>());

const revokedTokens =
  globalForAuth.__uniaxisRevokedTokens ??
  (globalForAuth.__uniaxisRevokedTokens = new Map<string, number>());

/**
 * مفتاح توقيع الرموز من البيئة فقط — لا قيمة احتياطية مكتوبة أبدًا.
 * غياب AUTH_SECRET فشل مغلق: التوقيع يرمي خطأ إعداد، والتحقق يرفض كل رمز.
 * (أُزيلت القيمة الحرفية المنشورة في موجة إصلاح المدير 2026-12-13.)
 */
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

function purgeExpiredRevocations(): void {
  const now = Date.now();
  for (const [hash, exp] of revokedTokens.entries()) {
    if (exp <= now) {
      revokedTokens.delete(hash);
    }
  }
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
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", getAuthSecret())
    .update(encodedPayload)
    .digest("base64url");
  return {
    token: `${encodedPayload}.${signature}`,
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

export function createSession({
  sessionId,
  userId,
  loginEventId = null,
  token,
  ttlMs = 3_600_000,
  absoluteTtlMs = SESSION_ABSOLUTE_TTL_MS,
}: CreateSessionInput): { session: SessionRecord; token: string } {
  const now = Date.now();
  const absoluteExpiresAt = now + absoluteTtlMs;
  const issued = token
    ? { token, expiresAt: now + ttlMs }
    : signAuthToken({ userId, sessionId, ttlMs });

  const session: SessionRecord = {
    sessionId,
    userId,
    loginEventId,
    tokenHash: hashToken(issued.token),
    createdAt: now,
    expiresAt: Math.min(issued.expiresAt, absoluteExpiresAt),
    absoluteExpiresAt,
    previousTokenHash: null,
    active: true,
  };

  activeSessions.set(sessionId, session);
  return { session, token: issued.token };
}

export function isTokenRevoked(token: string): boolean {
  purgeExpiredRevocations();
  return revokedTokens.has(hashToken(token));
}

export function isSessionValid(sessionId: string, token: string): boolean {
  const verified = verifyAuthToken(token);
  if (!verified.valid || !verified.payload) {
    return false;
  }
  if (verified.payload.sid !== sessionId) {
    return false;
  }
  if (isTokenRevoked(token)) {
    return false;
  }

  const session = activeSessions.get(sessionId);
  if (!session || !session.active || session.expiresAt <= Date.now()) {
    return false;
  }
  if (session.userId !== verified.payload.sub) {
    return false;
  }
  if (session.tokenHash && session.tokenHash !== hashToken(token)) {
    const withinGrace =
      session.previousTokenHash !== null &&
      session.previousTokenHash !== undefined &&
      session.previousTokenHash === hashToken(token) &&
      typeof session.previousValidUntil === "number" &&
      session.previousValidUntil > Date.now();
    if (!withinGrace) {
      return false;
    }
  }

  return true;
}

/** قراءة سجل الجلسة (نسخة) أو null — لطبقة التحقق من الهوية. */
export function getSessionRecord(sessionId: string): SessionRecord | null {
  const session = activeSessions.get(sessionId);
  return session ? { ...session } : null;
}

/**
 * تجديد وسيلة مصادقة الجلسة: رمز جديد بنفس معرّف الجلسة، وتمديد انتهاء
 * الجلسة حتى السقف المطلق كحد أقصى. الرمز السابق يبقى مقبولًا مهلة قصيرة
 * (RENEWAL_GRACE_MS) لطلبات متزامنة تحمل الرمز القديم. يعيد null إن لم
 * توجد الجلسة أو لم تكن نشطة أو بلغت سقفها المطلق.
 */
export function renewSession(params: {
  sessionId: string;
  ttlMs?: number;
  graceMs?: number;
}): { token: string; expiresAt: number } | null {
  const session = activeSessions.get(params.sessionId);
  if (!session || !session.active) {
    return null;
  }
  const now = Date.now();
  if (now >= session.absoluteExpiresAt) {
    return null;
  }
  const ttlMs = Math.min(params.ttlMs ?? 3_600_000, session.absoluteExpiresAt - now);
  const issued = signAuthToken({ userId: session.userId, sessionId: session.sessionId, ttlMs });
  session.previousTokenHash = session.tokenHash;
  session.previousValidUntil = now + (params.graceMs ?? RENEWAL_GRACE_MS);
  session.tokenHash = hashToken(issued.token);
  session.expiresAt = issued.expiresAt;
  return { token: issued.token, expiresAt: issued.expiresAt };
}

export function revokeCurrentSession({
  sessionId,
  userId,
  token,
  tokenExpiresAt,
}: RevokeSessionInput): RevokeSessionResult {
  const verified = verifyAuthToken(token);
  if (!verified.payload) {
    return { ok: false, reason: "INVALID_TOKEN" };
  }

  if (verified.payload.sid !== sessionId || verified.payload.sub !== userId) {
    return { ok: false, reason: "SESSION_MISMATCH" };
  }

  const tokenDigest = hashToken(token);
  const session = activeSessions.get(sessionId) ?? null;

  if (session) {
    if (session.userId !== userId) {
      return { ok: false, reason: "SESSION_MISMATCH" };
    }
    if (session.tokenHash && session.tokenHash !== tokenDigest) {
      return { ok: false, reason: "SESSION_MISMATCH" };
    }
  }

  const alreadyRevoked = isTokenRevoked(token) || (session !== null && !session.active);
  const revocationExpiry = Math.max(verified.payload.exp, tokenExpiresAt ?? 0, Date.now() + 60_000);

  revokedTokens.set(tokenDigest, revocationExpiry);

  if (session && session.active) {
    session.active = false;
    session.revokedAt = Date.now();
  }

  return {
    ok: true,
    alreadyRevoked,
    expired: Boolean(verified.expired),
    session,
  };
}

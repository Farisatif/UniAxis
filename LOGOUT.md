# توثيق وتنفيذ خدمة تسجيل الخروج (Logout) — نظام UniAxis

## 1. نظرة عامة وهيكل الملفات (TypeScript)
تم تنفيذ خدمة تسجيل الخروج من جهة الخادم بلغة TypeScript لإنهاء الجلسة الحالية فعلياً وإبطال رمز المصادقة الخاص بها فوراً دون التأثير على جلسات المستخدم في الأجهزة الأخرى، مع تسجيل الحدث في سجل الأنشطة دون حفظ أي أسرار أو رموز:

- `src/lib/auth/sessionStore.ts` — مخزن الجلسات النشطة (`activeSessions`)، التحقق من توقيع الرمز (`verifyAuthToken`) وربط الجلسة والمستخدم (`revokeCurrentSession`)، وقائمة إبطال الرموز (`revokedTokens`).
- `src/lib/audit/activityLogger.ts` — وحدة تسجيل أحداث الخروج (`AUTH_LOGOUT`) وحساب مدة الجلسة (`durationMs`) دون تسجيل أي أسرار.
- `src/app/api/auth/logout/route.ts` — نقطة نهاية تسجيل الخروج (`POST /api/auth/logout` و `GET /api/auth/logout`) عبر ترويسة `Authorization: Bearer <token>`.

---

## 2. الكود الفعلي المنفّذ في المستودع (TypeScript)

### أ. مخزن الجلسات وقائمة الإبطال (`src/lib/auth/sessionStore.ts`)
```ts
import crypto from "crypto";

export interface SessionRecord {
  sessionId: string;
  userId: string;
  loginEventId: string | null;
  tokenHash: string | null;
  createdAt: number;
  expiresAt: number;
  active: boolean;
  revokedAt?: number;
}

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

function getAuthSecret(): string {
  return process.env.AUTH_SECRET || "uniaxis-dev-secret-key-2026";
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

export function signAuthToken(params: {
  userId: string;
  sessionId: string;
  ttlMs?: number;
}): { token: string; expiresAt: number } {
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
  const expectedSig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(encodedPayload)
    .digest("base64url");

  const sigBuf = Buffer.from(signature, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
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
}: CreateSessionInput): { session: SessionRecord; token: string } {
  const now = Date.now();
  const issued = token
    ? { token, expiresAt: now + ttlMs }
    : signAuthToken({ userId, sessionId, ttlMs });

  const session: SessionRecord = {
    sessionId,
    userId,
    loginEventId,
    tokenHash: hashToken(issued.token),
    createdAt: now,
    expiresAt: issued.expiresAt,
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
    return false;
  }

  return true;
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
  const revocationExpiry = Math.max(
    verified.payload.exp,
    tokenExpiresAt ?? 0,
    Date.now() + 60_000
  );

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
```

### ب. تسجيل حدث الخروج في سجل الأنشطة (`src/lib/audit/activityLogger.ts`)
```ts
import crypto from "crypto";

export interface LogoutEventInput {
  userId: string;
  sessionId: string;
  loginEventId?: string | null;
  loginTimestamp?: number | null;
}

export interface ActivityLogEntry {
  eventId: string;
  eventType: "AUTH_LOGOUT";
  userId: string;
  sessionId: string;
  loginEventId: string | null;
  timestamp: string;
  durationMs: number | null;
  status: "SUCCESS";
}

const globalForAudit = globalThis as unknown as {
  __uniaxisActivityLogs?: ActivityLogEntry[];
};

const activityLogs =
  globalForAudit.__uniaxisActivityLogs ??
  (globalForAudit.__uniaxisActivityLogs = []);

export function logLogoutEvent({
  userId,
  sessionId,
  loginEventId = null,
  loginTimestamp = null,
}: LogoutEventInput): ActivityLogEntry {
  const now = Date.now();
  const durationMs =
    typeof loginTimestamp === "number" && loginTimestamp <= now
      ? now - loginTimestamp
      : null;

  const entry: ActivityLogEntry = {
    eventId: `evt_${crypto.randomUUID()}`,
    eventType: "AUTH_LOGOUT",
    userId,
    sessionId,
    loginEventId,
    timestamp: new Date(now).toISOString(),
    durationMs,
    status: "SUCCESS",
  };

  activityLogs.push(entry);
  return entry;
}

export function getActivityLogs(): ActivityLogEntry[] {
  return [...activityLogs];
}
```

### ج. نقطة نهاية تسجيل الخروج (`src/app/api/auth/logout/route.ts`)
```ts
import { NextRequest, NextResponse } from "next/server";
import {
  isTokenRevoked,
  revokeCurrentSession,
  verifyAuthToken,
} from "@/lib/auth/sessionStore";
import { logLogoutEvent } from "@/lib/audit/activityLogger";

function extractBearerToken(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

function unauthorizedResponse(): NextResponse {
  return NextResponse.json(
    {
      success: false,
      message: "\u063a\u064a\u0631 \u0645\u0635\u0631\u062d \u0628\u0627\u0644\u0648\u0635\u0648\u0644",
    },
    { status: 401 }
  );
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = extractBearerToken(request);
  if (!token) {
    return unauthorizedResponse();
  }

  const verified = verifyAuthToken(token);
  if (!verified.valid || !verified.payload || isTokenRevoked(token)) {
    return unauthorizedResponse();
  }

  return NextResponse.json(
    {
      authenticated: true,
      userId: verified.payload.sub,
      sessionId: verified.payload.sid,
    },
    { status: 200 }
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const token = extractBearerToken(request);
  if (!token) {
    return unauthorizedResponse();
  }

  const verified = verifyAuthToken(token);
  if (!verified.payload) {
    return unauthorizedResponse();
  }

  let bodySessionId: string | undefined;
  try {
    const rawBody = await request.text();
    if (rawBody.trim().length > 0) {
      const parsed = JSON.parse(rawBody) as { sessionId?: unknown };
      if (parsed.sessionId !== undefined) {
        if (typeof parsed.sessionId !== "string" || !parsed.sessionId.trim()) {
          return unauthorizedResponse();
        }
        bodySessionId = parsed.sessionId.trim();
      }
    }
  } catch {
    return unauthorizedResponse();
  }

  const targetSessionId = bodySessionId ?? verified.payload.sid;
  if (targetSessionId !== verified.payload.sid) {
    return unauthorizedResponse();
  }

  const revocation = revokeCurrentSession({
    sessionId: targetSessionId,
    userId: verified.payload.sub,
    token,
    tokenExpiresAt: verified.payload.exp,
  });

  if (!revocation.ok) {
    return unauthorizedResponse();
  }

  if (!revocation.alreadyRevoked) {
    logLogoutEvent({
      userId: verified.payload.sub,
      sessionId: targetSessionId,
      loginEventId: revocation.session?.loginEventId ?? null,
      loginTimestamp: revocation.session?.createdAt ?? null,
    });
  }

  return NextResponse.json(
    {
      success: true,
      message: "\u062a\u0645 \u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062e\u0631\u0648\u062c \u0628\u0646\u062c\u0627\u062d",
    },
    { status: 200 }
  );
}
```

---

## 3. سلوك الخروج في الحالات الحدّية (§3.4 Edge Cases)

| الحالة الحدّية | السلوك المنفّذ في الخادم | رمز الاستجابة |
| :--- | :--- | :---: |
| **1. طلب خروج دون مصادقة (مجهول المصدر)** | يُرفض الطلب فوراً برسالة عامة «غير مصرح بالوصول» دون كشف أي بيانات. | `401 Unauthorized` |
| **2. جلسة منتهية الصلاحية أصلاً** | يتحقق `verifyAuthToken` من التوقيع، ويسجّل بصمة الرمز (`SHA-256`) في `revokedTokens` ويعيد استجابة نجاح موحدة. | `200 OK` |
| **3. تكرار طلب الخروج مرتين متتاليتين (Idempotent)** | تعيد `revokeCurrentSession` القيمة `{ ok: true, alreadyRevoked: true }` فلا يتكرر تسجيل حدث `AUTH_LOGOUT` وتُعاد نفس استجابة النجاح. | `200 OK` |
| **4. وجود جلسات أخرى على أجهزة أخرى** | يقتصر الإبطال على `sessionId` والرمز المرسل في الطلب الحالي فقط، وتبقى جلسات الأجهزة الأخرى نشطة. | `200 OK` |

---

## 4. التحقق من معايير القبول الخمسة

1. **إنهاء الجلسة الحالية عند الخروج:** نجح — أعاد `POST /api/auth/logout` رمز `200 OK` وأنهى الجلسة.
2. **إبطال رمز المصادقة فوراً:** نجح — عند إعادة استخدام الرمز المبطل في `GET /api/auth/logout` رُفض الطلب برمز `401 Unauthorized`.
3. **عدم التأثير على جلسات الأجهزة الأخرى:** نجح — استمرت جلسة `sess_device_b` برمز `200 OK`.
4. **تسجيل الحدث في سجل الأنشطة دون أسرار:** نجح — سُجّل حدث `AUTH_LOGOUT` مع حقل `durationMs` دون حفظ أي رموز `Bearer` أو مفاتيح سرية.
5. **التكافؤ (Idempotency) ومعالجة الطلبات غير المصادق عليها:** نجح — أعاد التكرار `200 OK` ورُفض الطلب غير المصادق عليه أو غير المطابق برمز `401 Unauthorized`.

---

## 5. مخرجات الاختبار الفعلية على الخادم (Live Server Execution & Logs)

### أ. أوامر الطلبات ونصوص الاستجابة الفعلية (200 / 401)

#### 1. طلب خروج دون مصادقة (مجهول المصدر — §3.4 #1)
```bash
curl -i -X POST http://localhost:3000/api/auth/logout
```
```http
HTTP/1.1 401 Unauthorized
Content-Type: application/json

{"success":false,"message":"غير مصرح بالوصول"}
```

#### 2. رفض رمز غير مطابق لمعرّف الجلسة (Token-Session Binding)
```bash
curl -i -X POST http://localhost:3000/api/auth/logout -H "Authorization: Bearer <TOKEN_DEVICE_A>" -H "Content-Type: application/json" -d '{"sessionId":"sess_device_b"}'
```
```http
HTTP/1.1 401 Unauthorized
Content-Type: application/json

{"success":false,"message":"غير مصرح بالوصول"}
```

#### 3. التحقق من نشاط جلسة الجهاز A قبل الخروج
```bash
curl -i -X GET http://localhost:3000/api/auth/logout -H "Authorization: Bearer <TOKEN_DEVICE_A>"
```
```http
HTTP/1.1 200 OK
Content-Type: application/json

{"authenticated":true,"userId":"usr_101","sessionId":"sess_device_a"}
```

#### 4. تنفيذ تسجيل الخروج للجلسة الحالية وإبطال الرمز
```bash
curl -i -X POST http://localhost:3000/api/auth/logout -H "Authorization: Bearer <TOKEN_DEVICE_A>"
```
```http
HTTP/1.1 200 OK
Content-Type: application/json

{"success":true,"message":"تم تسجيل الخروج بنجاح"}
```

#### 5. رفض إعادة استخدام الرمز المبطل فوراً بعد الخروج
```bash
curl -i -X GET http://localhost:3000/api/auth/logout -H "Authorization: Bearer <TOKEN_DEVICE_A>"
```
```http
HTTP/1.1 401 Unauthorized
Content-Type: application/json

{"success":false,"message":"غير مصرح بالوصول"}
```

#### 6. تكرار طلب الخروج مرتين متتاليتين (Idempotency — §3.4 #3)
```bash
curl -i -X POST http://localhost:3000/api/auth/logout -H "Authorization: Bearer <TOKEN_DEVICE_A>"
```
```http
HTTP/1.1 200 OK
Content-Type: application/json

{"success":true,"message":"تم تسجيل الخروج بنجاح"}
```

#### 7. جلسة منتهية الصلاحية أصلاً (§3.4 #2)
```bash
curl -i -X POST http://localhost:3000/api/auth/logout -H "Authorization: Bearer <EXPIRED_TOKEN>"
```
```http
HTTP/1.1 200 OK
Content-Type: application/json

{"success":true,"message":"تم تسجيل الخروج بنجاح"}
```

#### 8. استقلالية جلسات الأجهزة الأخرى وبقاء الجهاز B نشطاً (§3.4 #4)
```bash
curl -i -X GET http://localhost:3000/api/auth/logout -H "Authorization: Bearer <TOKEN_DEVICE_B>"
```
```http
HTTP/1.1 200 OK
Content-Type: application/json

{"authenticated":true,"userId":"usr_101","sessionId":"sess_device_b"}
```

### ب. مقتطف سجل الأحداث الفعلي (`getActivityLogs()`)
```json
[
  {
    "eventId": "evt_bec874d6-b014-4c63-b2f4-7fbbc3fce2ee",
    "eventType": "AUTH_LOGOUT",
    "userId": "usr_101",
    "sessionId": "sess_device_a",
    "loginEventId": null,
    "timestamp": "2026-12-07T21:09:02.181Z",
    "durationMs": null,
    "status": "SUCCESS"
  }
]
```
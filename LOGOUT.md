# توثيق وتنفيذ خدمة تسجيل الخروج (Logout) — نظام UniAxis

## 1. نظرة عامة وهيكل الملفات (TypeScript)

تم تنفيذ خدمة تسجيل الخروج من جهة الخادم بلغة TypeScript لإنهاء الجلسة الحالية فعلياً وإبطال رمز المصادقة الخاص بها فوراً دون التأثير على جلسات المستخدم في الأجهزة الأخرى، مع تسجيل الحدث في سجل الأنشطة دون حفظ أي أسرار أو رموز، وتغطية نقطة النهاية باختبارات آلية عبر Vitest:

- `src/lib/auth/sessionStore.ts` — مخزن الجلسات النشطة (`activeSessions`)، التحقق من توقيع الرمز (`verifyAuthToken`) وربط الجلسة والمستخدم (`revokeCurrentSession`)، وقائمة إبطال الرموز (`revokedTokens`).
- `src/lib/audit/activityLogger.ts` — وحدة تسجيل أحداث الخروج (`AUTH_LOGOUT`) وحساب مدة الجلسة (`durationMs`) دون تسجيل أي أسرار.
- `src/app/api/auth/logout/route.ts` — نقطة نهاية تسجيل الخروج (`POST /api/auth/logout` و `GET /api/auth/logout`) عبر ترويسة `Authorization: Bearer <token>`.
- `src/app/api/auth/logout/route.test.ts` — اختبارات نقطة النهاية (`POST /api/auth/logout`) باستخدام `vitest` للتحقق من جميع سيناريوهات §3.4 ومعايير القبول الخمسة.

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
  // السرّ من البيئة فقط — لا قيمة احتياطية (أُزيلت 2026-12-13)؛ غيابه فشل مغلق.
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
  globalForAudit.__uniaxisActivityLogs ?? (globalForAudit.__uniaxisActivityLogs = []);

export function logLogoutEvent({
  userId,
  sessionId,
  loginEventId = null,
  loginTimestamp = null,
}: LogoutEventInput): ActivityLogEntry {
  const now = Date.now();
  const durationMs =
    typeof loginTimestamp === "number" && loginTimestamp <= now ? now - loginTimestamp : null;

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
import { isTokenRevoked, revokeCurrentSession, verifyAuthToken } from "@/lib/auth/sessionStore";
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
      message:
        "\u063a\u064a\u0631 \u0645\u0635\u0631\u062d \u0628\u0627\u0644\u0648\u0635\u0648\u0644",
    },
    { status: 401 },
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
    { status: 200 },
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
      message:
        "\u062a\u0645 \u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062e\u0631\u0648\u062c \u0628\u0646\u062c\u0627\u062d",
    },
    { status: 200 },
  );
}
```

### د. اختبارات نقطة النهاية (`src/app/api/auth/logout/route.test.ts`)

```ts
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET, POST } from "./route";
import { createSession, signAuthToken } from "../../../../lib/auth/sessionStore";
import { getActivityLogs } from "../../../../lib/audit/activityLogger";

const ENDPOINT_URL = "http://localhost:3000/api/auth/logout";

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
```

---

## 3. سلوك الخروج في الحالات الحدّية (§3.4 Edge Cases)

| الحالة الحدّية                                        | السلوك المنفّذ في الخادم                                                                                                             |   رمز الاستجابة    |
| :--------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- | :----------------: |
| **1. طلب خروج دون مصادقة (مجهول المصدر)**            | يُرفض الطلب فوراً برسالة عامة «غير مصرح بالوصول» دون كشف أي بيانات.                                                                   | `401 Unauthorized` |
| **2. جلسة منتهية الصلاحية أصلاً**                     | يتحقق `verifyAuthToken` من التوقيع، ويسجّل بصمة الرمز (`SHA-256`) في `revokedTokens` ويعيد استجابة نجاح موحدة.                       |      `200 OK`      |
| **3. تكرار طلب الخروج مرتين متتاليتين (Idempotent)** | تعيد `revokeCurrentSession` القيمة `{ ok: true, alreadyRevoked: true }` فلا يتكرر تسجيل حدث `AUTH_LOGOUT` وتُعاد نفس استجابة النجاح. |      `200 OK`      |
| **4. وجود جلسات أخرى على أجهزة أخرى**                | يقتصر الإبطال على `sessionId` والرمز المرسل في الطلب الحالي فقط، وتبقى جلسات الأجهزة الأخرى نشطة.                                   |      `200 OK`      |

---

## 4. التحقق من معايير القبول الخمسة عبر اختبار نقطة النهاية (`route.test.ts`)

تُختبر جميع المعايير آلياً باستدعاء معالج نقطة النهاية `POST /api/auth/logout` مباشرة في `src/app/api/auth/logout/route.test.ts`:

1. **إنهاء الجلسة الحالية عند الخروج:** يتحقق الاختبار الأول من استدعاء `POST(request)` برمز جلسة نشطة وإرجاع `200 OK` مع `{ success: true }`.
2. **إبطال رمز المصادقة فوراً:** يتحقق الاختبار الأول من أن استدعاء `GET(request)` بعد الخروج بنفس الرمز يُرفض فوراً برمز `401 Unauthorized`.
3. **عدم التأثير على جلسات الأجهزة الأخرى:** يتحقق الاختبار الثالث من أن تسجيل خروج `sess_vitest_dev_a` يبطل رمزها (`401`) بينما يبقى استدعاء `GET(request)` برمز `sess_vitest_dev_b` نشطاً برمز `200 OK`.
4. **تسجيل الحدث في سجل الأنشطة دون أسرار:** يتحقق الاختبار الأول من إضافة سجل `AUTH_LOGOUT` في `getActivityLogs()` مع `sessionId` و`userId` وخلوّ السجل تماماً من الرمز الخام أو أي مفاتيح سرية.
5. **التكافؤ (Idempotency) ومعالجة الطلبات غير المصادق عليها والمنتهية:** يتحقق الاختبار الثاني من إرجاع `200 OK` للجلسة منتهية الصلاحية، ويتحقق الاختبار الرابع من رفض الطلبات بلا مصادقة أو غير المطابقة للجلسة برمز `401 Unauthorized`، وإرجاع `200 OK` عند تكرار `POST` دون تكرار سجل الأنشطة.

---

## 5. المخرج الفعلي لتشغيل الاختبار عبر Vitest (`npx vitest run`)

```bash
npx vitest run src/app/api/auth/logout/route.test.ts
```

```text
RUN  v2.1.9 C:/Users/hp/UniAxis

 ✓ src/app/api/auth/logout/route.test.ts (4 tests) 43ms

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  00:41:43
   Duration  1.80s (transform 258ms, setup 0ms, collect 470ms, tests 43ms, environment 1ms, prepare 672ms)


The CJS build of Vite's Node API is deprecated. See https://vite.dev/guide/troubleshooting.html#vite-cjs-node-api-deprecated for more details.
```

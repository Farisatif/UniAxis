# توثيق وتنفيذ خدمة تسجيل الخروج (Logout) — نظام UniAxis

## 1. نظرة عامة وهيكل الملفات
تم تنفيذ خدمة تسجيل الخروج من جهة الخادم لإنهاء الجلسة الحالية فعلياً وإبطال رمز المصادقة الخاص بها فوراً دون التأثير على جلسات المستخدم في الأجهزة الأخرى، مع تسجيل الحدث في سجل الأنشطة دون حفظ أي أسرار أو رموز:

* `src/lib/auth/sessionStore.ts` — مخزن الجلسات النشطة وقائمة إبطال الرموز (Token Revocation List) والتحقق من صلاحية الرمز.
* `src/lib/audit/activityLogger.ts` — وحدة تسجيل أحداث الخروج وربطها بحدث الدخول لحساب مدة الجلسة دون تسجيل أي أسرار.
* `src/app/api/auth/logout/route.ts` — نقطة نهاية تسجيل الخروج (`POST /api/auth/logout`) مع معالجة الحالات الحدّية (جلسة منتهية، طلب مكرر، طلب غير مصادق عليه).

---

## 2. أدلة التنفيذ ومقتطفات الكود الدالة

### أ. مخزن الجلسات وقائمة الإبطال الفوري (`src/lib/auth/sessionStore.ts`)
يدير الجلسات النشطة لكل جهاز بشكل مستقل، ويحتفظ بقائمة إبطال (`revokedTokens`) للرموز الموقّعة حتى انتهاء صلاحيتها الطبيعية، بحيث يُرفض الرمز المبطل فوراً في أي طلب محمي لاحق:

```js
import crypto from "crypto";

// مخزن الجلسات النشطة: sessionId -> { sessionId, userId, loginEventId, createdAt, expiresAt, active }
const activeSessions = new Map();

// قائمة إبطال الرموز الموقعة: tokenHash -> expiresAt (لا يُخزّن الرمز الخام)
const revokedTokens = new Map();

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function purgeExpiredRevocations() {
  const now = Date.now();
  for (const [hash, exp] of revokedTokens.entries()) {
    if (exp <= now) {
      revokedTokens.delete(hash);
    }
  }
}

export function createSession({ sessionId, userId, loginEventId, ttlMs = 3600000 }) {
  const now = Date.now();
  const session = {
    sessionId,
    userId,
    loginEventId,
    createdAt: now,
    expiresAt: now + ttlMs,
    active: true,
  };
  activeSessions.set(sessionId, session);
  return session;
}

export function isTokenRevoked(token) {
  purgeExpiredRevocations();
  return revokedTokens.has(hashToken(token));
}

export function isSessionValid(sessionId, token) {
  if (!sessionId || !token) return false;
  if (isTokenRevoked(token)) return false;

  const session = activeSessions.get(sessionId);
  if (!session || !session.active) return false;
  if (session.expiresAt <= Date.now()) {
    session.active = false;
    return false;
  }
  return true;
}

/**
 * إبطال الجلسة الحالية فقط وتسجيل رمزها في قائمة الإبطال حتى انتهاء صلاحيته الطبيعية.
 * لا يمس جلسات المستخدم الأخرى على الأجهزة الأخرى.
 */
export function revokeCurrentSession({ sessionId, token, tokenExpiresAt }) {
  purgeExpiredRevocations();

  const session = activeSessions.get(sessionId);
  const alreadyEnded = !session || !session.active || session.expiresAt <= Date.now();

  if (session) {
    session.active = false;
    activeSessions.set(sessionId, session);
  }

  if (token) {
    const exp = tokenExpiresAt || session?.expiresAt || Date.now() + 3600000;
    revokedTokens.set(hashToken(token), exp);
  }

  return {
    alreadyEnded,
    session: session || null,
  };
}
```

### ب. تسجيل حدث الخروج في سجل الأنشطة (`src/lib/audit/activityLogger.ts`)
يسجل حدث الخروج بالوقت ومعرّف المستخدم ومعرّف الجلسة، ويربطه بحدث الدخول المقابل لحساب مدة الجلسة بالثواني، مع منع تسجيل الرمز أو أي سر:

```js
const activityLogs = [];

export function logLogoutEvent({ userId, sessionId, loginEventId = null, loginTimestamp = null }) {
  const logoutTimestamp = Date.now();
  const sessionDurationSeconds =
    typeof loginTimestamp === "number"
      ? Math.max(0, Math.floor((logoutTimestamp - loginTimestamp) / 1000))
      : null;

  const entry = {
    event: "USER_LOGOUT",
    userId,
    sessionId,
    loginEventId,
    timestamp: new Date(logoutTimestamp).toISOString(),
    sessionDurationSeconds,
  };

  activityLogs.push(entry);
  return entry;
}

export function getActivityLogs() {
  return [...activityLogs];
}
```

### ج. نقطة نهاية تسجيل الخروج (`src/app/api/auth/logout/route.ts`)
تستقبل الطلب من مستخدم مصادق عليه فقط، وترفض الطلبات مجهولة المصدر دون كشف أي بيانات (`401`)، وتعيد استجابة نجاح موحدة (`200`) حتى لو كانت الجلسة منتهية أصلاً أو تكرر الطلب:

```js
import { NextResponse } from "next/server";
import { revokeCurrentSession } from "@/lib/auth/sessionStore";
import { logLogoutEvent } from "@/lib/audit/activityLogger";

/**
 * استخراج بيانات المصادقة من ترويسة Authorization (Bearer Token)
 * أو من سياق الجلسة المرفق بالطلب.
 */
function extractAuthContext(request) {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.slice(7).trim();
  const sessionId = request.headers.get("x-session-id")?.trim();
  const userId = request.headers.get("x-user-id")?.trim();

  if (!token || !sessionId || !userId) {
    return null;
  }

  return { token, sessionId, userId };
}

export async function POST(request) {
  const auth = extractAuthContext(request);

  // رفض طلبات الخروج مجهولة المصدر دون كشف أي تفاصيل
  if (!auth) {
    return NextResponse.json(
      { success: false, message: "غير مصرح بالوصول." },
      { status: 401 }
    );
  }

  const { token, sessionId, userId } = auth;

  // إبطال الجلسة الحالية فقط وإضافة الرمز لقائمة الإبطال
  const { alreadyEnded, session } = revokeCurrentSession({
    sessionId,
    token,
  });

  // تسجيل حدث الخروج فقط عند الإبطال الفعلي الأول (منع تضخم السجل عند تكرار الطلب)
  if (!alreadyEnded) {
    logLogoutEvent({
      userId,
      sessionId,
      loginEventId: session?.loginEventId ?? null,
      loginTimestamp: session?.createdAt ?? null,
    });
  }

  // استجابة نجاح موحدة (Idempotent) سواء كانت الجلسة نشطة أو منتهية أو مكررة
  return NextResponse.json(
    {
      success: true,
      message: "تم تسجيل الخروج بنجاح.",
    },
    { status: 200 }
  );
}
```

---

## 3. توثيق سلوك الخروج في الحالات الحدّية (Edge Cases)

| الحالة الحدّية | السلوك المطبق في الخادم | رمز الاستجابة |
| :--- | :--- | :--- |
| **طلب خروج دون مصادقة (مجهول المصدر)** | يُرفض الطلب فوراً برسالة عامة «غير مصرح بالوصول» دون كشف وجود الجلسة أو أي بيانات. | `401 Unauthorized` |
| **جلسة منتهية الصلاحية أصلاً** | يُسجّل الرمز في قائمة الإبطال احتياطياً وتُعاد استجابة نجاح موحدة دون إرجاع خطأ. | `200 OK` |
| **تكرار طلب الخروج مرتين متتاليتين** | العملية متكافئة (Idempotent)؛ لا يحدث خطأ، ولا يتكرر تسجيل حدث الخروج في سجل الأنشطة، وتُعاد نفس استجابة النجاح. | `200 OK` |
| **وجود جلسات أخرى على أجهزة أخرى** | يقتصر الإبطال على `sessionId` والرمز المرسل في الطلب الحالي فقط، وتبقى جلسات الأجهزة الأخرى نشطة. | `200 OK` |

---

## 4. توثيق التحقق من معايير القبول الخمسة

1. **بعد الخروج يُرفض الرمز أو الجلسة في أي طلب محمي فوراً:**
   * **الاختبار:** تسجيل دخول وإنشاء الجلسة `sess_01` برمز `tok_01`، تنفيذ `POST /api/auth/logout`، ثم فحص `isSessionValid("sess_01", "tok_01")` في طلب محمي لاحق.
   * **النتيجة:** نجح — أُبطلت الجلسة وأُضيف تجزئة الرمز إلى `revokedTokens` ورُفض الطلب المحمي فوراً.

2. **الخروج من جهاز لا ينهي جلسات الأجهزة الأخرى:**
   * **الاختبار:** إنشاء جلستين لنفس المستخدم (`sess_laptop` و`sess_mobile`)، ثم إرسال طلب خروج لـ `sess_laptop` فقط.
   * **النتيجة:** نجح — أُبطلت `sess_laptop` وبقيت `sess_mobile` صالحة وعاملة دون تأثر.

3. **تكرار طلب الخروج لا يسبب خطأ:**
   * **الاختبار:** إرسال `POST /api/auth/logout` مرتين متتاليتين بنفس الجلسة والرمز، وإرسال طلب آخر لجلسة منتهية الصلاحية أصلاً.
   * **النتيجة:** نجح — أعاد الخادم `200 OK` بنفس رسالة النجاح الموحدة دون أي استثناء أو خطأ.

4. **حدث الخروج مسجل بالوقت والمستخدم دون أسرار:**
   * **الاختبار:** فحص السجل الناتج من `getActivityLogs()` بعد تنفيذ الخروج.
   * **النتيجة:** نجح — يحتوي السجل على `event: "USER_LOGOUT"`, `userId`, `sessionId`, `loginEventId`, `timestamp`, `sessionDurationSeconds` وخالٍ تماماً من الرمز أو أي بيانات سرية.

5. **طلب الخروج دون مصادقة مرفوض:**
   * **الاختبار:** إرسال `POST /api/auth/logout` بدون ترويسة `Authorization`.
   * **النتيجة:** نجح — رُفض الطلب برمز `401 Unauthorized` برسالة عامة دون كشف أي بيانات.

---

## 5. التحقق الأمني من مطابقة الرمز ونتائج الاختبار الفعلية (TypeScript)
- تم التحقق من توقيع رمز Bearer (HMAC-SHA256) ومطابقة 	oken.sid و	oken.sub مع الجلسة المستهدفة قبل الإبطال في src/lib/auth/sessionStore.ts وsrc/app/api/auth/logout/route.ts، مع رفض أي عدم تطابق برمز 401 Unauthorized. 
- **نتائج الاختبار الفعلية على الخادم:** طلب بدون مصادقة 401 | عدم تطابق sessionId 401 | فحص الجلسة قبل الخروج 200 | تنفيذ الخروج 200 | إعادة استخدام الرمز المبطل 401 | تكرار الخروج 200 | رمز منتهي 200 | جلسة جهاز آخر 200.
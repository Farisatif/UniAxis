/**
 * تقييد محاولات الدخول الفاشلة — مخزن في الذاكرة (قرار المدير لإعادة تقديم
 * مهمة تسجيل الدخول، 10 ديسمبر 2026).
 *
 * - القاعدة: 5 محاولات فاشلة خلال 15 دقيقة، ثم إيقاف 15 دقيقة.
 * - المفتاح: البريد بعد التطبيع (تقليم + أحرف صغيرة).
 * - يُحتسب الفشل بسبب كلمة مرور خاطئة أو بريد غير موجود نحو الإيقاف؛ أما
 *   رفض الحساب المعطّل ورفض الإيقاف نفسه فيُسجَّلان في audit_logs دون زيادة
 *   العدّاد (الاستدعاء من مسار الدخول هو من يقرر ذلك).
 * - النجاح يصفّر السجل بالكامل.
 *
 * قيد موثق: المخزن أحادي النسخة (عملية خادم واحدة) ويُصفَّر بإعادة تشغيل
 * الخادم؛ وليس قيدًا موزعًا عبر نسخ متعددة.
 */

export const LOGIN_RATE_LIMIT = {
  /** نافذة احتساب المحاولات الفاشلة: 15 دقيقة. */
  windowMs: 15 * 60 * 1000,
  /** أقصى محاولات فاشلة داخل النافذة قبل الإيقاف. */
  maxFailures: 5,
  /** مدة الإيقاف بعد تجاوز الحد: 15 دقيقة. */
  lockMs: 15 * 60 * 1000,
} as const;

interface AttemptState {
  /** طوابع المحاولات الفاشلة (ms منذ epoch) داخل النافذة الحالية. */
  failures: number[];
  /** طابع انتهاء الإيقاف (ms منذ epoch)، أو null عند عدم وجود إيقاف. */
  lockedUntil: number | null;
}

const attempts = new Map<string, AttemptState>();

/** تطبيع البريد لمفتاح العدّاد: تقليم + أحرف صغيرة. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** هل البريد موقوف حاليًا؟ (الإيقاف المنتهي يُمسح تلقائيًا عند الفحص). */
export function isLocked(email: string): boolean {
  const state = attempts.get(normalizeEmail(email));
  if (!state || state.lockedUntil === null) {
    return false;
  }
  if (Date.now() >= state.lockedUntil) {
    state.lockedUntil = null;
    state.failures = [];
    return false;
  }
  return true;
}

/** تسجيل محاولة فاشلة؛ وإن بلغت الحد داخل النافذة يبدأ الإيقاف. */
export function recordFailure(email: string): void {
  const key = normalizeEmail(email);
  const now = Date.now();
  const state: AttemptState = attempts.get(key) ?? {
    failures: [],
    lockedUntil: null,
  };
  state.failures = state.failures.filter(
    (timestamp) => now - timestamp < LOGIN_RATE_LIMIT.windowMs,
  );
  state.failures.push(now);
  if (state.failures.length >= LOGIN_RATE_LIMIT.maxFailures) {
    state.lockedUntil = now + LOGIN_RATE_LIMIT.lockMs;
  }
  attempts.set(key, state);
}

/** تصفير سجل بريد بالكامل (عند نجاح الدخول). */
export function resetAttempts(email: string): void {
  attempts.delete(normalizeEmail(email));
}

/** تصفير المخزن بالكامل — للاختبارات فقط (عزل السيناريوهات عن بعضها). */
export function __clearAllAttemptsForTests(): void {
  attempts.clear();
}

/**
 * جدول رموز الاستجابة المعتمد — مهمة 3.4.3 «تحديد رموز الاستجابة» (6 ديسمبر 2026).
 * القائمة هنا حرفية وكاملة: لا يُضاف رمز جديد ولا تُغيَّر رسالة.
 * - رمز النجاح ورسالة النجاح من الجدول نفسه.
 * - code لا يتغير بين الإصدارات، وhttpStatus في الجسم يطابق رمز HTTP في الترويسة.
 */

/** رموز النجاح المعتمدة. */
export type SuccessCode = "OK" | "CREATED" | "NO_CONTENT";

/** رموز الأخطاء المعتمدة. */
export type ErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHENTICATED"
  | "SESSION_EXPIRED"
  | "INVALID_CREDENTIALS"
  | "FORBIDDEN"
  | "ACCOUNT_DISABLED"
  | "NOT_FOUND"
  | "REQUEST_TIMEOUT"
  | "CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "VALIDATION_FAILED"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "SERVICE_UNAVAILABLE";

/** تعريف رمز نجاح: رمز HTTP والرسالة العربية الافتراضية (null تعني بلا جسم إطلاقاً). */
export interface SuccessCodeDefinition {
  httpStatus: 200 | 201 | 204;
  message: string | null;
}

/** تعريف رمز خطأ: رمز HTTP والرسالة العربية الافتراضية الواضحة للمستخدم. */
export interface ErrorCodeDefinition {
  httpStatus: number;
  message: string;
}

/** رموز النجاح المعتمدة حرفياً من مهمة 3.4.3. */
export const SUCCESS_CODES: Record<SuccessCode, SuccessCodeDefinition> = {
  OK: { httpStatus: 200, message: "تم تنفيذ الطلب بنجاح." },
  CREATED: { httpStatus: 201, message: "تم الإنشاء بنجاح." },
  NO_CONTENT: { httpStatus: 204, message: null },
};

/** رموز الأخطاء المعتمدة حرفياً من مهمة 3.4.3. */
export const ERROR_CODES: Record<ErrorCode, ErrorCodeDefinition> = {
  BAD_REQUEST: {
    httpStatus: 400,
    message: "الطلب غير صحيح. تحقق من البيانات وأعد المحاولة.",
  },
  UNAUTHENTICATED: { httpStatus: 401, message: "سجّل الدخول أولاً للمتابعة." },
  SESSION_EXPIRED: { httpStatus: 401, message: "انتهت جلستك. سجّل الدخول مرة أخرى." },
  INVALID_CREDENTIALS: {
    httpStatus: 401,
    message: "بيانات الدخول غير صحيحة. تحقق من البيانات وحاول مرة أخرى.",
  },
  FORBIDDEN: { httpStatus: 403, message: "ليس لديك صلاحية لتنفيذ هذا الإجراء." },
  ACCOUNT_DISABLED: { httpStatus: 403, message: "هذا الحساب معطّل. تواصل مع الإدارة." },
  NOT_FOUND: { httpStatus: 404, message: "العنصر المطلوب غير موجود." },
  REQUEST_TIMEOUT: { httpStatus: 408, message: "انتهت مهلة الطلب. حاول مرة أخرى." },
  CONFLICT: { httpStatus: 409, message: "هذا الإجراء مسجّل مسبقاً، ولا يمكن تكراره." },
  PAYLOAD_TOO_LARGE: { httpStatus: 413, message: "الطلب أو الملف أكبر من الحد المسموح." },
  VALIDATION_FAILED: {
    httpStatus: 422,
    message: "بعض البيانات المدخلة غير صحيحة. راجع الحقول المحددة وحاول مرة أخرى.",
  },
  RATE_LIMITED: { httpStatus: 429, message: "كثرت المحاولات. انتظر قليلاً ثم أعد المحاولة." },
  INTERNAL_ERROR: {
    httpStatus: 500,
    message: "حدث خطأ غير متوقع. حاول لاحقاً، وتواصل مع الدعم إذا تكرر.",
  },
  SERVICE_UNAVAILABLE: { httpStatus: 503, message: "الخدمة غير متاحة مؤقتاً. حاول لاحقاً." },
};

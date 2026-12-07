/**
 * صنف الخطأ التشغيلي AppError: كل خطأ متوقع في النظام هو نسخة منه.
 * - code من جدول الرموز المعتمد (مهمة 3.4.3)، وhttpStatus والرسالة العربية
 *   الافتراضية تُؤخذان من الجدول نفسه؛ والرسالة قابلة للتجاوز عند الإنشاء.
 * - details (تفاصيل كل حقل) تُرفَق في 422 فقط، وبنية كل عنصر:
 *   { field, code, message } — مثال: { field: "courseId", code: "REQUIRED", message: "المقرر مطلوب." }
 * - isOperational تميّز الخطأ المتوقع عن الخطأ غير المتوقع (البرمجي/الداخلي):
 *   المتوقع يُسجَّل تحذيراً ويُعاد للمستخدم كما هو، وغير المتوقع يُسجَّل
 *   كاملاً داخلياً ويُعاد للمستخدم 500 INTERNAL_ERROR فقط.
 */
import { ERROR_CODES, type ErrorCode } from "./error-codes";

/** تفصيل حقل واحد في خطأ تحقق 422. */
export interface ValidationDetail {
  field: string;
  code: string;
  message: string;
}

export interface AppErrorOptions {
  /** رسالة عربية بديلة عن رسالة الجدول الافتراضية (تبقى واضحة للمستخدم، بلا تفاصيل داخلية). */
  message?: string;
  /** تفاصيل الحقول — تُستخدم في 422 فقط، وتُهمَل مع أي رمز آخر. */
  details?: ValidationDetail[];
  /** الخطأ الأصلي الذي سبّب هذا الخطأ (يُسجَّل داخلياً فقط، ولا يظهر في الاستجابة). */
  cause?: unknown;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly httpStatus: number;
  readonly details?: ValidationDetail[];
  /** true لكل خطأ متوقع يُنشأ عبر هذا الصنف أو دوال المصنع. */
  readonly isOperational = true;

  constructor(code: ErrorCode, options: AppErrorOptions = {}) {
    const definition = ERROR_CODES[code];
    super(options.message ?? definition.message, { cause: options.cause });
    this.name = "AppError";
    this.code = code;
    this.httpStatus = definition.httpStatus;
    // التفاصيل لكل حقل تُرفَق في 422 فقط (مهمة 3.4.3).
    if (code === "VALIDATION_FAILED" && options.details !== undefined) {
      this.details = options.details;
    }
  }
}

/** خطأ تحقق 422 مع تفاصيل كل حقل. */
export function validationError(details: ValidationDetail[], message?: string): AppError {
  return new AppError("VALIDATION_FAILED", { details, message });
}

/** طلب مكسور بنيوياً / JSON غير صالح. */
export function badRequest(message?: string): AppError {
  return new AppError("BAD_REQUEST", { message });
}

/** لا جلسة / رمز مصادقة مفقود أو غير صالح. */
export function unauthenticated(message?: string): AppError {
  return new AppError("UNAUTHENTICATED", { message });
}

/** انتهت الجلسة. */
export function sessionExpired(message?: string): AppError {
  return new AppError("SESSION_EXPIRED", { message });
}

/** بيانات دخول غير صحيحة — رسالة عامة واحدة، بلا تحديد البريد أو كلمة المرور. */
export function invalidCredentials(message?: string): AppError {
  return new AppError("INVALID_CREDENTIALS", { message });
}

/** مسجَّل الدخول لكن دوره لا يسمح بهذا الإجراء. */
export function forbidden(message?: string): AppError {
  return new AppError("FORBIDDEN", { message });
}

/** الحساب معطّل. */
export function accountDisabled(message?: string): AppError {
  return new AppError("ACCOUNT_DISABLED", { message });
}

/** المورد غير موجود (أو خارج قسم المستخدم — يُعاد 404 دون كشف وجوده). */
export function notFound(message?: string): AppError {
  return new AppError("NOT_FOUND", { message });
}

/** انتهت مهلة الطلب. */
export function requestTimeout(message?: string): AppError {
  return new AppError("REQUEST_TIMEOUT", { message });
}

/** تكرار / تعارض (الإجراء مسجّل مسبقاً). */
export function conflict(message?: string): AppError {
  return new AppError("CONFLICT", { message });
}

/** الطلب أو الملف أكبر من الحد المسموح. */
export function payloadTooLarge(message?: string): AppError {
  return new AppError("PAYLOAD_TOO_LARGE", { message });
}

/** تجاوز حد المحاولات. */
export function rateLimited(message?: string): AppError {
  return new AppError("RATE_LIMITED", { message });
}

/** الخدمة غير متاحة مؤقتاً. */
export function serviceUnavailable(message?: string): AppError {
  return new AppError("SERVICE_UNAVAILABLE", { message });
}

/** خطأ داخلي غير متوقع — لا يُبنى من خطأ معروف، بل يُحوَّل إليه في المعالج المركزي. */
export function internalError(message?: string, cause?: unknown): AppError {
  return new AppError("INTERNAL_ERROR", { message, cause });
}

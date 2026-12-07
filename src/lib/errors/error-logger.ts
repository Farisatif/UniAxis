/**
 * التسجيل الداخلي للأخطاء: سطر JSON واحد لكل خطأ، عبر console فقط
 * (لا مكتبة تسجيل معتمدة في المشروع — مهمة «إعداد معالجة الأخطاء» §3.4).
 * - الأخطاء التشغيلية المتوقعة (4xx): console.warn.
 * - الأخطاء غير المتوقعة (5xx أو خطأ غير معروف): console.error، مع اسم الخطأ وstack.
 * - الحقول الثابتة: level وtimestamp وrequestId وmethod وpath وuser وcode وhttpStatus وmessage.
 * - لا تُسجَّل أجسام الطلبات ولا الترويسات أبداً، وتُعقَّم النصوص من أي قيمة
 *   تشبه كلمة مرور أو رمزاً — دفاعاً إضافياً، لأن الرسائل المعتمدة نفسها
 *   لا تحتوي أي بيانات حساسة أصلاً.
 */
import { AppError } from "./app-error";

/** سياق التسجيل: من الطلب الذي وقع فيه الخطأ. */
export interface ErrorLogContext {
  requestId: string;
  method: string;
  path: string;
  /** معرّف المستخدم إن وجد؛ ويُسجَّل "anonymous" عند غيابه. */
  userId?: string;
}

/**
 * تعقيم نص قبل تسجيله: إخفاء أي قيمة تلي مفتاحاً حساساً
 * (كلمة مرور، رمز، سر، مفتاح API، ترويسة مصادقة، ملف تعريف ارتباط، جلسة)،
 * وأي رمز يلي كلمة Bearer (صيغة ترويسة Authorization المعتادة).
 */
export function sanitizeLogText(text: string): string {
  return text
    .replace(
      /(password|passwd|pwd|secret|token|api[-_]?key|authorization|cookie|session|credential)[=:]["']?[^"'\s,;}]*/gi,
      "$1=[REDACTED]",
    )
    .replace(/bearer\s+[^\s,;}"']+/gi, "Bearer [REDACTED]");
}

/** تسجيل خطأ واحد كسطر JSON؛ يختار المستوى حسب كون الخطأ متوقعاً أم لا. */
export function logError(error: unknown, context: ErrorLogContext): void {
  const isAppError = error instanceof AppError;
  const code = isAppError ? error.code : "INTERNAL_ERROR";
  const httpStatus = isAppError ? error.httpStatus : 500;
  const unexpected = !isAppError || httpStatus >= 500;
  const message = error instanceof Error ? error.message : String(error ?? "Unknown error");

  const entry: Record<string, unknown> = {
    level: unexpected ? "error" : "warn",
    timestamp: new Date().toISOString(),
    requestId: context.requestId,
    method: context.method,
    path: context.path,
    user: context.userId ?? "anonymous",
    code,
    httpStatus,
    message: sanitizeLogText(message),
  };

  // التفاصيل الفنية (اسم الخطأ وstack) في السجلات الداخلية فقط، وللأخطاء غير المتوقعة فقط.
  if (unexpected) {
    entry.errorName = error instanceof Error ? error.name : "UnknownError";
    if (error instanceof Error && error.stack) {
      entry.stack = sanitizeLogText(error.stack);
    }
  }

  const line = JSON.stringify(entry);
  if (unexpected) {
    console.error(line);
  } else {
    console.warn(line);
  }
}

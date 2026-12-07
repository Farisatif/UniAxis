import { describe, expect, it } from "vitest";
import {
  accountDisabled,
  AppError,
  badRequest,
  conflict,
  forbidden,
  internalError,
  invalidCredentials,
  notFound,
  payloadTooLarge,
  rateLimited,
  requestTimeout,
  serviceUnavailable,
  sessionExpired,
  unauthenticated,
  validationError,
} from "./app-error";

describe("AppError", () => {
  it("يأخذ رمز HTTP والرسالة العربية الافتراضية من الجدول المعتمد", () => {
    const error = new AppError("NOT_FOUND");
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("AppError");
    expect(error.code).toBe("NOT_FOUND");
    expect(error.httpStatus).toBe(404);
    expect(error.message).toBe("العنصر المطلوب غير موجود.");
    expect(error.isOperational).toBe(true);
  });

  it("يقبل تجاوز الرسالة الافتراضية مع بقاء الرمز ورمز HTTP", () => {
    const error = new AppError("NOT_FOUND", { message: "المقرر المطلوب غير موجود." });
    expect(error.message).toBe("المقرر المطلوب غير موجود.");
    expect(error.code).toBe("NOT_FOUND");
    expect(error.httpStatus).toBe(404);
  });

  it("يحفظ الخطأ الأصلي كـ cause دون إظهاره في الاستجابة", () => {
    const cause = new Error("select * from courses");
    const error = new AppError("INTERNAL_ERROR", { cause });
    expect(error.cause).toBe(cause);
  });

  it("يرفق تفاصيل الحقول في 422 فقط", () => {
    const details = [{ field: "courseId", code: "REQUIRED", message: "المقرر مطلوب." }];
    const validation = validationError(details);
    expect(validation.code).toBe("VALIDATION_FAILED");
    expect(validation.httpStatus).toBe(422);
    expect(validation.details).toEqual(details);

    const other = new AppError("NOT_FOUND", { details });
    expect(other.details).toBeUndefined();
  });

  it("دوال المصنع تنتج الرمز ورمز HTTP الصحيحين لكل فئة", () => {
    const cases = [
      { error: badRequest(), code: "BAD_REQUEST", httpStatus: 400 },
      { error: unauthenticated(), code: "UNAUTHENTICATED", httpStatus: 401 },
      { error: sessionExpired(), code: "SESSION_EXPIRED", httpStatus: 401 },
      { error: invalidCredentials(), code: "INVALID_CREDENTIALS", httpStatus: 401 },
      { error: forbidden(), code: "FORBIDDEN", httpStatus: 403 },
      { error: accountDisabled(), code: "ACCOUNT_DISABLED", httpStatus: 403 },
      { error: notFound(), code: "NOT_FOUND", httpStatus: 404 },
      { error: requestTimeout(), code: "REQUEST_TIMEOUT", httpStatus: 408 },
      { error: conflict(), code: "CONFLICT", httpStatus: 409 },
      { error: payloadTooLarge(), code: "PAYLOAD_TOO_LARGE", httpStatus: 413 },
      { error: rateLimited(), code: "RATE_LIMITED", httpStatus: 429 },
      { error: internalError(), code: "INTERNAL_ERROR", httpStatus: 500 },
      { error: serviceUnavailable(), code: "SERVICE_UNAVAILABLE", httpStatus: 503 },
    ] as const;
    for (const { error, code, httpStatus } of cases) {
      expect(error.code).toBe(code);
      expect(error.httpStatus).toBe(httpStatus);
      expect(error.isOperational).toBe(true);
    }
  });

  it("رسالة بيانات الدخول عامة واحدة بلا تحديد البريد أو كلمة المرور", () => {
    expect(invalidCredentials().message).toBe(
      "بيانات الدخول غير صحيحة. تحقق من البيانات وحاول مرة أخرى.",
    );
  });
});

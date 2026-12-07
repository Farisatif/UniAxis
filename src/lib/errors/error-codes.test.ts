import { describe, expect, it } from "vitest";
import { ERROR_CODES, SUCCESS_CODES, type ErrorCode } from "./error-codes";

/**
 * تثبيت جدول الرموز المعتمد حرفياً (مهمة 3.4.3): أي تغيير في رمز أو
 * رسالة أو رمز HTTP يكسر هذا الاختبار عمداً — القائمة لا تتغير إلا بقرار معتمد.
 */
const EXPECTED_ERRORS: Record<ErrorCode, { httpStatus: number; message: string }> = {
  BAD_REQUEST: { httpStatus: 400, message: "الطلب غير صحيح. تحقق من البيانات وأعد المحاولة." },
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

describe("ERROR_CODES", () => {
  it("يحتوي كل رموز الأخطاء المعتمدة الأربعة عشر ولا رمز غيرها", () => {
    expect(Object.keys(ERROR_CODES).sort()).toEqual(Object.keys(EXPECTED_ERRORS).sort());
  });

  it.each(Object.entries(EXPECTED_ERRORS))(
    "%s يحمل رمز HTTP والرسالة العربية الصحيحة",
    (code, expected) => {
      expect(ERROR_CODES[code as ErrorCode].httpStatus).toBe(expected.httpStatus);
      expect(ERROR_CODES[code as ErrorCode].message).toBe(expected.message);
    },
  );

  it("الرسائل العربية غير فارغة ولا تحتوي أي تفاصيل تقنية", () => {
    for (const definition of Object.values(ERROR_CODES)) {
      expect(definition.message.length).toBeGreaterThan(0);
      expect(definition.message).not.toMatch(/stack|SQL|table|password/i);
    }
  });
});

describe("SUCCESS_CODES", () => {
  it("200 OK بالرسالة المعتمدة", () => {
    expect(SUCCESS_CODES.OK).toEqual({ httpStatus: 200, message: "تم تنفيذ الطلب بنجاح." });
  });

  it("201 CREATED بالرسالة المعتمدة", () => {
    expect(SUCCESS_CODES.CREATED).toEqual({ httpStatus: 201, message: "تم الإنشاء بنجاح." });
  });

  it("204 NO_CONTENT بلا رسالة (بلا جسم إطلاقاً)", () => {
    expect(SUCCESS_CODES.NO_CONTENT).toEqual({ httpStatus: 204, message: null });
  });
});

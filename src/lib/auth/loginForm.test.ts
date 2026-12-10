import { describe, expect, it } from "vitest";
import { getLoginErrorMessage, validateLoginInput } from "./loginForm";

describe("التحقق من مدخلات تسجيل الدخول", () => {
  it("حقول فارغة تعيد خطأ البريد وكلمة المرور معًا", () => {
    expect(validateLoginInput("", "")).toEqual({
      email: "البريد الإلكتروني مطلوب",
      password: "كلمة المرور مطلوبة",
    });
  });

  it("فراغات فقط تُعامل كحقول فارغة", () => {
    expect(validateLoginInput("   ", "   ")).toEqual({
      email: "البريد الإلكتروني مطلوب",
      password: "كلمة المرور مطلوبة",
    });
  });

  it("صيغة بريد غير صحيحة تعيد خطأ البريد فقط", () => {
    expect(validateLoginInput("not-an-email", "secret")).toEqual({
      email: "صيغة البريد الإلكتروني غير صحيحة",
    });
    expect(validateLoginInput("a@b", "secret")).toEqual({
      email: "صيغة البريد الإلكتروني غير صحيحة",
    });
    expect(validateLoginInput("a b@c.edu", "secret")).toEqual({
      email: "صيغة البريد الإلكتروني غير صحيحة",
    });
  });

  it("بريد صحيح وكلمة مرور فارغة تعيد خطأ كلمة المرور فقط", () => {
    expect(validateLoginInput("student@uniaxis.edu", "")).toEqual({
      password: "كلمة المرور مطلوبة",
    });
  });

  it("بريد صحيح حوله فراغات يُقبل بعد التقليم", () => {
    expect(validateLoginInput("  student@uniaxis.edu  ", "secret")).toEqual(
      {},
    );
  });

  it("لا حد أدنى لطول كلمة المرور عند الدخول — حرف واحد يكفي للتحقق", () => {
    expect(validateLoginInput("student@uniaxis.edu", "x")).toEqual({});
  });

  it("مدخلات صحيحة تعيد كائن أخطاء فارغًا", () => {
    expect(validateLoginInput("demo@uniaxis.edu", "demo1234")).toEqual({});
  });
});

describe("تعيين رسائل الخطأ العربية", () => {
  it("INVALID_CREDENTIALS ← «بيانات الدخول غير صحيحة»", () => {
    expect(getLoginErrorMessage("INVALID_CREDENTIALS")).toBe(
      "بيانات الدخول غير صحيحة",
    );
  });

  it("خطأ الشبكة ← «تعذّر الاتصال، حاول مرة أخرى»", () => {
    expect(getLoginErrorMessage("NETWORK_ERROR")).toBe(
      "تعذّر الاتصال، حاول مرة أخرى",
    );
  });

  it("أي رمز آخر أو غياب الرمز ← الرسالة العامة نفسها", () => {
    expect(getLoginErrorMessage("INTERNAL_ERROR")).toBe(
      "تعذّر الاتصال، حاول مرة أخرى",
    );
    expect(getLoginErrorMessage("UNKNOWN_ERROR")).toBe(
      "تعذّر الاتصال، حاول مرة أخرى",
    );
    expect(getLoginErrorMessage(undefined)).toBe(
      "تعذّر الاتصال، حاول مرة أخرى",
    );
    expect(getLoginErrorMessage(null)).toBe("تعذّر الاتصال، حاول مرة أخرى");
    expect(getLoginErrorMessage("")).toBe("تعذّر الاتصال، حاول مرة أخرى");
  });
});

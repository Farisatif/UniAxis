/**
 * تحقق نموذج تسجيل الدخول وتعيين رسائل الخطأ — دوال نقية بلا حالة.
 *
 * قواعد التحقق المعتمدة (بقرار المدير 10 ديسمبر 2026): حقول غير فارغة +
 * صيغة بريد صحيحة فقط؛ لا حد أدنى لطول كلمة المرور عند الدخول (الحد الأدنى
 * عند إنشاء الحساب لا عند الدخول). كل الرسائل بالعربية فقط.
 *
 * تعيين رسائل الخطأ: الواجهة تعرض رسالة عربية موحدة من عندها حسب رمز الخطأ،
 * لا رسالة السيرفر كما هي — فلا تمييز بين بريد غير مسجل وكلمة مرور خاطئة.
 */

export interface LoginFormErrors {
  email?: string;
  password?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * تتحقق من حقول الدخول وتعيد أخطاء الحقول بالعربية؛ كائن فارغ يعني صلاحية
 * المدخلات. البريد يُقلَّم قبل الفحص؛ وكلمة المرور المكوّنة من فراغات فقط
 * تُعامل كحقل فارغ.
 */
export function validateLoginInput(email: string, password: string): LoginFormErrors {
  const errors: LoginFormErrors = {};
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    errors.email = "البريد الإلكتروني مطلوب";
  } else if (!EMAIL_PATTERN.test(cleanEmail)) {
    errors.email = "صيغة البريد الإلكتروني غير صحيحة";
  }
  if (password.trim().length === 0) {
    errors.password = "كلمة المرور مطلوبة";
  }
  return errors;
}

/**
 * تعيد الرسالة العربية الموحدة حسب رمز الخطأ:
 * - INVALID_CREDENTIALS ← «بيانات الدخول غير صحيحة»
 * - أي رمز آخر أو غياب الرمز (شبكة / 500 / غير معروف) ←
 *   «تعذّر الاتصال، حاول مرة أخرى»
 */
export function getLoginErrorMessage(code: string | null | undefined): string {
  if (code === "INVALID_CREDENTIALS") {
    return "بيانات الدخول غير صحيحة";
  }
  if (code === "ACCOUNT_DISABLED") {
    return "هذا الحساب معطّل. تواصل مع الإدارة.";
  }
  if (code === "RATE_LIMITED") {
    return "كثرت المحاولات. انتظر قليلاً ثم أعد المحاولة.";
  }
  return "تعذّر الاتصال، حاول مرة أخرى";
}

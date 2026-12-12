/**
 * محوّل تسجيل الدخول — ربط حقيقي بخدمة الخادم (موجة إصلاح المدير 2026-12-13).
 *
 * حُذف الـ Mock والحساب التجريبي المثبّت نهائيًا؛ الصفحة تنادي الخدمة
 * الحقيقية مباشرة.
 *
 * العقد الفعلي للخدمة (src/app/api/auth/login/route.ts):
 * - POST /api/auth/login — الجسم { email, password }
 * - النجاح 200: { token, user: { id, email, name, roles: [{id,name}],
 *   departments: [{id,name}] } } دون غلاف success.
 * - الخطأ: الغلاف الموحد { success: false, error: { code, httpStatus,
 *   message, details? }, requestId }.
 *
 * لا تُحفظ كلمة المرور في أي مكان في هذا الملف.
 */

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface NamedLink {
  id: string;
  name: string;
}

export interface LoginUser {
  id: string;
  email: string;
  name: string;
  roles: NamedLink[];
  departments: NamedLink[];
}

export interface LoginSuccess {
  token: string;
  user: LoginUser;
}

/** خطأ API دخول يحمل رمزًا (code) كما في عقد الخدمة. */
export class LoginApiError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "LoginApiError";
    this.code = code;
  }
}

function isNamedLink(value: unknown): value is NamedLink {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return typeof record.id === "string" && typeof record.name === "string";
}

function parseLoginSuccess(body: unknown): LoginSuccess | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }
  const record = body as Record<string, unknown>;
  const user = record.user as Record<string, unknown> | undefined;
  if (
    typeof record.token !== "string" ||
    !record.token ||
    typeof user !== "object" ||
    user === null ||
    typeof user.id !== "string" ||
    typeof user.email !== "string" ||
    typeof user.name !== "string" ||
    !Array.isArray(user.roles) ||
    !user.roles.every(isNamedLink) ||
    !Array.isArray(user.departments) ||
    !user.departments.every(isNamedLink)
  ) {
    return null;
  }
  return {
    token: record.token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      roles: user.roles as NamedLink[],
      departments: user.departments as NamedLink[],
    },
  };
}

function parseErrorCode(body: unknown): { code: string; message: string } {
  if (typeof body === "object" && body !== null) {
    const error = (body as Record<string, unknown>).error;
    if (typeof error === "object" && error !== null) {
      const record = error as Record<string, unknown>;
      return {
        code: typeof record.code === "string" && record.code ? record.code : "UNKNOWN_ERROR",
        message: typeof record.message === "string" ? record.message : "",
      };
    }
  }
  return { code: "UNKNOWN_ERROR", message: "" };
}

/**
 * تسجيل الدخول عبر API الحقيقية.
 * ترسل POST إلى `${baseUrl}/api/auth/login`؛ وbaseUrl من متغير البيئة
 * NEXT_PUBLIC_API_BASE_URL وقيمته الافتراضية فارغة (مسار نسبي داخل نفس
 * تطبيق Next.js). عند فشل الشبكة ترمي LoginApiError برمز NETWORK_ERROR،
 * وعند خطأ HTTP تمرّر رمز الخطأ من الغلاف الموحد، وعند استجابة نجاح
 * لا تطابق العقد ترمي INVALID_RESPONSE بدل قبول بيانات مشوّهة.
 */
export async function login(
  credentials: LoginCredentials,
  baseUrl: string = process.env.NEXT_PUBLIC_API_BASE_URL ?? "",
): Promise<LoginSuccess> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: credentials.email.trim(),
        password: credentials.password,
      }),
    });
  } catch {
    throw new LoginApiError("NETWORK_ERROR", "تعذّر الاتصال، حاول مرة أخرى");
  }

  let body: unknown = null;
  try {
    body = (await response.json()) as unknown;
  } catch {
    body = null;
  }

  if (!response.ok) {
    const { code, message } = parseErrorCode(body);
    throw new LoginApiError(code, message);
  }

  const success = parseLoginSuccess(body);
  if (!success) {
    throw new LoginApiError("INVALID_RESPONSE", "استجابة الخادم لا تطابق عقد تسجيل الدخول");
  }
  return success;
}

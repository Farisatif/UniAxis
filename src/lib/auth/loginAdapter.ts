/**
 * محوّل تسجيل الدخول (Login Adapter) — Mock معزول في ملف واحد.
 *
 * الوضع الحالي (بقرار المدير 10 ديسمبر 2026): لا توجد API دخول حقيقية بعد؛
 * نظام المصادقة الخلفي (5.2) يبدأ 11 ديسمبر. لذلك تبني الواجهة الآن على هذا
 * الـ Mock، ويُستبدل بالربط الحقيقي لاحقًا دون إعادة عمل: يكفي أن تستدعي
 * الصفحة `loginViaApi` بدل `login`، ثم يُحذف فرع الـ Mock من هذا الملف.
 *
 * العقد المعتمد:
 * - POST /api/auth/login — الجسم { email, password }
 * - النجاح: { token, user: { id, email, name, role } }
 * - الخطأ: { code, message } — بيانات خاطئة = 401 ورمز INVALID_CREDENTIALS
 *
 * تنبيه صريح: الرمز التجريبي هنا سلسلة معتمة (opaque) مولّدة عشوائيًا وموسومة
 * بـ `mock-token-`، ولا يمرّ عبر مخزن الجلسات الخادمي (sessionStore.ts) ولا
 * يُتحقق منه خادميًا؛ وهو Mock فقط للواجهة، ويُحذف عند الربط الحقيقي.
 * لا تُحفظ كلمة المرور في أي مكان في هذا الملف.
 */

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface LoginUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export interface LoginSuccess {
  token: string;
  user: LoginUser;
}

export interface LoginApiErrorBody {
  code: string;
  message: string;
}

/** خطأ API دخول يحمل رمزًا (code) كما في العقد المعتمد. */
export class LoginApiError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "LoginApiError";
    this.code = code;
  }
}

/** الحساب التجريبي الوحيد في الـ Mock — يُحذف عند الربط الحقيقي. */
export const MOCK_DEMO_EMAIL = "demo@uniaxis.edu";
export const MOCK_DEMO_PASSWORD = "demo1234";
export const MOCK_DEMO_USER: LoginUser = {
  id: "00000000-0000-0000-0000-000000000001",
  email: MOCK_DEMO_EMAIL,
  name: "مستخدم تجريبي",
  role: "admin",
};

function createMockToken(): string {
  const random =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `mock-token-${random}`;
}

/**
 * تسجيل الدخول عبر الـ Mock (المستخدم حاليًا من الصفحة).
 * عند الحساب التجريبي تعيد نجاحًا { token, user }؛ وعند أي بيانات أخرى ترمي
 * LoginApiError برمز INVALID_CREDENTIALS والرسالة نفسها، دون تمييز بريد غير
 * مسجل عن كلمة مرور خاطئة.
 */
export async function login(
  credentials: LoginCredentials,
): Promise<LoginSuccess> {
  const email = credentials.email.trim().toLowerCase();
  const password = credentials.password;
  if (email === MOCK_DEMO_EMAIL && password === MOCK_DEMO_PASSWORD) {
    return { token: createMockToken(), user: { ...MOCK_DEMO_USER } };
  }
  throw new LoginApiError("INVALID_CREDENTIALS", "بيانات الدخول غير صحيحة");
}

/**
 * تسجيل الدخول عبر API الحقيقية (للربط الحقيقي في نظام المصادقة 5.2) —
 * ليست مستخدمة بعد من الصفحة.
 * ترسل POST إلى `${baseUrl}/api/auth/login`؛ وbaseUrl من متغير البيئة
 * NEXT_PUBLIC_API_BASE_URL وقيمته الافتراضية فارغة (مسار نسبي داخل نفس
 * تطبيق Next.js). عند فشل الشبكة ترمي LoginApiError برمز NETWORK_ERROR،
 * وعند خطأ HTTP تمرّر رمز الخطأ كما ورد في جسم الاستجابة { code, message }.
 */
export async function loginViaApi(
  credentials: LoginCredentials,
  baseUrl: string = process.env.NEXT_PUBLIC_API_BASE_URL ?? "",
): Promise<LoginSuccess> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(credentials),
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
    const parsed = body as Partial<LoginApiErrorBody> | null;
    const code =
      parsed && typeof parsed.code === "string" && parsed.code
        ? parsed.code
        : "UNKNOWN_ERROR";
    const message =
      parsed && typeof parsed.message === "string" ? parsed.message : "";
    throw new LoginApiError(code, message);
  }

  return body as LoginSuccess;
}

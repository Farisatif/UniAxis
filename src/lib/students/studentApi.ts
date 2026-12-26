/**
 * عميل الواجهة البرمجية للطلاب — مهمة «الطلاب».
 *
 * يستهلك نقاط /api/students بالغلاف الموحد المعتمد في المشروع
 * ({ success, code, message, data, meta } / خطأ بتفاصيل الحقول).
 * منذ إعادة تقديم 26 ديسمبر 2026 شاشة الطلاب مربوطة حيًا بهذا
 * العميل (قائمة وإنشاء وتعديل) — لا بيانات تجريبية في الشاشة.
 */

export interface ApiStudent {
  id: string;
  user_id?: string | null;
  student_number: string;
  academic_status?: string;
}

export class StudentApiError extends Error {
  readonly httpStatus: number;
  readonly fieldErrors: Record<string, string>;
  constructor(message: string, httpStatus: number, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = "StudentApiError";
    this.httpStatus = httpStatus;
    this.fieldErrors = fieldErrors;
  }
}

type FetchFn = typeof fetch;

async function request<T>(
  fetchFn: FetchFn,
  path: string,
  token: string | null,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetchFn(path, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  if (response.status === 204) return undefined as T;
  const body = (await response.json().catch(() => null)) as {
    success?: boolean;
    data?: T;
    error?: {
      message?: string;
      details?: { field: string; message: string }[];
    };
  } | null;
  if (!response.ok || !body?.success) {
    const fieldErrors: Record<string, string> = {};
    for (const detail of body?.error?.details ?? []) {
      fieldErrors[detail.field] = detail.message;
    }
    throw new StudentApiError(
      body?.error?.message ?? "تعذر الاتصال بالخادم",
      response.status,
      fieldErrors,
    );
  }
  return body.data as T;
}

export interface ApiUser {
  id: string;
  full_name: string;
  email: string;
  status?: string;
}

export function createStudentApi(fetchFn: FetchFn = fetch) {
  return {
    list: (token: string | null) => request<ApiStudent[]>(fetchFn, "/api/students", token),
    /** حسابات المستخدمين لربط الطالب باسمه وبريده عبر user_id. */
    listUsers: (token: string | null) => request<ApiUser[]>(fetchFn, "/api/users", token),
    create: (
      token: string | null,
      input: { student_number: string; academic_status?: string; user_id?: string },
    ) =>
      request<ApiStudent>(fetchFn, "/api/students", token, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (
      token: string | null,
      id: string,
      input: { student_number?: string; academic_status?: string },
    ) =>
      request<ApiStudent>(fetchFn, `/api/students/${id}`, token, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
  };
}

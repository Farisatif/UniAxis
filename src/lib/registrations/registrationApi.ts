/**
 * عميل الواجهة البرمجية لإدارة التسجيل الأكاديمي — قضية GitHub #32.
 *
 * يستهلك نقاط /api/registrations بالغلاف الموحد المعتمد في المشروع
 * ({ success, code, message, data, meta } / خطأ بتفاصيل الحقول)،
 * ويجلب الطلاب والشعب والمقررات من نقاطها القائمة لعرض أسماء
 * حقيقية في شاشة التسجيل بدل معرفات خام — لا بيانات تجريبية.
 */

import { REGISTRATION_STATUS_LABELS, type RegistrationStatus } from "./registrationStatus";

export interface ApiRegistration {
  id: string;
  student_id: string;
  section_id: string;
  status: string;
  enrolled_at?: string | null;
}

export interface ApiStudentRef {
  id: string;
  student_number: string;
  academic_status?: string;
}

export interface ApiSectionRef {
  id: string;
  course_id: string;
  term_id?: string | null;
  section_code: string;
  status?: string;
}

export interface ApiCourseRef {
  id: string;
  course_code: string;
  title: string;
}

/** صف تسجيل معروض بأسماء حقيقية مربوطة من الطلاب والشعب والمقررات. */
export interface RegistrationViewRow {
  id: string;
  student_id: string;
  section_id: string;
  student_number: string | null;
  section_code: string | null;
  course_code: string | null;
  course_title: string | null;
  status: string;
  status_label: string;
  enrolled_at: string | null;
}

export class RegistrationApiError extends Error {
  readonly httpStatus: number;
  readonly fieldErrors: Record<string, string>;
  constructor(message: string, httpStatus: number, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = "RegistrationApiError";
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
    throw new RegistrationApiError(
      body?.error?.message ?? "تعذر الاتصال بالخادم",
      response.status,
      fieldErrors,
    );
  }
  return body.data as T;
}

export interface RegistrationInput {
  student_id: string;
  section_id: string;
  status?: RegistrationStatus;
  enrolled_at?: string;
}

export function createRegistrationApi(fetchFn: FetchFn = fetch) {
  return {
    list: (token: string | null) =>
      request<ApiRegistration[]>(fetchFn, "/api/registrations", token),
    listStudents: (token: string | null) =>
      request<ApiStudentRef[]>(fetchFn, "/api/students", token),
    listSections: (token: string | null) =>
      request<ApiSectionRef[]>(fetchFn, "/api/sections", token),
    listCourses: (token: string | null) => request<ApiCourseRef[]>(fetchFn, "/api/courses", token),
    create: (token: string | null, input: RegistrationInput) =>
      request<ApiRegistration>(fetchFn, "/api/registrations", token, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (token: string | null, id: string, input: Partial<RegistrationInput>) =>
      request<ApiRegistration>(fetchFn, `/api/registrations/${id}`, token, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    remove: (token: string | null, id: string) =>
      request<void>(fetchFn, `/api/registrations/${id}`, token, { method: "DELETE" }),
  };
}

/** ربط صفوف التسجيل بأسماء الطالب والشعبة والمقرر الحقيقية. */
export function joinRegistrations(
  registrations: ApiRegistration[],
  students: ApiStudentRef[],
  sections: ApiSectionRef[],
  courses: ApiCourseRef[],
): RegistrationViewRow[] {
  const studentById = new Map(students.map((s) => [s.id, s]));
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const courseById = new Map(courses.map((c) => [c.id, c]));
  return registrations.map((registration) => {
    const section = sectionById.get(registration.section_id);
    const course = section ? courseById.get(section.course_id) : undefined;
    return {
      id: registration.id,
      student_id: registration.student_id,
      section_id: registration.section_id,
      student_number: studentById.get(registration.student_id)?.student_number ?? null,
      section_code: section?.section_code ?? null,
      course_code: course?.course_code ?? null,
      course_title: course?.title ?? null,
      status: registration.status,
      status_label:
        REGISTRATION_STATUS_LABELS[registration.status as RegistrationStatus] ??
        registration.status,
      enrolled_at: registration.enrolled_at ?? null,
    };
  });
}

/** بحث في سجل التسجيلات بالرقم الجامعي أو المقرر أو الشعبة أو الحالة. */
export function filterRegistrations(
  rows: RegistrationViewRow[],
  filter: { query: string; status: string | null },
): RegistrationViewRow[] {
  const needle = filter.query.trim().toLowerCase();
  return rows.filter((row) => {
    if (filter.status && row.status !== filter.status) return false;
    if (!needle) return true;
    const haystack = [
      row.student_number,
      row.section_code,
      row.course_code,
      row.course_title,
      row.status_label,
    ]
      .filter((v): v is string => typeof v === "string")
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
}

/** عدّادات حقيقية من الصفوف المحملة فقط — لا أرقام توضيحية. */
export function registrationsOverview(rows: RegistrationViewRow[]): {
  total: number;
  byStatus: Record<RegistrationStatus, number>;
} {
  const byStatus: Record<RegistrationStatus, number> = {
    enrolled: 0,
    withdrawn: 0,
    completed: 0,
    cancelled: 0,
  };
  for (const row of rows) {
    if (row.status in byStatus) {
      byStatus[row.status as RegistrationStatus] += 1;
    }
  }
  return { total: rows.length, byStatus };
}

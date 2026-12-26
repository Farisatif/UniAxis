/**
 * نموذج عرض شاشة الطلاب فوق الخدمة الحية — مهمة «الطلاب»
 * (إعادة تقديم 26 ديسمبر 2026 بعد إرجاع 25 ديسمبر: «اربط الشاشة
 * حيًا بخدمة الطلاب لا بيانات تجريبية»).
 *
 * مصدر البيانات الوحيد: GET /api/students (جدول students في
 * Supabase الفريق عبر SupabaseResourceRepository) وGET /api/users
 * لربط الطالب بحسابه (الاسم والبريد) عبر user_id. حقول الطالب في
 * الخدمة الحية حسب SRS §5.3.2: id, user_id, student_number,
 * academic_status — لا حقول قسم/شعبة/مقررات في خدمة الطلاب
 * الحالية، فلا تُعرض ولا تُختلق (دين ربط موثق في ملف الأدلة).
 */
import type { ApiStudent } from "./studentApi";
import { ACADEMIC_STATUSES, STATUS_LABELS, type AcademicStatus } from "./studentService";

export interface ApiUserRef {
  id: string;
  full_name: string;
  email: string;
  status?: string;
}

export interface LiveStudentRow {
  id: string;
  user_id: string | null;
  student_number: string;
  academic_status: AcademicStatus;
  status_label: string;
  /** اسم الحساب المرتبط من /api/users، أو null إن لم يُربط بحساب. */
  full_name: string | null;
  email: string | null;
}

function normalizeStatus(raw: string | undefined): AcademicStatus {
  return (ACADEMIC_STATUSES as readonly string[]).includes(raw ?? "")
    ? (raw as AcademicStatus)
    : "active";
}

/** ربط كل طالب بحسابه (إن وُجد) دون أي بيانات مختلقة. */
export function joinStudentsWithUsers(
  students: readonly ApiStudent[],
  users: readonly ApiUserRef[],
): LiveStudentRow[] {
  const byId = new Map(users.map((user) => [user.id, user]));
  return students.map((student) => {
    const user = student.user_id ? byId.get(student.user_id) : undefined;
    const status = normalizeStatus(student.academic_status);
    return {
      id: student.id,
      user_id: student.user_id ?? null,
      student_number: student.student_number,
      academic_status: status,
      status_label: STATUS_LABELS[status],
      full_name: user?.full_name ?? null,
      email: user?.email ?? null,
    };
  });
}

export interface LiveStudentFilters {
  query?: string;
  academic_status?: string | null;
}

/** بحث بالاسم أو الرقم الجامعي أو البريد + فلتر الحالة، فوق الصفوف الحية. */
export function filterLiveStudents(
  rows: readonly LiveStudentRow[],
  filters: LiveStudentFilters,
): LiveStudentRow[] {
  const query = (filters.query ?? "").trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.academic_status && row.academic_status !== filters.academic_status) {
      return false;
    }
    if (!query) return true;
    return [row.full_name ?? "", row.student_number, row.email ?? ""].some((value) =>
      value.toLowerCase().includes(query),
    );
  });
}

export interface LiveStudentsOverview {
  total: number;
  byStatus: Record<AcademicStatus, number>;
}

export function liveStudentsOverview(rows: readonly LiveStudentRow[]): LiveStudentsOverview {
  const byStatus = Object.fromEntries(ACADEMIC_STATUSES.map((status) => [status, 0])) as Record<
    AcademicStatus,
    number
  >;
  for (const row of rows) byStatus[row.academic_status] += 1;
  return { total: rows.length, byStatus };
}

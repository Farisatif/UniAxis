/**
 * خدمة إدارة الطلاب (واجهة أمامية) — مهمة Zeref «الطلاب»
 * (24 ديسمبر 2026، حصة عبدالرحمن الوصابي 5,000 — فردية).
 *
 * النطاق حرفيًا من نص المهمة الحي: عرض قائمة الطلاب وبياناتهم
 * الأساسية، البحث والفلترة بالقسم والشعبة والحالة، إنشاء طالب
 * وتعديله مع التحقق من الحقول، ربط الطالب بقسمه وشعبته ومقرراته،
 * وعرض ملخص الطالب بعد الحفظ. لا إنشاء لبيانات الأقسام والشعب
 * والمقررات نفسها ولا محرك صلاحيات، ولا تعديل على منطق الخادم أو
 * قاعدة البيانات (قيود التنفيذ في المهمة).
 *
 * أسماء الحقول حسب SRS (§5.3.2): Student(id, user_id, student_number,
 * academic_status) وCourseSection(id, course_id, term_id, section_code,
 * status) وStudentEnrollment(id, student_id, section_id, status,
 * enrolled_at). نموذج الشاشة هنا نموذج عرض يجمع الاسم والقسم والشعبة
 * والمقررات؛ الربط الحي الكامل يحتاج نقاط تسجيل الشعب (دين موثق في
 * ملف أدلة المهمة) — حتى ذلك الحين تعمل الشاشة فوق مخزن قابل للحقن
 * ببيانات تجريبية موسومة صراحة في الواجهة.
 */

export const ACADEMIC_STATUSES = ["active", "suspended", "withdrawn", "graduated"] as const;
export type AcademicStatus = (typeof ACADEMIC_STATUSES)[number];

export const STATUS_LABELS: Record<AcademicStatus, string> = {
  active: "نشط",
  suspended: "موقوف",
  withdrawn: "منسحب",
  graduated: "متخرج",
};

export interface DepartmentRef {
  id: string;
  code: string;
  name: string;
}

export interface SectionRef {
  id: string;
  section_code: string;
  department_id: string;
  course_id?: string;
}

export interface CourseRef {
  id: string;
  course_code: string;
  title: string;
  department_id: string;
}

export interface Student {
  id: string;
  full_name: string;
  student_number: string;
  email: string;
  department_id: string;
  section_id: string | null;
  course_ids: string[];
  academic_status: AcademicStatus;
}

export interface StudentInput {
  full_name?: string;
  student_number?: string;
  email?: string;
  department_id?: string;
  section_id?: string | null;
  course_ids?: string[];
  academic_status?: string;
}

/** خطأ تحقق على مستوى الحقول لتعرضه الواجهة تحت الحقل نفسه. */
export class StudentValidationError extends Error {
  readonly fieldErrors: Record<string, string>;
  constructor(fieldErrors: Record<string, string>) {
    super(Object.values(fieldErrors)[0] ?? "بيانات الطالب غير صالحة");
    this.name = "StudentValidationError";
    this.fieldErrors = fieldErrors;
  }
}

export interface StudentStore {
  students: Map<string, Student>;
  departments: Map<string, DepartmentRef>;
  sections: Map<string, SectionRef>;
  courses: Map<string, CourseRef>;
}

export function createStudentStore(
  seed: {
    students?: Student[];
    departments?: DepartmentRef[];
    sections?: SectionRef[];
    courses?: CourseRef[];
  } = {},
): StudentStore {
  return {
    students: new Map(
      (seed.students ?? []).map((s) => [s.id, { ...s, course_ids: [...s.course_ids] }]),
    ),
    departments: new Map((seed.departments ?? []).map((d) => [d.id, { ...d }])),
    sections: new Map((seed.sections ?? []).map((s) => [s.id, { ...s }])),
    courses: new Map((seed.courses ?? []).map((c) => [c.id, { ...c }])),
  };
}

export interface StudentView extends Student {
  department_name: string;
  section_code: string | null;
  course_labels: string[];
  status_label: string;
}

function toView(store: StudentStore, student: Student): StudentView {
  return {
    ...student,
    course_ids: [...student.course_ids],
    department_name: store.departments.get(student.department_id)?.name ?? student.department_id,
    section_code: student.section_id
      ? (store.sections.get(student.section_id)?.section_code ?? null)
      : null,
    course_labels: student.course_ids.map((id) => {
      const course = store.courses.get(id);
      return course ? `${course.course_code} — ${course.title}` : id;
    }),
    status_label: STATUS_LABELS[student.academic_status],
  };
}

export interface StudentFilters {
  query?: string;
  department_id?: string | null;
  section_id?: string | null;
  academic_status?: string | null;
}

/** قائمة الطلاب: بحث بالاسم أو الرقم الجامعي + فلاتر قسم/شعبة/حالة. */
export function listStudents(store: StudentStore, filters: StudentFilters = {}): StudentView[] {
  const q = (filters.query ?? "").trim().toLowerCase();
  return [...store.students.values()]
    .filter((s) => {
      if (filters.department_id && s.department_id !== filters.department_id) return false;
      if (filters.section_id && s.section_id !== filters.section_id) return false;
      if (filters.academic_status && s.academic_status !== filters.academic_status) return false;
      if (
        q &&
        !s.full_name.toLowerCase().includes(q) &&
        !s.student_number.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "ar"))
    .map((s) => toView(store, s));
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateStudent(
  store: StudentStore,
  input: StudentInput,
  excludeStudentId: string | null,
): Omit<Student, "id"> {
  const errors: Record<string, string> = {};
  const full_name = (input.full_name ?? "").trim();
  const student_number = (input.student_number ?? "").trim();
  const email = (input.email ?? "").trim();
  const department_id = (input.department_id ?? "").trim();
  const section_id = input.section_id?.trim() ? input.section_id.trim() : null;
  const course_ids = [...new Set(input.course_ids ?? [])];
  const academic_status = (input.academic_status ?? "active") as AcademicStatus;

  if (!full_name) errors.full_name = "اسم الطالب مطلوب";
  if (!student_number) errors.student_number = "الرقم الجامعي مطلوب";
  else if (
    [...store.students.values()].some(
      (s) => s.student_number === student_number && s.id !== excludeStudentId,
    )
  ) {
    // SRS: منع تكرار رقم الطالب ضمن النطاق الذي تحدده الجامعة.
    errors.student_number = "الرقم الجامعي مسجل لطالب آخر";
  }
  if (email && !EMAIL_RE.test(email)) errors.email = "البريد الإلكتروني غير صحيح الصيغة";
  if (!department_id) errors.department_id = "القسم مطلوب";
  else if (!store.departments.has(department_id)) errors.department_id = "القسم غير موجود";
  if (section_id) {
    const section = store.sections.get(section_id);
    if (!section) errors.section_id = "الشعبة غير موجودة";
    else if (department_id && section.department_id !== department_id) {
      errors.section_id = "الشعبة لا تتبع قسم الطالب";
    }
  }
  for (const courseId of course_ids) {
    const course = store.courses.get(courseId);
    if (!course) {
      errors.course_ids = "أحد المقررات المختارة غير موجود";
      break;
    }
    if (department_id && course.department_id !== department_id) {
      errors.course_ids = "المقررات يجب أن تتبع قسم الطالب";
      break;
    }
  }
  if (!ACADEMIC_STATUSES.includes(academic_status)) {
    errors.academic_status = "الحالة الأكاديمية غير معروفة";
  }

  if (Object.keys(errors).length > 0) throw new StudentValidationError(errors);
  return {
    full_name,
    student_number,
    email,
    department_id,
    section_id,
    course_ids,
    academic_status,
  };
}

let seq = 0;

/** إنشاء طالب وربطه بقسمه وشعبته ومقرراته — يعيد ملخصه بعد الحفظ. */
export function createStudent(store: StudentStore, input: StudentInput): StudentView {
  const values = validateStudent(store, input, null);
  const student: Student = { id: `student-${++seq}`, ...values };
  store.students.set(student.id, student);
  return toView(store, student);
}

/** تعديل طالب — يعيد ملخصه المحدث بعد الحفظ. */
export function updateStudent(store: StudentStore, id: string, input: StudentInput): StudentView {
  const existing = store.students.get(id);
  if (!existing) {
    throw new StudentValidationError({ id: "الطالب غير موجود" });
  }
  const values = validateStudent(store, input, id);
  const updated: Student = { id, ...values };
  store.students.set(id, updated);
  return toView(store, updated);
}

/** ملخص طالب واحد (بعد الحفظ أو عند اختياره من القائمة). */
export function studentSummary(store: StudentStore, id: string): StudentView | null {
  const student = store.students.get(id);
  return student ? toView(store, student) : null;
}

/** ملخص عام للشاشة: العدد الكلي وحسب الحالة والقسم. */
export function studentsOverview(store: StudentStore): {
  total: number;
  byStatus: Record<AcademicStatus, number>;
  byDepartment: { department_id: string; department_name: string; count: number }[];
} {
  const byStatus = Object.fromEntries(ACADEMIC_STATUSES.map((s) => [s, 0])) as Record<
    AcademicStatus,
    number
  >;
  const deptCounts = new Map<string, number>();
  for (const student of store.students.values()) {
    byStatus[student.academic_status] += 1;
    deptCounts.set(student.department_id, (deptCounts.get(student.department_id) ?? 0) + 1);
  }
  return {
    total: store.students.size,
    byStatus,
    byDepartment: [...deptCounts.entries()].map(([department_id, count]) => ({
      department_id,
      department_name: store.departments.get(department_id)?.name ?? department_id,
      count,
    })),
  };
}

/**
 * بيانات تجريبية موسومة للشاشة حتى الربط الحي: القسمان المعتمدان في
 * بذرة المشروع (IT/IS) وشعب ومقررات وطلاب أمثلة — لا تُعرض أبدًا
 * على أنها بيانات حية (لافتة صريحة في الواجهة).
 */
export function demoStudentStore(): StudentStore {
  return createStudentStore({
    departments: [
      { id: "dept-it", code: "IT", name: "تقنية المعلومات" },
      { id: "dept-is", code: "IS", name: "نظم المعلومات" },
    ],
    sections: [
      { id: "sec-it-105", section_code: "105", department_id: "dept-it" },
      { id: "sec-it-106", section_code: "106", department_id: "dept-it" },
      { id: "sec-is-201", section_code: "201", department_id: "dept-is" },
    ],
    courses: [
      {
        id: "course-it101",
        course_code: "IT101",
        title: "مقدمة في تقنية المعلومات",
        department_id: "dept-it",
      },
      {
        id: "course-it102",
        course_code: "IT102",
        title: "أساسيات البرمجة",
        department_id: "dept-it",
      },
      {
        id: "course-is101",
        course_code: "IS101",
        title: "مدخل نظم المعلومات",
        department_id: "dept-is",
      },
    ],
    students: [
      {
        id: "student-demo-1",
        full_name: "طالب تجريبي أول",
        student_number: "2024001",
        email: "",
        department_id: "dept-it",
        section_id: "sec-it-105",
        course_ids: ["course-it101", "course-it102"],
        academic_status: "active",
      },
      {
        id: "student-demo-2",
        full_name: "طالبة تجريبية ثانية",
        student_number: "2024002",
        email: "",
        department_id: "dept-is",
        section_id: "sec-is-201",
        course_ids: ["course-is101"],
        academic_status: "active",
      },
    ],
  });
}

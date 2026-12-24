/**
 * منطق شاشة «الدكاترة» النقي (تنفيذ إداري 2026-12-22): بوابة الأدوار،
 * نطاق القسم، البحث والتصفية والفرز، تحقق مدخلات الإضافة/التعديل
 * وتغيير الحالة بأخطاء حقول، وعدّ طلاب الشعب الحالية.
 *
 * الشاشة واجهة فوق خدمة الدكاترة المعتمدة
 * (src/lib/instructors/instructorService.ts): الإنشاء والتعديل والنقل
 * والحالة تمرّ بالخدمة (تدقيق + قواعد فرادة)، وهذا الملف يضيف ما
 * تخصّ الشاشة وحدها — من يحق له الدخول، وما نطاق قسمه، وكيف تُعرض
 * القائمة. لا حذف نهائيًا في الشاشة: الإيقاف (suspended) والتفعيل
 * (active) فقط، وبقية الحالات (إجازة/منتدب/منتهي الخدمة) تظهر في
 * التصفية كما هي من الخدمة.
 *
 * نطاق القسم: مدير النظام (admin) يرى كل الأقسام؛ رئيس القسم (head)
 * والمشرف (supervisor — السكرتارية مدمجة فيه) مقيّدان بأقسامهما في
 * user_departments. من لا قسم له من غير المدير لا يرى شيئًا ولا يكتب
 * شيئًا (رفض مغلق)، ودكتور خارج النطاق يُعامَل كغير موجود (404) حتى
 * لا يتسرّب وجوده.
 */

import type { ValidationDetail } from "@/lib/errors/app-error";
import type {
  DepartmentRef,
  InstructorCourse,
  InstructorProfile,
  InstructorStatus,
} from "@/lib/instructors/instructorService";

export type { DepartmentRef, InstructorCourse, InstructorProfile, InstructorStatus };

export const INSTRUCTOR_STATUSES: InstructorStatus[] = [
  "active",
  "leave",
  "seconded",
  "suspended",
  "inactive",
];

export const STATUS_LABELS: Record<InstructorStatus, string> = {
  active: "على رأس العمل",
  leave: "إجازة",
  seconded: "منتدب",
  suspended: "موقوف",
  inactive: "منتهي الخدمة",
};

/** حالة حساب الدخول (users.status) كما تُعرض في الملف المصغر. */
export const LOGIN_STATUS_LABELS: Record<string, string> = {
  active: "حساب دخول مفعّل",
  pending: "حساب دخول بانتظار التفعيل",
  suspended: "حساب دخول موقوف",
  inactive: "حساب دخول معطّل",
  disabled: "حساب دخول معطّل",
};

export function loginStatusLabel(status: string | null): string {
  if (!status) return "لا حساب دخول مرتبط";
  return LOGIN_STATUS_LABELS[status] ?? `حالة حساب الدخول: ${status}`;
}

// ---------------------------------------------------------------------------
// الأدوار والنطاق
// ---------------------------------------------------------------------------

export function isAdminRole(roleNames: string[]): boolean {
  return roleNames.some((name) => /^admin$/i.test(name.trim()) || /مدير النظام/.test(name));
}

/** أدوار شاشة الدكاترة: مدير النظام ورئيس القسم والمشرف (السكرتارية). */
export function roleMayAccessDoctors(roleNames: string[]): boolean {
  return roleNames.some(
    (name) =>
      /^(admin|head|supervisor|secretary)$/i.test(name.trim()) ||
      /سكرتار|مشرف|رئيس القسم|مدير النظام/.test(name),
  );
}

export type DepartmentScope = { kind: "all" } | { kind: "departments"; departmentIds: string[] };

/** المدير بلا قيد؛ غيره مقيد بأقسامه (قد تكون فارغة = لا يرى شيئًا). */
export function resolveScope(roleNames: string[], departmentIds: string[]): DepartmentScope {
  if (isAdminRole(roleNames)) return { kind: "all" };
  return { kind: "departments", departmentIds: [...new Set(departmentIds)] };
}

export function scopeAllowsDepartment(
  scope: DepartmentScope,
  departmentId: string | null | undefined,
): boolean {
  if (scope.kind === "all") return true;
  return departmentId != null && scope.departmentIds.includes(departmentId);
}

export function scopeAllowsDoctor(scope: DepartmentScope, doctor: InstructorProfile): boolean {
  return scopeAllowsDepartment(scope, doctor.department?.id ?? null);
}

// ---------------------------------------------------------------------------
// القائمة: بحث وتصفية وفرز
// ---------------------------------------------------------------------------

export type DoctorSort = "name" | "department";
export type SortDirection = "asc" | "desc";

export interface DoctorListCriteria {
  search?: string;
  departmentId?: string;
  degree?: string;
  status?: InstructorStatus;
  sort: DoctorSort;
  direction: SortDirection;
}

export function parseListCriteria(params: URLSearchParams): DoctorListCriteria {
  const clean = (key: string): string | undefined => {
    const value = params.get(key)?.trim();
    return value ? value : undefined;
  };
  const statusRaw = clean("status");
  const status = INSTRUCTOR_STATUSES.includes(statusRaw as InstructorStatus)
    ? (statusRaw as InstructorStatus)
    : undefined;
  return {
    search: clean("search"),
    departmentId: clean("departmentId"),
    degree: clean("degree"),
    status,
    sort: clean("sort") === "department" ? "department" : "name",
    direction: clean("dir") === "desc" ? "desc" : "asc",
  };
}

/** يطبّق النطاق أولًا ثم البحث/التصفية ثم الفرز — النطاق لا يُتجاوز بفلتر. */
export function filterDoctors(
  doctors: InstructorProfile[],
  criteria: DoctorListCriteria,
  scope: DepartmentScope,
): InstructorProfile[] {
  const needle = criteria.search?.trim().toLowerCase();
  const filtered = doctors.filter((doctor) => {
    if (!scopeAllowsDoctor(scope, doctor)) return false;
    if (needle && !doctor.fullName.toLowerCase().includes(needle)) return false;
    if (criteria.departmentId && doctor.department?.id !== criteria.departmentId) return false;
    if (criteria.degree && (doctor.academicDegree ?? "") !== criteria.degree) return false;
    if (criteria.status && doctor.status !== criteria.status) return false;
    return true;
  });
  return sortDoctors(filtered, criteria.sort, criteria.direction);
}

export function sortDoctors(
  doctors: InstructorProfile[],
  sort: DoctorSort,
  direction: SortDirection,
): InstructorProfile[] {
  const sign = direction === "desc" ? -1 : 1;
  const byName = (a: InstructorProfile, b: InstructorProfile) =>
    a.fullName.localeCompare(b.fullName, "ar");
  return [...doctors].sort((a, b) => {
    if (sort === "department") {
      const deptA = a.department?.name ?? "";
      const deptB = b.department?.name ?? "";
      // بلا قسم أخيرًا دائمًا مهما كان الاتجاه.
      if (!deptA && deptB) return 1;
      if (deptA && !deptB) return -1;
      const cmp = deptA.localeCompare(deptB, "ar");
      if (cmp !== 0) return sign * cmp;
    }
    return sign * byName(a, b);
  });
}

/** الدرجات العلمية الموجودة فعلًا ضمن النطاق — خيارات فلتر الدرجة. */
export function collectDegrees(doctors: InstructorProfile[], scope: DepartmentScope): string[] {
  const degrees = new Set<string>();
  for (const doctor of doctors) {
    if (!scopeAllowsDoctor(scope, doctor)) continue;
    const degree = doctor.academicDegree?.trim();
    if (degree) degrees.add(degree);
  }
  return [...degrees].sort((a, b) => a.localeCompare(b, "ar"));
}

// ---------------------------------------------------------------------------
// تحقق المدخلات (أخطاء حقول details[{field, code, message}])
// ---------------------------------------------------------------------------

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface DoctorFormInput {
  fullName: string;
  employeeNumber: string;
  email: string;
  specialization: string;
  academicDegree: string;
  departmentId: string;
}

const REQUIRED_FIELDS: Array<{ field: keyof DoctorFormInput; label: string }> = [
  { field: "fullName", label: "اسم الدكتور" },
  { field: "employeeNumber", label: "الرقم الوظيفي" },
  { field: "email", label: "البريد الرسمي" },
  { field: "specialization", label: "التخصص" },
  { field: "academicDegree", label: "الدرجة العلمية" },
  { field: "departmentId", label: "القسم" },
];

/**
 * يقرأ جسم الطلب ويتحقق منه قبل الخدمة حتى تصل أخطاء الحقول كلها دفعة
 * واحدة؛ الخدمة تعيد التحقق بنفسها (الدفاع طبقتان) وترمي AppError
 * بتفاصيلها عند أي تجاوز.
 */
export function validateDoctorInput(body: unknown): {
  input: DoctorFormInput | null;
  details: ValidationDetail[];
} {
  const record = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const details: ValidationDetail[] = [];
  const input = {} as DoctorFormInput;
  for (const { field, label } of REQUIRED_FIELDS) {
    const value = record[field];
    if (typeof value !== "string" || value.trim().length === 0) {
      details.push({ field, code: "REQUIRED", message: `${label} مطلوب` });
      input[field] = "";
    } else {
      input[field] = value.trim();
    }
  }
  if (input.email && !EMAIL_PATTERN.test(input.email)) {
    details.push({ field: "email", code: "INVALID", message: "صيغة البريد غير صحيحة" });
  }
  return { input: details.length === 0 ? input : null, details };
}

/** تغيير الحالة من الشاشة: إيقاف أو تفعيل فقط، وبسبب مسجل دائمًا. */
export function validateStatusChange(body: unknown): {
  status: "active" | "suspended" | null;
  reason: string;
  details: ValidationDetail[];
} {
  const record = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const details: ValidationDetail[] = [];
  const statusRaw = record.status;
  const status = statusRaw === "active" || statusRaw === "suspended" ? statusRaw : null;
  if (!status) {
    details.push({
      field: "status",
      code: "INVALID",
      message: "الحالة من الشاشة إيقاف (suspended) أو تفعيل (active) فقط — لا حذف",
    });
  }
  const reason = typeof record.reason === "string" ? record.reason.trim() : "";
  if (!reason) {
    details.push({ field: "reason", code: "REQUIRED", message: "سبب تغيير الحالة مطلوب" });
  }
  return { status, reason, details };
}

/**
 * تعارضات الخدمة (409) بلا تفاصيل حقول؛ نربطها بحقلها من رسالتها حتى
 * تظهر تحت الحقل الصحيح في النموذج بدل رسالة عامة فقط.
 */
export function conflictFieldDetails(message: string): ValidationDetail[] {
  if (/الرقم الوظيفي/.test(message)) {
    return [{ field: "employeeNumber", code: "CONFLICT", message }];
  }
  if (/البريد|حساب/.test(message)) {
    return [{ field: "email", code: "CONFLICT", message }];
  }
  return [];
}

// ---------------------------------------------------------------------------
// الملف المصغر: مقررات الفصل الحالي وعدد الطلاب
// ---------------------------------------------------------------------------

export function currentTermCourses(courses: InstructorCourse[]): InstructorCourse[] {
  return courses.filter((course) => course.isCurrentTerm && course.status === "active");
}

export interface EnrollmentRow {
  studentId: string;
  sectionId: string;
}

/**
 * عدد طلاب كل شعبة + المجموع بلا تكرار طالب مسجل في أكثر من شعبة
 * للدكتور نفسه. التسجيلات الملغاة/المنسحبة لا تُحسب إن حملت حالة.
 */
export function countStudents(
  enrollments: Array<EnrollmentRow & { status?: string | null }>,
  sectionIds: string[],
): { perSection: Record<string, number>; total: number } {
  const wanted = new Set(sectionIds);
  const perSectionStudents = new Map<string, Set<string>>();
  const allStudents = new Set<string>();
  for (const enrollment of enrollments) {
    if (!wanted.has(enrollment.sectionId)) continue;
    if (enrollment.status && /cancel|withdraw|ملغ|منسحب/i.test(enrollment.status)) continue;
    const set = perSectionStudents.get(enrollment.sectionId) ?? new Set<string>();
    set.add(enrollment.studentId);
    perSectionStudents.set(enrollment.sectionId, set);
    allStudents.add(enrollment.studentId);
  }
  const perSection: Record<string, number> = {};
  for (const sectionId of sectionIds) {
    perSection[sectionId] = perSectionStudents.get(sectionId)?.size ?? 0;
  }
  return { perSection, total: allStudents.size };
}

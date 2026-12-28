/**
 * منطق عرض الشعب — مهمة Zeref «الشعب» (تنفيذ إداري 28 ديسمبر 2026).
 * دوال نقية: ربط الشعبة بمقررها وقسمها، فلاتر مركبة، مؤشر إشغال
 * الطاقة، ومنع تكرار رمز الشعبة لنفس المقرر والفصل.
 */
export interface ApiSection {
  id: string;
  course_id: string;
  term_id?: string | null;
  section_code: string;
  status?: string | null;
  capacity?: number | null;
  enrolled_count?: number | null;
}
export interface ApiCourse {
  id: string;
  department_id: string;
  course_code?: string;
  title?: string;
  code?: string;
  name?: string;
}
export interface ApiDepartment {
  id: string;
  code?: string;
  name?: string;
}
export interface SectionRow extends ApiSection {
  courseLabel: string;
  departmentId: string | null;
  departmentLabel: string;
}
export const SECTION_STATUS_LABELS: Record<string, string> = {
  active: "نشطة",
  suspended: "موقوفة",
  completed: "منتهية",
};
export function joinSections(
  sections: readonly ApiSection[],
  courses: readonly ApiCourse[],
  departments: readonly ApiDepartment[],
): SectionRow[] {
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const deptById = new Map(departments.map((d) => [d.id, d]));
  return sections.map((s) => {
    const course = courseById.get(s.course_id);
    const dept = course ? deptById.get(course.department_id) : undefined;
    return {
      ...s,
      courseLabel: course
        ? `${course.course_code ?? course.code ?? ""} ${course.title ?? course.name ?? ""}`.trim()
        : s.course_id,
      departmentId: course?.department_id ?? null,
      departmentLabel: dept ? (dept.name ?? dept.code ?? dept.id) : "—",
    };
  });
}
export interface SectionFilters {
  query?: string;
  departmentId?: string | null;
  courseId?: string | null;
  termId?: string | null;
  status?: string | null;
}
export function filterSections(rows: readonly SectionRow[], f: SectionFilters): SectionRow[] {
  const q = (f.query ?? "").trim().toLowerCase();
  return rows.filter(
    (r) =>
      (!q || `${r.section_code} ${r.courseLabel} ${r.departmentLabel}`.toLowerCase().includes(q)) &&
      (!f.departmentId || r.departmentId === f.departmentId) &&
      (!f.courseId || r.course_id === f.courseId) &&
      (!f.termId || (r.term_id ?? "") === f.termId) &&
      (!f.status || (r.status ?? "active") === f.status),
  );
}
export type OccupancyLevel = "unknown" | "ok" | "near" | "over";
export function occupancy(
  enrolled: number | null | undefined,
  capacity: number | null | undefined,
) {
  if (capacity == null || capacity <= 0 || enrolled == null) {
    return { level: "unknown" as OccupancyLevel, percent: null, remaining: null };
  }
  const percent = Math.round((enrolled / capacity) * 100);
  const level: OccupancyLevel = enrolled > capacity ? "over" : percent >= 85 ? "near" : "ok";
  return { level, percent, remaining: Math.max(capacity - enrolled, 0) };
}
const norm = (v: string) => v.trim().toLowerCase();
export function isDuplicateSection(
  rows: readonly ApiSection[],
  candidate: { course_id: string; term_id?: string | null; section_code: string },
  excludeId?: string,
): boolean {
  return rows.some(
    (r) =>
      r.id !== excludeId &&
      r.course_id === candidate.course_id &&
      (r.term_id ?? "") === (candidate.term_id ?? "") &&
      norm(r.section_code) === norm(candidate.section_code),
  );
}
export function validateSectionForm(form: {
  course_id: string;
  section_code: string;
  capacity: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!form.course_id) errors.course_id = "اختر المقرر.";
  if (!form.section_code.trim()) errors.section_code = "رمز الشعبة مطلوب.";
  if (form.capacity.trim() !== "") {
    const n = Number(form.capacity);
    if (!Number.isInteger(n) || n <= 0) errors.capacity = "الطاقة الاستيعابية رقم موجب صحيح.";
  }
  return errors;
}
export function sectionsOverview(rows: readonly SectionRow[]) {
  return {
    total: rows.length,
    active: rows.filter((r) => (r.status ?? "active") === "active").length,
    nearOrOver: rows.filter((r) =>
      ["near", "over"].includes(occupancy(r.enrolled_count, r.capacity).level),
    ).length,
  };
}

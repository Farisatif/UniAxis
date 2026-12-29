/**
 * خريطة نطاقات الأدوار — مهمة Zeref «تقييد البيانات حسب القسم»
 * (تنفيذ إداري 28 ديسمبر 2026، إكمال النطاق الأدق بحسب الدور فوق
 * حارس عزل الأقسام المدمج في departmentIsolation.ts دون تكراره).
 *
 * النطاق يُشتق من جلسة المستخدم وأدواره في قاعدة البيانات فقط،
 * ولا يُقبل أي معرّف قسم يرسله العميل. الاستثناء العابر الوحيد
 * الموثق: مدير النظام (admin) نطاقه عالمي؛ لا يورث لأي دور آخر.
 * البيانات المشتركة (أسماء الأقسام) تُعرض للاختيار دون أي بيانات
 * تشغيلية لقسم آخر، لأن القوائم نفسها مصفاة بنطاق القسم.
 */
export type RoleScopeKind = "global" | "department" | "own_sections" | "self" | "none";

export const ROLE_SCOPE_MAP: Readonly<Record<string, { kind: RoleScopeKind; sees: string }>> = {
  admin: { kind: "global", sees: "كل الأقسام — الاستثناء العابر الوحيد الموثق" },
  head: {
    kind: "department",
    sees: "طلاب قسمه ودكاترته ومقرراته ومحاضراته وحضوره واختباراته وطلباته",
  },
  supervisor: { kind: "department", sees: "بيانات قسمه الإشرافية كاملة داخل القسم" },
  secretary: { kind: "department", sees: "بيانات قسمه الإدارية داخل القسم" },
  doctor: { kind: "own_sections", sees: "طلاب مقرراته وشعبها المسندة إليه داخل قسمه فقط" },
  instructor: { kind: "own_sections", sees: "طلاب مقرراته وشعبها المسندة إليه داخل قسمه فقط" },
  student: { kind: "self", sees: "بياناته الشخصية ومقرراته ونتائجه وطلباته فقط" },
};

const STAFF = ["admin", "head", "supervisor", "secretary", "doctor", "instructor"];

/** أوسع نطاق تمنحه أدوار المستخدم؛ دور مجهول لا يمنح شيئًا (رفض مغلق). */
export function roleScopeKind(roleNames: readonly string[]): RoleScopeKind {
  const kinds = roleNames.map((r) => ROLE_SCOPE_MAP[r]?.kind).filter(Boolean) as RoleScopeKind[];
  for (const kind of ["global", "department", "own_sections", "self"] as const) {
    if (kinds.includes(kind)) return kind;
  }
  return "none";
}

/**
 * قرار القراءة الأدق فوق عزل القسم:
 * - طالب بلا أي دور طاقم: صفه هو فقط في students/users، ولا قوائم أخرى.
 * - دكتور بلا دور إداري: الشعب المسندة إليه فقط (ownedSectionIds من
 *   instructor_assignments خادميًا)، وطلاب تلك الشعب عبر التسجيلات.
 * - غيرهما: يكفي عزل القسم القائم.
 */
export function decideRoleRead(input: {
  roleNames: readonly string[];
  userId: string;
  resource: string;
  row: Record<string, unknown>;
  ownedSectionIds?: readonly string[];
}): boolean {
  const { roleNames, userId, resource, row } = input;
  if (roleNames.includes("admin")) return true;
  const isStudentOnly = roleNames.includes("student") && !roleNames.some((r) => STAFF.includes(r));
  if (isStudentOnly) {
    if (resource === "students") return row.user_id === userId;
    if (resource === "users") return row.id === userId;
    // اختبارات شعب الطالب المسجل فيها فقط (ownedSectionIds خادميًا).
    if (resource === "exams" || resource === "exam-allocations")
      return (input.ownedSectionIds ?? []).includes(String(row.section_id));
    return false;
  }
  const isDoctorOnly =
    roleNames.some((r) => r === "doctor" || r === "instructor") &&
    !roleNames.some((r) => ["head", "supervisor", "secretary"].includes(r));
  if (isDoctorOnly && resource === "sections") {
    return (input.ownedSectionIds ?? []).includes(String(row.id));
  }
  if (isDoctorOnly && (resource === "exams" || resource === "exam-allocations")) {
    return (input.ownedSectionIds ?? []).includes(String(row.section_id));
  }
  return true;
}

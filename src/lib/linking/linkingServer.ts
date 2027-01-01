/**
 * خادم ربط الطلاب بالمقررات — مهمة Zeref (2 يناير 2027).
 * الربط في student_enrollments القائم، وسجل العمليات وبنودها في
 * ترحيل 27 للتراجع والتقارير. عزل أقسام: غير المدير يعمل داخل
 * أقسامه فقط، والكتابة لطاقم الشؤون الأكاديمية (مدير/رئيس/مشرف/
 * سكرتارية)، والاستثناء من متطلب بصلاحية رئيس قسم/مدير وسبب موثق.
 * تدقيق كل عملية في audit_logs أفضل جهد.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActorScope } from "@/lib/api/departmentIsolation";
import { badRequest, forbidden, notFound } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  activeLinksInTerm,
  completedCourseIds,
  eligibilityReason,
  parseImport,
  planBatchLinking,
  rollbackTargets,
  unlinkedEligible,
  type LinkAssignment,
  type LinkingData,
} from "./linkingView";

export const LINKING_STAFF = ["admin", "head", "supervisor", "secretary"] as const;
const MIGRATION_HINT =
  "جدولا سجل عمليات الربط غير موجودين حيًا بعد؛ شغّل supabase/27_student_course_linking.sql في Supabase الفريق.";

type Row = Record<string, unknown>;
const str = (r: Row, k: string) => (typeof r[k] === "string" ? (r[k] as string) : "");
const num = (r: Row, k: string) => {
  const v = Number(r[k]);
  return Number.isFinite(v) ? v : null;
};

export interface LinkingOperationRow {
  id: string;
  kind: string;
  department_id: string | null;
  academic_level: number | null;
  term_id: string | null;
  status: string;
  links_count: number;
  excluded_count: number;
  excluded: unknown;
  actor_id: string | null;
  rollback_reason: string | null;
  created_at: string;
}

export interface LoadedLinking {
  data: LinkingData;
  departments: Array<{ id: string; code: string; name: string }>;
  operations: LinkingOperationRow[];
  operationsAvailable: boolean;
}

export async function loadLinkingData(
  client: SupabaseClient = getAdminClient(),
): Promise<LoadedLinking> {
  const [students, courses, sections, enrollments, prereqs, userDepts, users, departments, ops] =
    await Promise.all([
      client.from("students").select("*"),
      client
        .from("courses")
        .select("id,department_id,course_code,title,credit_hours,academic_level,status"),
      client.from("course_sections").select("*"),
      client.from("student_enrollments").select("id,student_id,section_id,status"),
      client.from("course_prerequisites").select("*"),
      client.from("user_departments").select("user_id,department_id"),
      client.from("users").select("id,full_name"),
      client.from("academic_departments").select("id,code,name"),
      client
        .from("linking_operations")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
    ]);
  if (students.error || courses.error || sections.error || enrollments.error)
    throw badRequest("تعذّر تحميل بيانات الربط من قاعدة البيانات.");
  const names = new Map(
    ((users.data ?? []) as Row[]).map((u) => [str(u, "id"), str(u, "full_name")]),
  );
  const deptByUser = new Map<string, string>();
  for (const r of (userDepts.data ?? []) as Row[])
    if (!deptByUser.has(str(r, "user_id")))
      deptByUser.set(str(r, "user_id"), str(r, "department_id"));
  const prereqByCourse = new Map<string, string[]>();
  for (const r of (prereqs.data ?? []) as Row[]) {
    const courseId = str(r, "course_id");
    const pre = str(r, "prerequisite_course_id") || str(r, "prerequisite_id");
    if (courseId && pre)
      prereqByCourse.set(courseId, [...(prereqByCourse.get(courseId) ?? []), pre]);
  }
  const data: LinkingData = {
    students: ((students.data ?? []) as Row[]).map((s) => ({
      id: str(s, "id"),
      studentNumber: str(s, "student_number"),
      name: names.get(str(s, "user_id")) ?? str(s, "student_number"),
      departmentId: deptByUser.get(str(s, "user_id")) ?? (str(s, "department_id") || null),
      level: num(s, "academic_level"),
      academicStatus: str(s, "academic_status") || "active",
    })),
    courses: ((courses.data ?? []) as Row[]).map((c) => ({
      id: str(c, "id"),
      code: str(c, "course_code"),
      title: str(c, "title"),
      departmentId: str(c, "department_id") || null,
      level: num(c, "academic_level"),
      creditHours: num(c, "credit_hours") ?? 0,
      status: str(c, "status") || "active",
      prerequisiteIds: prereqByCourse.get(str(c, "id")) ?? [],
    })),
    sections: ((sections.data ?? []) as Row[]).map((s) => ({
      id: str(s, "id"),
      courseId: str(s, "course_id"),
      termId: str(s, "term_id") || null,
      code: str(s, "section_code") || str(s, "code"),
      capacity: num(s, "capacity"),
      status: str(s, "status") || "active",
    })),
    enrollments: ((enrollments.data ?? []) as Row[]).map((e) => ({
      id: str(e, "id"),
      studentId: str(e, "student_id"),
      sectionId: str(e, "section_id"),
      status: str(e, "status"),
    })),
  };
  return {
    data,
    departments: ((departments.data ?? []) as Row[]).map((d) => ({
      id: str(d, "id"),
      code: str(d, "code"),
      name: str(d, "name"),
    })),
    operations: ops.error ? [] : ((ops.data ?? []) as LinkingOperationRow[]),
    operationsAvailable: !ops.error,
  };
}

export function requireLinkingStaff(scope: ActorScope) {
  if (
    !scope.global &&
    !scope.roleNames.some((r) => (LINKING_STAFF as readonly string[]).includes(r))
  )
    throw forbidden("ربط الطلاب بالمقررات لطاقم الشؤون الأكاديمية فقط.");
}

function requireDepartment(scope: ActorScope, departmentId: string) {
  if (!scope.global && !scope.departmentIds.includes(departmentId))
    throw forbidden("القسم خارج نطاق صلاحيتك.");
}

async function audit(
  client: SupabaseClient,
  actorId: string,
  action: string,
  entityId: string,
  detail: string,
) {
  try {
    await client.from("audit_logs").insert({
      id: crypto.randomUUID(),
      actor_id: actorId,
      action,
      entity_type: "linking_operation",
      entity_id: entityId,
      occurred_at: new Date().toISOString(),
      result: "success",
      details: detail,
    });
  } catch {
    /* التدقيق أفضل جهد */
  }
}

async function executeAssignments(
  client: SupabaseClient,
  scope: ActorScope,
  input: {
    kind: "batch" | "import" | "manual";
    departmentId: string | null;
    level: number | null;
    termId: string | null;
    assignments: LinkAssignment[];
    excluded: unknown[];
    overrideReason?: string | null;
  },
) {
  const { data: op, error: opError } = await client
    .from("linking_operations")
    .insert({
      kind: input.kind,
      department_id: input.departmentId,
      academic_level: input.level,
      term_id: input.termId,
      links_count: input.assignments.length,
      excluded_count: input.excluded.length,
      excluded: input.excluded,
      actor_id: scope.userId,
    })
    .select("*")
    .single();
  if (opError) throw badRequest(MIGRATION_HINT);
  const operation = op as LinkingOperationRow;
  const created: string[] = [];
  for (const a of input.assignments) {
    const { data: enrollment, error } = await client
      .from("student_enrollments")
      .insert({ student_id: a.studentId, section_id: a.sectionId, status: "enrolled" })
      .select("id")
      .single();
    if (error) continue;
    const enrollmentId = str(enrollment as Row, "id");
    created.push(enrollmentId);
    await client.from("linking_operation_items").insert({
      operation_id: operation.id,
      enrollment_id: enrollmentId,
      student_id: a.studentId,
      course_id: a.courseId,
      section_id: a.sectionId,
      override_reason: input.overrideReason ?? null,
    });
  }
  if (created.length !== input.assignments.length)
    await client
      .from("linking_operations")
      .update({ links_count: created.length })
      .eq("id", operation.id);
  await audit(
    client,
    scope.userId,
    `linking.${input.kind}`,
    operation.id,
    `روابط منشأة ${created.length}، مستبعدون ${input.excluded.length}`,
  );
  return { operationId: operation.id, created: created.length, excluded: input.excluded };
}

export interface LinkingAction {
  action?: string;
  departmentId?: string;
  level?: number;
  termId?: string | null;
  maxHours?: number;
  text?: string;
  studentId?: string;
  courseId?: string;
  sectionId?: string;
  operationId?: string;
  enrollmentId?: string;
  reason?: string;
  overridePrerequisite?: boolean;
}

export async function linkingAction(
  client: SupabaseClient,
  loaded: LoadedLinking,
  scope: ActorScope,
  input: LinkingAction,
) {
  requireLinkingStaff(scope);
  const { data } = loaded;
  const termId = input.termId ?? null;

  if (input.action === "preview" || input.action === "batch") {
    if (!input.departmentId || !input.level) throw badRequest("اختر القسم والمستوى.");
    requireDepartment(scope, input.departmentId);
    const plan = planBatchLinking(data, {
      departmentId: input.departmentId,
      level: input.level,
      termId,
      maxHours: input.maxHours,
    });
    if (input.action === "preview") return { preview: plan };
    return executeAssignments(client, scope, {
      kind: "batch",
      departmentId: input.departmentId,
      level: input.level,
      termId,
      assignments: plan.assignments,
      excluded: plan.excluded,
    });
  }

  if (input.action === "import-preview" || input.action === "import") {
    if (!input.text?.trim()) throw badRequest("الصق قائمة (رقم الطالب، رمز المقرر).");
    const rows = parseImport(data, input.text, termId, input.maxHours);
    if (input.action === "import-preview") return { rows };
    const assignments = rows.filter((r) => r.ok && r.assignment).map((r) => r.assignment!);
    const excluded = rows.filter((r) => !r.ok);
    if (!assignments.length) throw badRequest("لا صفوف صحيحة للتنفيذ؛ راجع أسباب الصفوف الخاطئة.");
    return {
      rows,
      ...(await executeAssignments(client, scope, {
        kind: "import",
        departmentId: input.departmentId ?? scope.departmentIds[0] ?? null,
        level: input.level ?? null,
        termId,
        assignments,
        excluded,
      })),
    };
  }

  if (input.action === "manual") {
    const student = data.students.find((s) => s.id === input.studentId);
    const course = data.courses.find((c) => c.id === input.courseId);
    if (!student || !course) throw notFound("الطالب أو المقرر غير موجود.");
    if (student.departmentId) requireDepartment(scope, student.departmentId);
    if (input.overridePrerequisite) {
      if (!scope.global && !scope.roleNames.includes("head"))
        throw forbidden("الاستثناء من متطلب بصلاحية رئيس القسم أو مدير النظام فقط.");
      if (!input.reason?.trim()) throw badRequest("الاستثناء من متطلب يحتاج سببًا موثقًا.");
    }
    if (activeLinksInTerm(data, student.id, termId).has(course.id))
      throw badRequest("مرتبط بالمقرر في الفصل نفسه — منع التكرار.");
    const hours = [...activeLinksInTerm(data, student.id, termId).keys()].reduce(
      (sum, id) => sum + (data.courses.find((c) => c.id === id)?.creditHours ?? 0),
      0,
    );
    const reason = eligibilityReason({
      student,
      course,
      completed: completedCourseIds(data, student.id),
      currentHours: hours,
      maxHours: input.maxHours ?? 21,
      overridePrerequisite: input.overridePrerequisite,
    });
    if (reason) throw badRequest(reason);
    const section =
      data.sections.find((s) => s.id === input.sectionId && s.courseId === course.id) ??
      data.sections
        .filter(
          (s) =>
            s.courseId === course.id && (s.termId ?? null) === termId && s.status !== "cancelled",
        )
        .sort((a, b) => a.code.localeCompare(b.code))[0];
    if (!section) throw badRequest(`لا شعبة للمقرر ${course.code} في هذا الفصل.`);
    return executeAssignments(client, scope, {
      kind: "manual",
      departmentId: student.departmentId,
      level: student.level,
      termId,
      assignments: [{ studentId: student.id, courseId: course.id, sectionId: section.id }],
      excluded: [],
      overrideReason: input.overridePrerequisite ? input.reason!.trim() : null,
    });
  }

  if (input.action === "unlink") {
    if (!input.enrollmentId) throw badRequest("حدد الربط المراد إلغاؤه.");
    if (!input.reason?.trim()) throw badRequest("إلغاء الربط يحتاج سببًا موثقًا.");
    const enrollment = data.enrollments.find((e) => e.id === input.enrollmentId);
    if (!enrollment || enrollment.status !== "enrolled") throw notFound("الربط المفعّل غير موجود.");
    const { error } = await client
      .from("student_enrollments")
      .update({ status: "cancelled" })
      .eq("id", input.enrollmentId);
    if (error) throw badRequest(error.message);
    await client
      .from("linking_operation_items")
      .update({
        cancelled_reason: input.reason.trim(),
        cancelled_by: scope.userId,
        cancelled_at: new Date().toISOString(),
      })
      .eq("enrollment_id", input.enrollmentId);
    await audit(client, scope.userId, "linking.unlink", input.enrollmentId, input.reason.trim());
    return { unlinked: input.enrollmentId, reason: input.reason.trim(), actorId: scope.userId };
  }

  if (input.action === "rollback") {
    if (!input.operationId) throw badRequest("حدد العملية المراد التراجع عنها.");
    if (!input.reason?.trim()) throw badRequest("التراجع عن عملية جماعية يحتاج سببًا موثقًا.");
    const operation = loaded.operations.find((o) => o.id === input.operationId);
    if (!operation) throw notFound("العملية غير موجودة.");
    if (operation.status === "rolled_back") throw badRequest("تم التراجع عن هذه العملية أصلًا.");
    if (operation.department_id) requireDepartment(scope, operation.department_id);
    const { data: items, error } = await client
      .from("linking_operation_items")
      .select("enrollment_id")
      .eq("operation_id", input.operationId);
    if (error) throw badRequest(MIGRATION_HINT);
    const targets = rollbackTargets(
      data.enrollments,
      ((items ?? []) as Row[]).map((i) => str(i, "enrollment_id")),
    );
    for (const id of targets)
      await client.from("student_enrollments").update({ status: "cancelled" }).eq("id", id);
    await client
      .from("linking_operation_items")
      .update({
        cancelled_reason: input.reason.trim(),
        cancelled_by: scope.userId,
        cancelled_at: new Date().toISOString(),
      })
      .eq("operation_id", input.operationId);
    await client
      .from("linking_operations")
      .update({
        status: "rolled_back",
        rollback_reason: input.reason.trim(),
        rolled_back_by: scope.userId,
        rolled_back_at: new Date().toISOString(),
      })
      .eq("id", input.operationId);
    await audit(client, scope.userId, "linking.rollback", input.operationId, input.reason.trim());
    return { operationId: input.operationId, rolledBack: targets.length };
  }

  throw badRequest("إجراء غير معروف.");
}

export function linkingOverview(loaded: LoadedLinking, scope: ActorScope) {
  requireLinkingStaff(scope);
  const { data } = loaded;
  const departments = loaded.departments.filter(
    (d) => scope.global || scope.departmentIds.includes(d.id),
  );
  const terms = [...new Set(data.sections.map((s) => s.termId).filter(Boolean))] as string[];
  const levels = [...new Set(data.courses.map((c) => c.level).filter((l) => l !== null))].sort(
    (a, b) => (a ?? 0) - (b ?? 0),
  );
  const operations = loaded.operations.filter(
    (o) => scope.global || !o.department_id || scope.departmentIds.includes(o.department_id),
  );
  const unlinked = departments.flatMap((d) =>
    levels.flatMap((level) =>
      unlinkedEligible(data, d.id, level as number, terms[0] ?? null).map((s) => ({
        ...s,
        departmentName: d.name,
      })),
    ),
  );
  return {
    roles: scope.roleNames,
    departments,
    terms,
    levels,
    operations,
    operationsAvailable: loaded.operationsAvailable,
    migrationHint: loaded.operationsAvailable ? null : MIGRATION_HINT,
    unlinkedEligible: unlinked,
    students: data.students.filter(
      (s) => scope.global || (s.departmentId && scope.departmentIds.includes(s.departmentId)),
    ),
    courses: data.courses.filter(
      (c) => scope.global || (c.departmentId && scope.departmentIds.includes(c.departmentId)),
    ),
  };
}

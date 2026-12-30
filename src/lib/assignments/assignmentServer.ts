/**
 * طبقة خادم تكليف الدكاترة: تحميل مجمّع من الجداول القائمة، عزل أقسام،
 * حارس مقترح/اعتماد خادمي (assignmentView.validateProposal)، تدقيق
 * audit_logs/audit_changes بالأسباب، وإخطار الدكتور فور الاعتماد.
 * الكتابة بعميل service_role الخادمي بعد بوابات authorizeResource،
 * وفشل التدقيق/الإخطار أفضل جهد لا يفشل عملية ناجحة — لكن نتيجة
 * الإخطار تُعاد في الاستجابة بصدق (notified true/false).
 */
import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { conflict, forbidden, notFound, validationError } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";
import type { ActorScope } from "@/lib/api/departmentIsolation";
import {
  buildAssignmentNotification,
  departmentDistribution,
  isApprovedActive,
  isPending,
  joinAssignments,
  needByCourse,
  rankCandidates,
  uncoveredSections,
  validateProposal,
  workloadOf,
  type AssignmentRow,
  type CourseRef,
  type DoctorRef,
  type LectureRef,
  type SectionRef,
} from "./assignmentView";

type Row = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v ? Number(v) : null;

export interface AssignmentData {
  doctors: DoctorRef[];
  courses: CourseRef[];
  sections: SectionRef[];
  assignments: AssignmentRow[];
  lectures: LectureRef[];
  terms: { id: string; name: string }[];
}

async function fetchAll(client: SupabaseClient, table: string): Promise<Row[]> {
  const { data, error } = await client.from(table).select("*");
  if (error) throw error;
  return (data ?? []) as Row[];
}

/**
 * تحميل مجمّع وتطبيع أسماء الأعمدة المتعايشة حيًا (courses.course_code/
 * title في خدمة المقررات مقابل code/name في تعريف المورد).
 */
export async function loadAssignmentData(
  client: SupabaseClient = getAdminClient(),
): Promise<AssignmentData> {
  const [
    instructors,
    users,
    memberships,
    departments,
    courseRows,
    sectionRows,
    termRows,
    assignmentRows,
    lectureRows,
  ] = await Promise.all([
    fetchAll(client, "instructors"),
    fetchAll(client, "users"),
    fetchAll(client, "user_departments"),
    fetchAll(client, "academic_departments"),
    fetchAll(client, "courses"),
    fetchAll(client, "course_sections"),
    fetchAll(client, "academic_terms"),
    fetchAll(client, "instructor_assignments"),
    fetchAll(client, "lectures"),
  ]);
  const userById = new Map(users.map((u) => [String(u.id), u]));
  const deptById = new Map(departments.map((d) => [String(d.id), d]));
  const deptOfUser = new Map<string, string>();
  for (const m of memberships)
    if (!deptOfUser.has(String(m.user_id)))
      deptOfUser.set(String(m.user_id), String(m.department_id));
  const termById = new Map(termRows.map((t) => [String(t.id), t]));

  const doctors: DoctorRef[] = instructors.map((r) => {
    const userId = str(r.user_id);
    const departmentId = userId ? (deptOfUser.get(userId) ?? null) : null;
    return {
      id: String(r.id),
      user_id: userId,
      name: String(userById.get(userId ?? "")?.full_name ?? r.employee_number ?? r.id),
      employee_number: str(r.employee_number),
      specialization: str(r.specialization),
      academic_degree: str(r.academic_degree),
      contract_type: str(r.contract_type),
      max_weekly_hours: num(r.max_weekly_hours),
      academic_status: String(r.academic_status ?? "active"),
      department_id: departmentId,
      department_name: departmentId ? String(deptById.get(departmentId)?.name ?? "") || null : null,
    };
  });
  const courses: CourseRef[] = courseRows.map((r) => ({
    id: String(r.id),
    department_id: str(r.department_id),
    department_name: r.department_id
      ? String(deptById.get(String(r.department_id))?.name ?? "") || null
      : null,
    code: str(r.course_code) ?? str(r.code),
    title: String(r.title ?? r.name ?? r.id),
    credit_hours: num(r.credit_hours) ?? 0,
    specialization: str(r.specialization),
  }));
  const sections: SectionRef[] = sectionRows.map((r) => ({
    id: String(r.id),
    course_id: String(r.course_id),
    term_id: str(r.term_id),
    term_name: r.term_id ? String(termById.get(String(r.term_id))?.name ?? "") || null : null,
    section_code: str(r.section_code),
    status: str(r.status),
  }));
  const assignments: AssignmentRow[] = assignmentRows.map((r) => ({
    id: String(r.id),
    instructor_id: String(r.instructor_id),
    section_id: String(r.section_id),
    assignment_type: str(r.assignment_type),
    status: String(r.status ?? "active"),
    approval_status: str(r.approval_status),
    weekly_hours: num(r.weekly_hours),
    override_reason: str(r.override_reason),
    change_reason: str(r.change_reason),
    proposed_by: str(r.proposed_by),
    approved_by: str(r.approved_by),
    approved_at: str(r.approved_at),
    replaces_assignment_id: str(r.replaces_assignment_id),
    created_at: str(r.created_at),
  }));
  const lectures: LectureRef[] = lectureRows.map((r) => ({
    id: String(r.id),
    section_id: String(r.section_id),
    instructor_id: str(r.instructor_id),
    room_id: str(r.room_id),
    starts_at: String(r.starts_at ?? ""),
    ends_at: String(r.ends_at ?? ""),
    status: str(r.status),
  }));
  return {
    doctors,
    courses,
    sections,
    assignments,
    lectures,
    terms: termRows.map((t) => ({ id: String(t.id), name: String(t.name ?? t.id) })),
  };
}

const STAFF = ["admin", "head", "supervisor", "secretary"];

/** تصفية البيانات بنطاق قسم المنفّذ؛ الدكتور يرى تكليفاته واحتياج قسمه. */
export function scopeAssignmentData(data: AssignmentData, scope: ActorScope): AssignmentData {
  if (scope.global) return data;
  const deptIds = new Set(scope.departmentIds);
  const courses = data.courses.filter((c) => c.department_id && deptIds.has(c.department_id));
  const courseIds = new Set(courses.map((c) => c.id));
  const sections = data.sections.filter((s) => courseIds.has(s.course_id));
  const sectionIds = new Set(sections.map((s) => s.id));
  const isStaff = scope.roleNames.some((r) => STAFF.includes(r));
  const myDoctorIds = new Set(
    data.doctors.filter((d) => d.user_id === scope.userId).map((d) => d.id),
  );
  const assignments = data.assignments.filter(
    (a) => sectionIds.has(a.section_id) && (isStaff || myDoctorIds.has(a.instructor_id)),
  );
  const doctors = isStaff
    ? data.doctors.filter(
        (d) => (d.department_id && deptIds.has(d.department_id)) || myDoctorIds.has(d.id),
      )
    : data.doctors.filter((d) => myDoctorIds.has(d.id));
  return {
    ...data,
    courses,
    sections,
    assignments,
    doctors,
    lectures: data.lectures.filter((l) => sectionIds.has(l.section_id)),
  };
}

export function assignmentOverview(data: AssignmentData, termId: string | null) {
  const uncovered = uncoveredSections(data.sections, data.assignments, data.courses, termId);
  const joined = joinAssignments(
    data.assignments,
    data.doctors,
    data.sections,
    data.courses,
    data.lectures,
  )
    .filter((j) => !termId || j.section?.term_id === termId)
    .sort((a, b) => (b.assignment.created_at ?? "").localeCompare(a.assignment.created_at ?? ""));
  return {
    terms: data.terms,
    doctors: data.doctors,
    courses: data.courses,
    sections: data.sections,
    assignments: joined,
    uncovered,
    needByCourse: needByCourse(uncovered),
    distribution: departmentDistribution(data.sections, data.assignments, data.courses, termId),
    workloads: data.doctors.map((d) => ({
      doctor: d,
      ...workloadOf(d, data.assignments, data.sections, data.courses, termId),
    })),
    counters: {
      uncovered: uncovered.length,
      pending: data.assignments.filter(isPending).length,
      approved: data.assignments.filter(isApprovedActive).length,
    },
  };
}

export function candidatesFor(data: AssignmentData, sectionId: string) {
  const section = data.sections.find((s) => s.id === sectionId);
  if (!section) throw notFound("الشعبة غير موجودة.");
  const course = data.courses.find((c) => c.id === section.course_id) ?? null;
  return rankCandidates({
    section,
    course,
    doctors: data.doctors,
    assignments: data.assignments,
    sections: data.sections,
    courses: data.courses,
  });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** تدقيق تغيير تكليف بسبب محفوظ — أفضل جهد، لا يفشل العملية الناجحة. */
export async function auditAssignment(
  client: SupabaseClient,
  input: {
    actorId: string;
    action: string;
    assignmentId: string;
    changes: [string, string | null, string | null][];
  },
): Promise<boolean> {
  try {
    const auditId = crypto.randomUUID();
    const { error } = await client.from("audit_logs").insert({
      id: auditId,
      actor_id: UUID_RE.test(input.actorId) ? input.actorId : null,
      action: input.action,
      entity_type: "instructor_assignment",
      entity_id: UUID_RE.test(input.assignmentId) ? input.assignmentId : null,
      occurred_at: new Date().toISOString(),
      result: "success",
    });
    if (error) return false;
    if (input.changes.length) {
      const { error: changesError } = await client.from("audit_changes").insert(
        input.changes.map(([fieldName, oldValue, newValue]) => ({
          id: crypto.randomUUID(),
          audit_log_id: auditId,
          field_name: fieldName,
          old_value: oldValue,
          new_value: newValue,
        })),
      );
      if (changesError) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** إخطار الدكتور في notifications — يعيد نجاح الوصول بصدق. */
export async function notifyDoctor(
  client: SupabaseClient,
  data: AssignmentData,
  assignment: AssignmentRow,
  kind: "approved" | "cancelled" | "replaced",
  reason?: string | null,
): Promise<boolean> {
  const doctor = data.doctors.find((d) => d.id === assignment.instructor_id);
  if (!doctor) return false;
  const section = data.sections.find((s) => s.id === assignment.section_id) ?? null;
  const course = section ? (data.courses.find((c) => c.id === section.course_id) ?? null) : null;
  const row = buildAssignmentNotification({
    doctor,
    course,
    section,
    kind,
    reason,
    at: new Date().toISOString(),
  });
  if (!row) return false;
  try {
    const { error } = await client.from("notifications").insert(row);
    return !error;
  } catch {
    return false;
  }
}

function migrationHint(error: unknown): string | null {
  const message = error instanceof Error ? error.message : JSON.stringify(error ?? "");
  return /approval_status|override_reason|contract_type|max_weekly_hours|specialization|column/i.test(
    message,
  )
    ? "ترحيل supabase/24_doctor_assignments.sql لم يُشغَّل حيًا بعد — شغّله في Supabase ثم أعد المحاولة."
    : null;
}

export interface ProposeInput {
  instructor_id: string;
  section_id: string;
  weekly_hours?: number | null;
  override_reason?: string | null;
  assignment_type?: string | null;
  replaces_assignment_id?: string | null;
}

/** إنشاء مقترح تكليف بانتظار الاعتماد بعد الحارس الخادمي الكامل. */
export async function proposeAssignment(
  client: SupabaseClient,
  data: AssignmentData,
  actorId: string,
  input: ProposeInput,
): Promise<{ assignment: AssignmentRow; warnings: string[] }> {
  const verdict = validateProposal({
    proposal: {
      doctorId: input.instructor_id,
      sectionId: input.section_id,
      weeklyHours: input.weekly_hours,
      overrideReason: input.override_reason,
      replacesAssignmentId: input.replaces_assignment_id,
    },
    doctors: data.doctors,
    sections: data.sections,
    courses: data.courses,
    assignments: data.assignments,
    lectures: data.lectures,
  });
  if (!verdict.ok) throw conflict(verdict.errors.join(" "));
  const id = crypto.randomUUID();
  const row = {
    id,
    instructor_id: input.instructor_id,
    section_id: input.section_id,
    assignment_type: input.assignment_type?.trim() || "primary",
    status: "active",
    approval_status: "pending",
    weekly_hours: input.weekly_hours ?? null,
    override_reason: input.override_reason?.trim() || null,
    proposed_by: UUID_RE.test(actorId) ? actorId : null,
    replaces_assignment_id: input.replaces_assignment_id ?? null,
  };
  const { error } = await client.from("instructor_assignments").insert(row);
  if (error)
    throw conflict(
      migrationHint(error) ?? "تعذّر حفظ مقترح التكليف — قد يكون مكررًا أو الشعبة مغطاة.",
    );
  await auditAssignment(client, {
    actorId,
    action: "doctor_assignment.proposed",
    assignmentId: id,
    changes: [
      ["instructor_id", null, input.instructor_id],
      ["section_id", null, input.section_id],
      ["approval_status", null, "pending"],
      ["override_reason", null, row.override_reason],
      ["replaces_assignment_id", null, row.replaces_assignment_id],
    ],
  });
  return {
    assignment: {
      ...row,
      change_reason: null,
      approved_by: null,
      approved_at: null,
      created_at: new Date().toISOString(),
    },
    warnings: verdict.warnings,
  };
}

/**
 * اعتماد/رفض/إلغاء/استبدال. الاعتماد يعيد تشغيل الحارس كاملًا لحظة
 * القرار (العبء والتغطية قد تغيرا منذ المقترح)، ولا يثبت التكليف
 * قبلها. الاستبدال: اعتماد الجديد وإلغاء القديم بسبب محفوظ وإخطار
 * الدكتورين. الإلغاء والرفض بسبب إلزامي محفوظ في change_reason.
 */
export async function decideAssignment(
  client: SupabaseClient,
  data: AssignmentData,
  actor: { userId: string; roleNames: readonly string[]; canApprove: boolean },
  assignmentId: string,
  action: "approve" | "reject" | "cancel" | "replace",
  reason: string,
  replacement?: ProposeInput,
): Promise<{ assignment: AssignmentRow; notified: boolean; replacedNotified?: boolean }> {
  const existing = data.assignments.find((a) => a.id === assignmentId);
  if (!existing) throw notFound("التكليف غير موجود.");
  const now = new Date().toISOString();

  if (action === "approve" || action === "reject") {
    if (!actor.canApprove)
      throw forbidden("اعتماد التكليف ورفضه لرئيس القسم أو مخوّل بصلاحية الاعتماد فقط.");
    if (!isPending(existing)) throw conflict("التكليف ليس بانتظار الاعتماد.");
  }
  if ((action === "reject" || action === "cancel" || action === "replace") && !reason.trim())
    throw validationError([
      {
        field: "reason",
        code: "REQUIRED",
        message: "سبب الرفض/الإلغاء/الاستبدال مطلوب ويُحفظ في السجل.",
      },
    ]);

  if (action === "approve") {
    const verdict = validateProposal({
      proposal: {
        doctorId: existing.instructor_id,
        sectionId: existing.section_id,
        weeklyHours: existing.weekly_hours,
        overrideReason: existing.override_reason,
        replacesAssignmentId: existing.replaces_assignment_id,
      },
      doctors: data.doctors,
      sections: data.sections,
      courses: data.courses,
      // استبعاد المقترح نفسه من فحص التكرار لحظة اعتماده
      assignments: data.assignments.filter((a) => a.id !== existing.id),
      lectures: data.lectures,
    });
    if (!verdict.ok) throw conflict(`لا يمكن الاعتماد الآن: ${verdict.errors.join(" ")}`);
    const patch: Row = {
      approval_status: "approved",
      status: "active",
      approved_by: UUID_RE.test(actor.userId) ? actor.userId : null,
      approved_at: now,
      decided_at: now,
      updated_at: now,
    };
    const { error } = await client
      .from("instructor_assignments")
      .update(patch)
      .eq("id", existing.id);
    if (error) throw conflict(migrationHint(error) ?? "تعذّر اعتماد التكليف.");
    const approved = {
      ...existing,
      approval_status: "approved",
      status: "active",
      approved_at: now,
    };
    let replacedNotified: boolean | undefined;
    if (existing.replaces_assignment_id) {
      const old = data.assignments.find((a) => a.id === existing.replaces_assignment_id);
      if (old && isApprovedActive(old)) {
        await client
          .from("instructor_assignments")
          .update({
            status: "cancelled",
            approval_status: "cancelled",
            change_reason: existing.change_reason ?? "استُبدل بتكليف معتمد جديد",
            decided_at: now,
            updated_at: now,
          })
          .eq("id", old.id);
        replacedNotified = await notifyDoctor(
          client,
          data,
          old,
          "replaced",
          existing.change_reason,
        );
        await auditAssignment(client, {
          actorId: actor.userId,
          action: "doctor_assignment.replaced",
          assignmentId: old.id,
          changes: [
            ["approval_status", old.approval_status, "cancelled"],
            ["replaced_by_assignment_id", null, existing.id],
            ["change_reason", null, existing.change_reason],
          ],
        });
      }
    }
    await auditAssignment(client, {
      actorId: actor.userId,
      action: "doctor_assignment.approved",
      assignmentId: existing.id,
      changes: [
        ["approval_status", "pending", "approved"],
        ["approved_by", null, actor.userId],
        ["override_reason", null, existing.override_reason],
      ],
    });
    const notified = await notifyDoctor(client, data, approved, "approved");
    return { assignment: approved, notified, replacedNotified };
  }

  if (action === "reject") {
    const { error } = await client
      .from("instructor_assignments")
      .update({
        approval_status: "rejected",
        status: "cancelled",
        change_reason: reason.trim(),
        decided_at: now,
        updated_at: now,
      })
      .eq("id", existing.id);
    if (error) throw conflict(migrationHint(error) ?? "تعذّر رفض التكليف.");
    await auditAssignment(client, {
      actorId: actor.userId,
      action: "doctor_assignment.rejected",
      assignmentId: existing.id,
      changes: [
        ["approval_status", existing.approval_status, "rejected"],
        ["change_reason", null, reason.trim()],
      ],
    });
    return {
      assignment: {
        ...existing,
        approval_status: "rejected",
        status: "cancelled",
        change_reason: reason.trim(),
      },
      notified: false,
    };
  }

  if (action === "cancel") {
    if (existing.status === "cancelled") throw conflict("التكليف ملغي أصلًا.");
    const { error } = await client
      .from("instructor_assignments")
      .update({
        status: "cancelled",
        approval_status: "cancelled",
        change_reason: reason.trim(),
        decided_at: now,
        updated_at: now,
      })
      .eq("id", existing.id);
    if (error) throw conflict(migrationHint(error) ?? "تعذّر إلغاء التكليف.");
    await auditAssignment(client, {
      actorId: actor.userId,
      action: "doctor_assignment.cancelled",
      assignmentId: existing.id,
      changes: [
        ["approval_status", existing.approval_status, "cancelled"],
        ["change_reason", null, reason.trim()],
      ],
    });
    const notified = isApprovedActive(existing)
      ? await notifyDoctor(client, data, existing, "cancelled", reason.trim())
      : false;
    return {
      assignment: {
        ...existing,
        status: "cancelled",
        approval_status: "cancelled",
        change_reason: reason.trim(),
      },
      notified,
    };
  }

  // replace: مقترح جديد مرتبط بالقديم؛ القديم يبقى مثبتًا حتى اعتماد الجديد
  if (!replacement?.instructor_id)
    throw validationError([
      { field: "instructor_id", code: "REQUIRED", message: "الدكتور البديل مطلوب." },
    ]);
  const proposed = await proposeAssignment(client, data, actor.userId, {
    ...replacement,
    section_id: existing.section_id,
    replaces_assignment_id: existing.id,
  });
  await client
    .from("instructor_assignments")
    .update({ change_reason: reason.trim(), updated_at: now })
    .eq("id", proposed.assignment.id);
  await auditAssignment(client, {
    actorId: actor.userId,
    action: "doctor_assignment.replacement_proposed",
    assignmentId: proposed.assignment.id,
    changes: [
      ["replaces_assignment_id", null, existing.id],
      ["change_reason", null, reason.trim()],
    ],
  });
  return {
    assignment: { ...proposed.assignment, change_reason: reason.trim() },
    notified: false,
  };
}

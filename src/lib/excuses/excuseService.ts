/**
 * إدارة الأعذار — تقديم عذر موثق عن غياب بمستند مؤيد،
 * ومراجعة بنطاق قسم الطالب، وأثر تلقائي للاعتماد على
 * احتساب الغياب، ولا أثر على فصل مغلق ومؤرشف.
 */
import crypto from "crypto";
import { conflict, forbidden, notFound, validationError } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export type ExcuseStatus = "submitted" | "under_review" | "approved" | "rejected" | "withdrawn";

export interface Excuse {
  id: string;
  studentId: string;
  attendanceRecordId: string;
  excuseType: string;
  periodStart: string;
  periodEnd: string;
  reason: string;
  attachmentRef: string;
  status: ExcuseStatus;
  reviewNotes: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

export interface AbsenceRow {
  id: string;
  studentId: string;
  status: string;
  occurredAt: string;
  termClosed: boolean;
}

export interface ExcuseRepository {
  listExcuses(): Promise<Excuse[]>;
  insertExcuse(excuse: Excuse): Promise<void>;
  updateExcuse(id: string, patch: Partial<Excuse>): Promise<void>;
  listAbsences(studentId: string): Promise<AbsenceRow[]>;
  updateAbsenceStatus(id: string, status: string): Promise<void>;
  getStudentDepartmentId(studentId: string): Promise<string | null>;
  logChange(entry: {
    action: string;
    excuseId: string;
    actorId: string;
    detail: string;
  }): Promise<void>;
}

/** مهلة تقديم العذر بعد الغياب: 7 أيام. */
export const EXCUSE_DEADLINE_DAYS = 7;

export function createExcuseService(repo: ExcuseRepository, now = () => new Date()) {
  async function submitExcuse(input: {
    studentId: string;
    attendanceRecordId: string;
    excuseType: string;
    periodStart: string;
    periodEnd: string;
    reason: string;
    attachmentRef: string;
  }): Promise<Excuse> {
    if (!input.attachmentRef?.trim()) {
      throw validationError(
        [
          {
            field: "attachmentRef",
            code: "required",
            message: "المستند المؤيد إلزامي",
          },
        ],
        "لا يُقبل عذر دون مستند مؤيد",
      );
    }
    if (!input.reason?.trim() || !input.excuseType?.trim()) {
      throw validationError(
        [
          {
            field: "reason",
            code: "required",
            message: "نوع العذر ووصف السبب مطلوبان",
          },
        ],
        "بيانات العذر ناقصة",
      );
    }
    const absence = (await repo.listAbsences(input.studentId)).find(
      (a) => a.id === input.attendanceRecordId,
    );
    if (!absence) throw notFound("سجل الغياب غير موجود لهذا الطالب");
    if (absence.termClosed) {
      throw conflict("لا أثر لأي عذر على فصل مغلق ومؤرشف");
    }
    const deadline =
      new Date(absence.occurredAt).getTime() + EXCUSE_DEADLINE_DAYS * 24 * 60 * 60 * 1000;
    if (now().getTime() > deadline) {
      throw conflict(`العذر خارج المهلة المعتمدة (${EXCUSE_DEADLINE_DAYS} أيام بعد الغياب)`);
    }
    const excuse: Excuse = {
      id: crypto.randomUUID(),
      studentId: input.studentId,
      attendanceRecordId: input.attendanceRecordId,
      excuseType: input.excuseType.trim(),
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      reason: input.reason.trim(),
      attachmentRef: input.attachmentRef.trim(),
      status: "submitted",
      reviewNotes: null,
      reviewedBy: null,
      reviewedAt: null,
    };
    await repo.insertExcuse(excuse);
    await repo.logChange({
      action: "excuse_submitted",
      excuseId: excuse.id,
      actorId: input.studentId,
      detail: `تقديم عذر ${excuse.excuseType}`,
    });
    return excuse;
  }

  async function reviewExcuse(
    id: string,
    reviewerId: string,
    reviewerDepartmentIds: string[],
    decision: "approved" | "rejected",
    notes: string,
  ): Promise<Excuse> {
    const excuse = (await repo.listExcuses()).find((e) => e.id === id);
    if (!excuse) throw notFound("العذر غير موجود");
    const studentDepartment = await repo.getStudentDepartmentId(excuse.studentId);
    if (!studentDepartment || !reviewerDepartmentIds.includes(studentDepartment)) {
      throw forbidden("لا يُراجع عذر خارج نطاق قسم المراجع");
    }
    if (excuse.status === "approved" || excuse.status === "rejected") {
      throw conflict("العذر محسوم أصلًا");
    }
    if (decision === "rejected" && !notes?.trim()) {
      throw validationError(
        [
          {
            field: "notes",
            code: "required",
            message: "سبب الرفض مطلوب للطالب",
          },
        ],
        "سبب الرفض مطلوب",
      );
    }
    const reviewedAt = now().toISOString();
    await repo.updateExcuse(id, {
      status: decision,
      reviewNotes: notes?.trim() || null,
      reviewedBy: reviewerId,
      reviewedAt,
    });
    if (decision === "approved") {
      const absences = (await repo.listAbsences(excuse.studentId)).filter(
        (a) =>
          a.status === "absent" &&
          !a.termClosed &&
          a.occurredAt >= excuse.periodStart &&
          a.occurredAt <= excuse.periodEnd,
      );
      for (const absence of absences) {
        await repo.updateAbsenceStatus(absence.id, "excused");
      }
    }
    await repo.logChange({
      action: decision === "approved" ? "excuse_approved" : "excuse_rejected",
      excuseId: id,
      actorId: reviewerId,
      detail:
        decision === "approved" ? "اعتماد عذر وتحويل غياباته إلى بعذر" : `رفض عذر: ${notes.trim()}`,
    });
    return {
      ...excuse,
      status: decision,
      reviewNotes: notes?.trim() || null,
      reviewedBy: reviewerId,
      reviewedAt,
    };
  }

  /** نسبة غياب الطالب بعد أثر الأعذار المعتمدة. */
  async function absenceRate(studentId: string): Promise<number> {
    const absences = await repo.listAbsences(studentId);
    if (absences.length === 0) return 0;
    const unexcused = absences.filter((a) => a.status === "absent").length;
    return Math.round((unexcused / absences.length) * 10000) / 100;
  }

  async function listForReview(reviewerDepartmentIds: string[]) {
    const excuses = await repo.listExcuses();
    const visible: Excuse[] = [];
    for (const excuse of excuses) {
      const dept = await repo.getStudentDepartmentId(excuse.studentId);
      if (dept && reviewerDepartmentIds.includes(dept)) visible.push(excuse);
    }
    return visible;
  }

  return { submitExcuse, reviewExcuse, absenceRate, listForReview };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function createSupabaseExcuseRepository(): ExcuseRepository {
  const db = getAdminClient();
  if (!db) throw new Error("عميل قاعدة البيانات غير متاح");
  return {
    async listExcuses() {
      const { data, error } = await db.from("absence_excuses").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        studentId: String(r.submitted_by ?? ""),
        attendanceRecordId: String(r.attendance_record_id ?? ""),
        excuseType: String(r.excuse_type ?? ""),
        periodStart: String(r.period_start ?? ""),
        periodEnd: String(r.period_end ?? ""),
        reason: String(r.reason ?? ""),
        attachmentRef: String(r.attachment_ref ?? ""),
        status: (str(r.status) ?? "submitted") as ExcuseStatus,
        reviewNotes: str(r.review_notes),
        reviewedBy: str(r.reviewed_by),
        reviewedAt: str(r.reviewed_at),
      }));
    },
    async insertExcuse(excuse) {
      const { error } = await db.from("absence_excuses").insert({
        id: excuse.id,
        attendance_record_id: excuse.attendanceRecordId,
        submitted_by: excuse.studentId,
        reason: excuse.reason,
        status: excuse.status,
        excuse_type: excuse.excuseType,
        period_start: excuse.periodStart,
        period_end: excuse.periodEnd,
        attachment_ref: excuse.attachmentRef,
      });
      if (error) throw new Error(error.message);
    },
    async updateExcuse(id, patch) {
      const row: Row = {};
      if (patch.status !== undefined) row.status = patch.status;
      if (patch.reviewNotes !== undefined) row.review_notes = patch.reviewNotes;
      if (patch.reviewedBy !== undefined) row.reviewed_by = patch.reviewedBy;
      if (patch.reviewedAt !== undefined) row.reviewed_at = patch.reviewedAt;
      const { error } = await db.from("absence_excuses").update(row).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async listAbsences(studentId) {
      const { data, error } = await db
        .from("attendance_records")
        .select("id,student_id,status,recorded_at,session_id")
        .eq("student_id", studentId);
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        studentId: String(r.student_id),
        status: String(r.status),
        occurredAt: String(r.recorded_at ?? ""),
        termClosed: false,
      }));
    },
    async updateAbsenceStatus(id, status) {
      const { error } = await db.from("attendance_records").update({ status }).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async getStudentDepartmentId(studentId) {
      const { data } = await db
        .from("user_departments")
        .select("department_id")
        .eq("user_id", studentId)
        .maybeSingle();
      return str((data as Row | null)?.department_id);
    },
    async logChange(entry) {
      const auditId = crypto.randomUUID();
      const { error } = await db.from("audit_logs").insert({
        id: auditId,
        action: entry.action,
        entity_type: "absence_excuse",
        entity_id: entry.excuseId,
        actor_id: entry.actorId,
        result: "success",
      });
      if (error) throw new Error(error.message);
      const { error: changeError } = await db.from("audit_changes").insert({
        id: crypto.randomUUID(),
        audit_log_id: auditId,
        field_name: "excuse",
        old_value: null,
        new_value: entry.detail,
      });
      if (changeError) throw new Error(changeError.message);
    },
  };
}

export const excuseService = () => createExcuseService(createSupabaseExcuseRepository());

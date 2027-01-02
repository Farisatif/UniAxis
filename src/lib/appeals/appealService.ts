/**
 * إدارة الاعتراضات — اعتراض طالب على سجل حضور يخصه خلال
 * مهلة 7 أيام، بدراسة جهة محايدة، وقرار موثّق كتابةً.
 *
 * - نوع السجل المدعوم الوحيد: attendance_record. أي نوع
 *   آخر يُرفض صراحةً (غير مدعوم)، ولا يُبنى اعتراض عليه.
 * - المهلة 7 أيام من تاريخ السجل (recorded_at في
 *   attendance_records). المتأخر يُرفض، واعتراض واحد
 *   مفتوح لكل سجل.
 * - معرّفا الطالب فضاءان: attendance_records.student_id
 *   هو students.id بينما submitted_by هو users.id؛ فيُحلّ
 *   users.id إلى students.id عبر students.user_id قبل
 *   فحص الملكية (كما في خدمة الأعذار).
 * - الجهة المحايدة تُشتق من الخادم: قائمة معرّفات
 *   المراجعين تُمرَّر من الأدوار (مشرف قسم/رئيس قسم)،
 *   ويُستبعد منها الطالب ومنشئ السجل؛ فإن كان منشئ
 *   السجل مجهولًا (لا created_by في جلسة السجل) يُغلق
 *   الاعتراض مرفوضًا بسبب موثّق.
 * - القبول ينفّذ التصحيح فورًا عبر خدمة سجلات الحضور
 *   المالكة (correctRecord) مع إعادة الاحتساب والتدقيق،
 *   ويُختم طلب التصحيح applied بقيم قبل/بعد؛ وإن فشل
 *   التصحيح بقي الاعتراض under_review ولم يُدَّعَ أي
 *   تطبيق أو تدقيق. الرفض لا يمسّ السجل أبدًا.
 */
import crypto from "crypto";
import { conflict, forbidden, notFound, validationError } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  createAttendanceRecordService,
  createSupabaseAttendanceRecordRepository,
  type AttendanceRecord,
  type AttendanceRecordRepository,
  type AttendanceRecordStatus,
} from "@/lib/attendance/attendanceRecordService";

export const APPEAL_WINDOW_DAYS = 7;
export const SUPPORTED_RECORD_TYPE = "attendance_record";

export type AppealStatus = "under_review" | "accepted" | "rejected" | "withdrawn";

export interface Appeal {
  id: string;
  studentId: string;
  recordType: string;
  recordId: string;
  recordCreatorId: string | null;
  reason: string;
  status: AppealStatus;
  reviewerId: string | null;
  decisionReason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export type CorrectionStatus = "pending" | "applied" | "rejected";

export interface CorrectionRequest {
  id: string;
  objectionId: string;
  recordType: string;
  recordId: string;
  requestedBy: string | null;
  justification: string | null;
  status: CorrectionStatus;
  oldValue: string | null;
  newValue: string | null;
  appliedAt: string | null;
  appliedBy: string | null;
  createdAt: string;
}

export interface AppealRepository {
  resolveStudentId(userId: string): Promise<string | null>;
  getAttendanceRecord(
    id: string,
  ): Promise<Pick<AttendanceRecord, "id" | "studentId" | "status" | "recordedAt"> | null>;
  getRecordCreatorId(recordId: string): Promise<string | null>;
  listOpenAppealsForRecord(recordType: string, recordId: string): Promise<Appeal[]>;
  insertAppeal(appeal: Appeal): Promise<void>;
  getAppeal(id: string): Promise<Appeal | null>;
  updateAppeal(id: string, patch: Partial<Appeal>): Promise<void>;
  insertCorrectionRequest(request: CorrectionRequest): Promise<void>;
}

export function createAppealService(
  repo: AppealRepository,
  recordRepo: AttendanceRecordRepository,
  now = () => new Date(),
) {
  const recordService = createAttendanceRecordService(recordRepo);

  async function submitAppeal(input: {
    userId: string;
    recordType: string;
    recordId: string;
    reason: string;
  }): Promise<Appeal> {
    if (!input.reason?.trim()) {
      throw validationError(
        [{ field: "reason", code: "required", message: "سبب الاعتراض مطلوب" }],
        "سبب الاعتراض مطلوب",
      );
    }
    if (input.recordType !== SUPPORTED_RECORD_TYPE) {
      throw conflict(`نوع السجل غير مدعوم: ${input.recordType} — المدعوم attendance_record فقط`);
    }
    const studentId = await repo.resolveStudentId(input.userId);
    if (!studentId) throw notFound("الطالب غير موجود");
    const record = await repo.getAttendanceRecord(input.recordId);
    if (!record) throw notFound("سجل الحضور غير موجود");
    if (record.studentId !== studentId) {
      throw forbidden("السجل لا يخصك، ولا يُعترض إلا على سجل تملكه");
    }
    if (!record.recordedAt) {
      throw conflict("لا يمكن تحديد تاريخ السجل، فلا تُحسب مهلة الاعتراض");
    }
    const daysSinceRecord = (now().getTime() - new Date(record.recordedAt).getTime()) / 86_400_000;
    if (daysSinceRecord > APPEAL_WINDOW_DAYS) {
      throw conflict(`انتهت مهلة الاعتراض (${APPEAL_WINDOW_DAYS} أيام من تاريخ السجل)`);
    }
    const open = await repo.listOpenAppealsForRecord(input.recordType, input.recordId);
    if (open.length > 0) {
      throw conflict("يوجد اعتراض مفتوح على هذا السجل أصلًا");
    }
    const recordCreatorId = await repo.getRecordCreatorId(input.recordId);
    const appeal: Appeal = {
      id: crypto.randomUUID(),
      studentId,
      recordType: input.recordType,
      recordId: input.recordId,
      recordCreatorId,
      reason: input.reason.trim(),
      status: "under_review",
      reviewerId: null,
      decisionReason: null,
      decidedBy: null,
      decidedAt: null,
      createdAt: now().toISOString(),
    };
    await repo.insertAppeal(appeal);
    return appeal;
  }

  async function decideAppeal(input: {
    appealId: string;
    reviewerId: string;
    neutralReviewerIds: string[];
    decision: "accepted" | "rejected";
    decisionReason: string;
    correctedStatus?: AttendanceRecordStatus;
  }): Promise<Appeal> {
    if (!input.decisionReason?.trim()) {
      throw validationError(
        [
          {
            field: "decisionReason",
            code: "required",
            message: "سبب القرار الكتابي مطلوب للقبول والرفض معًا",
          },
        ],
        "سبب القرار الكتابي مطلوب",
      );
    }
    const appeal = await repo.getAppeal(input.appealId);
    if (!appeal) throw notFound("الاعتراض غير موجود");
    if (appeal.status !== "under_review") {
      throw conflict("الاعتراض محسوم أصلًا");
    }
    if (!input.neutralReviewerIds.includes(input.reviewerId)) {
      throw forbidden("المراجع ليس من الجهة المحايدة المخوّلة");
    }
    if (input.reviewerId === appeal.studentId) {
      throw forbidden("لا يراجع الطالب اعتراضه بنفسه");
    }
    if (appeal.recordCreatorId && input.reviewerId === appeal.recordCreatorId) {
      throw forbidden("لا يراجع منشئ السجل اعتراضًا عليه");
    }
    const decidedAt = now().toISOString();
    // منشئ السجل مجهول: لا جهة محايدة تُشتق، فيُغلق الاعتراض
    // مرفوضًا بسبب موثّق، ولو كان القرار المطلوب قبولًا.
    if (!appeal.recordCreatorId) {
      const reason =
        `${input.decisionReason.trim()} — تعذّر تحديد منشئ السجل، ` + "فأُغلق الاعتراض مرفوضًا";
      await repo.updateAppeal(appeal.id, {
        status: "rejected",
        reviewerId: input.reviewerId,
        decisionReason: reason,
        decidedBy: input.reviewerId,
        decidedAt,
      });
      return {
        ...appeal,
        status: "rejected",
        reviewerId: input.reviewerId,
        decisionReason: reason,
        decidedBy: input.reviewerId,
        decidedAt,
      };
    }
    if (input.decision === "rejected") {
      await repo.updateAppeal(appeal.id, {
        status: "rejected",
        reviewerId: input.reviewerId,
        decisionReason: input.decisionReason.trim(),
        decidedBy: input.reviewerId,
        decidedAt,
      });
      return {
        ...appeal,
        status: "rejected",
        reviewerId: input.reviewerId,
        decisionReason: input.decisionReason.trim(),
        decidedBy: input.reviewerId,
        decidedAt,
      };
    }
    // القبول: ينفّذ التصحيح أولًا عبر الخدمة المالكة؛ وإن
    // فشل بقي الاعتراض under_review بلا أي ادعاء تطبيق.
    if (!input.correctedStatus) {
      throw validationError(
        [
          {
            field: "correctedStatus",
            code: "required",
            message: "الحالة المصححة مطلوبة عند القبول",
          },
        ],
        "الحالة المصححة مطلوبة عند القبول",
      );
    }
    const correction = await recordService.correctRecord({
      recordId: appeal.recordId,
      newStatus: input.correctedStatus,
      actorId: input.reviewerId,
      reason: input.decisionReason.trim(),
      appealId: appeal.id,
    });
    await repo.insertCorrectionRequest({
      id: crypto.randomUUID(),
      objectionId: appeal.id,
      recordType: appeal.recordType,
      recordId: appeal.recordId,
      requestedBy: input.reviewerId,
      justification: input.decisionReason.trim(),
      status: "applied",
      oldValue: correction.oldStatus,
      newValue: correction.newStatus,
      appliedAt: decidedAt,
      appliedBy: input.reviewerId,
      createdAt: decidedAt,
    });
    await repo.updateAppeal(appeal.id, {
      status: "accepted",
      reviewerId: input.reviewerId,
      decisionReason: input.decisionReason.trim(),
      decidedBy: input.reviewerId,
      decidedAt,
    });
    return {
      ...appeal,
      status: "accepted",
      reviewerId: input.reviewerId,
      decisionReason: input.decisionReason.trim(),
      decidedBy: input.reviewerId,
      decidedAt,
    };
  }

  return { submitAppeal, decideAppeal };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function createSupabaseAppealRepository(): AppealRepository {
  const db = getAdminClient();
  if (!db) throw new Error("عميل قاعدة البيانات غير متاح");
  const mapAppeal = (r: Row): Appeal => ({
    id: String(r.id),
    studentId: String(r.student_id),
    recordType: String(r.record_type),
    recordId: String(r.record_id),
    recordCreatorId: str(r.record_creator_id),
    reason: String(r.reason ?? ""),
    status: (str(r.status) ?? "under_review") as AppealStatus,
    reviewerId: str(r.reviewer_id),
    decisionReason: str(r.decision_reason),
    decidedBy: str(r.decided_by),
    decidedAt: str(r.decided_at),
    createdAt: String(r.created_at),
  });
  return {
    async resolveStudentId(userId) {
      const { data, error } = await db
        .from("students")
        .select("id")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return str((data as Row | null)?.id);
    },
    async getAttendanceRecord(id) {
      const { data, error } = await db
        .from("attendance_records")
        .select("id,student_id,status,recorded_at")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      const row = data as Row | null;
      if (!row) return null;
      return {
        id: String(row.id),
        studentId: String(row.student_id),
        status: (str(row.status) ?? "present") as AttendanceRecordStatus,
        recordedAt: str(row.recorded_at),
      };
    },
    async getRecordCreatorId(recordId) {
      const { data: record, error } = await db
        .from("attendance_records")
        .select("session_id")
        .eq("id", recordId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      const sessionId = str((record as Row | null)?.session_id);
      if (!sessionId) return null;
      const { data: session, error: sessionError } = await db
        .from("attendance_sessions")
        .select("created_by,opened_by")
        .eq("id", sessionId)
        .maybeSingle();
      if (sessionError) throw new Error(sessionError.message);
      const row = session as Row | null;
      return str(row?.created_by) ?? str(row?.opened_by);
    },
    async listOpenAppealsForRecord(recordType, recordId) {
      const { data, error } = await db
        .from("objections")
        .select("*")
        .eq("record_type", recordType)
        .eq("record_id", recordId)
        .eq("status", "under_review");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map(mapAppeal);
    },
    async insertAppeal(appeal) {
      const { error } = await db.from("objections").insert({
        id: appeal.id,
        student_id: appeal.studentId,
        record_type: appeal.recordType,
        record_id: appeal.recordId,
        record_creator_id: appeal.recordCreatorId,
        reason: appeal.reason,
        status: appeal.status,
        created_at: appeal.createdAt,
        updated_at: appeal.createdAt,
      });
      if (error) throw new Error(error.message);
    },
    async getAppeal(id) {
      const { data, error } = await db.from("objections").select("*").eq("id", id).maybeSingle();
      if (error) throw new Error(error.message);
      const row = data as Row | null;
      return row ? mapAppeal(row) : null;
    },
    async updateAppeal(id, patch) {
      const row: Row = { updated_at: new Date().toISOString() };
      if (patch.status !== undefined) row.status = patch.status;
      if (patch.reviewerId !== undefined) row.reviewer_id = patch.reviewerId;
      if (patch.decisionReason !== undefined) row.decision_reason = patch.decisionReason;
      if (patch.decidedBy !== undefined) row.decided_by = patch.decidedBy;
      if (patch.decidedAt !== undefined) row.decided_at = patch.decidedAt;
      const { error } = await db.from("objections").update(row).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async insertCorrectionRequest(request) {
      const { error } = await db.from("objection_correction_requests").insert({
        id: request.id,
        objection_id: request.objectionId,
        record_type: request.recordType,
        record_id: request.recordId,
        requested_by: request.requestedBy,
        justification: request.justification,
        status: request.status,
        old_value: request.oldValue,
        new_value: request.newValue,
        applied_at: request.appliedAt,
        applied_by: request.appliedBy,
        created_at: request.createdAt,
      });
      if (error) throw new Error(error.message);
    },
  };
}

export const appealService = () =>
  createAppealService(createSupabaseAppealRepository(), createSupabaseAttendanceRecordRepository());

import crypto from "crypto";
import { conflict, forbidden, notFound, validationError } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export type ObjectionStatus = "under_review" | "accepted" | "rejected" | "withdrawn";

export interface Objection {
  id: string;
  studentId: string;
  recordType: string;
  recordId: string;
  recordCreatorId: string;
  reason: string;
  attachments: string[];
  periodId: string;
  status: ObjectionStatus;
  reviewerId: string;
  decisionReason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ObjectionPeriod {
  id: string;
  cycle: string;
  opensAt: string;
  closesAt: string;
}

export interface ObjectionRepository {
  listObjections(): Promise<Objection[]>;
  insertObjection(objection: Objection): Promise<void>;
  updateObjection(id: string, patch: Partial<Objection>): Promise<void>;
  listPeriods(): Promise<ObjectionPeriod[]>;
  insertPeriod(period: ObjectionPeriod): Promise<void>;
  getRecord(
    recordType: string,
    recordId: string,
  ): Promise<{ ownerId: string; creatorId: string } | null>;
  requestCorrection(objection: Objection): Promise<void>;
  notifyStudent(studentId: string, title: string, body: string): Promise<void>;
  logChange(entry: {
    action: string;
    objectionId: string;
    actorId: string;
    detail: string;
    at: string;
  }): Promise<void>;
}

export function createObjectionService(repo: ObjectionRepository, now = () => new Date()) {
  function pickReviewer(
    candidates: string[],
    recordCreatorId: string,
    studentId: string,
    interestedIds: string[] = [],
  ): string {
    const reviewer = candidates.find(
      (c) => c && c !== recordCreatorId && c !== studentId && !interestedIds.includes(c),
    );
    if (!reviewer) {
      throw conflict("لا توجد جهة دراسة محايدة متاحة؛ منشئ السجل لا يدرس الاعتراض عليه");
    }
    return reviewer;
  }

  async function setPeriod(input: {
    cycle: string;
    opensAt: string;
    closesAt: string;
    actorId: string;
  }): Promise<ObjectionPeriod> {
    if (!input.cycle?.trim() || new Date(input.closesAt) <= new Date(input.opensAt)) {
      throw validationError(
        [{ field: "closesAt", code: "invalid", message: "فترة الاعتراض: الإغلاق بعد الفتح" }],
        "فترة اعتراض غير منطقية",
      );
    }
    const period: ObjectionPeriod = {
      id: crypto.randomUUID(),
      cycle: input.cycle.trim(),
      opensAt: input.opensAt,
      closesAt: input.closesAt,
    };
    await repo.insertPeriod(period);
    await repo.logChange({
      action: "objection_period_set",
      objectionId: period.id,
      actorId: input.actorId,
      detail: `ضبط فترة اعتراض ${period.cycle}: ${period.opensAt} إلى ${period.closesAt}`,
      at: now().toISOString(),
    });
    return period;
  }

  async function createObjection(input: {
    studentId: string;
    recordType: string;
    recordId: string;
    reason: string;
    attachments?: string[];
    reviewerCandidates: string[];
    interestedIds?: string[];
  }): Promise<Objection> {
    if (!input.reason?.trim() || !input.recordType?.trim() || !input.recordId?.trim()) {
      throw validationError(
        [{ field: "reason", code: "required", message: "السجل وسبب الاعتراض مطلوبان" }],
        "بيانات الاعتراض ناقصة",
      );
    }
    const at = now();
    const periods = await repo.listPeriods();
    const period = periods.find((p) => new Date(p.opensAt) <= at && at <= new Date(p.closesAt));
    if (!period) {
      const known = periods.map((p) => `${p.cycle}: ${p.opensAt} إلى ${p.closesAt}`).join("؛ ");
      throw conflict(
        known
          ? `خارج فترة الاعتراض المفتوحة. الفترات المضبوطة: ${known}`
          : "لا توجد فترة اعتراض مفتوحة حاليًا",
      );
    }
    const record = await repo.getRecord(input.recordType, input.recordId);
    if (!record) throw notFound("السجل المعترَض عليه غير موجود");
    if (record.ownerId !== input.studentId) {
      throw forbidden("لا يُقبل الاعتراض إلا على سجل يخص الطالب نفسه");
    }
    const existing = (await repo.listObjections()).find(
      (o) =>
        o.studentId === input.studentId &&
        o.recordType === input.recordType &&
        o.recordId === input.recordId &&
        o.status === "under_review",
    );
    if (existing) {
      throw conflict(`يوجد اعتراض قائم على السجل نفسه: ${existing.id}`);
    }
    const reviewerId = pickReviewer(
      input.reviewerCandidates,
      record.creatorId,
      input.studentId,
      input.interestedIds,
    );
    const objection: Objection = {
      id: crypto.randomUUID(),
      studentId: input.studentId,
      recordType: input.recordType,
      recordId: input.recordId,
      recordCreatorId: record.creatorId,
      reason: input.reason.trim(),
      attachments: input.attachments ?? [],
      periodId: period.id,
      status: "under_review",
      reviewerId,
      decisionReason: null,
      decidedBy: null,
      decidedAt: null,
      createdAt: at.toISOString(),
      updatedAt: at.toISOString(),
    };
    await repo.insertObjection(objection);
    await repo.logChange({
      action: "objection_created",
      objectionId: objection.id,
      actorId: input.studentId,
      detail: `إنشاء اعتراض على ${objection.recordType}/${objection.recordId} وإسناده لجهة محايدة: ${objection.reason}`,
      at: at.toISOString(),
    });
    return objection;
  }

  async function getObjection(id: string): Promise<Objection> {
    const objection = (await repo.listObjections()).find((o) => o.id === id);
    if (!objection) throw notFound("الاعتراض غير موجود");
    return objection;
  }

  async function withdrawObjection(id: string, studentId: string): Promise<Objection> {
    const objection = await getObjection(id);
    if (objection.studentId !== studentId) {
      throw forbidden("لا يسحب الاعتراض إلا الطالب صاحبه");
    }
    if (objection.status !== "under_review") {
      throw conflict("لا يُسحب الاعتراض بعد صدور القرار؛ القرار نهائي");
    }
    const at = now().toISOString();
    await repo.updateObjection(id, { status: "withdrawn", updatedAt: at });
    await repo.logChange({
      action: "objection_withdrawn",
      objectionId: id,
      actorId: studentId,
      detail: "سحب الاعتراض قبل صدور القرار",
      at,
    });
    return { ...objection, status: "withdrawn", updatedAt: at };
  }

  async function reassignReviewer(
    id: string,
    candidates: string[],
    actorId: string,
    justification: string,
    interestedIds: string[] = [],
  ): Promise<Objection> {
    const objection = await getObjection(id);
    if (objection.status !== "under_review") {
      throw conflict("لا يُعاد إسناد اعتراض محسوم؛ القرار نهائي");
    }
    const reviewerId = pickReviewer(
      candidates.filter((c) => c !== objection.reviewerId),
      objection.recordCreatorId,
      objection.studentId,
      interestedIds,
    );
    const at = now().toISOString();
    await repo.updateObjection(id, { reviewerId, updatedAt: at });
    await repo.logChange({
      action: "objection_reassigned",
      objectionId: id,
      actorId,
      detail: `إعادة إسناد لتعارض مصالح إلى جهة محايدة أخرى: ${justification}`,
      at,
    });
    return { ...objection, reviewerId, updatedAt: at };
  }

  async function decideObjection(
    id: string,
    reviewerId: string,
    decision: "accepted" | "rejected",
    justification: string,
  ): Promise<Objection> {
    if (!justification?.trim()) {
      throw validationError(
        [{ field: "justification", code: "required", message: "مبرر القرار مطلوب" }],
        "مبرر القرار مطلوب",
      );
    }
    const objection = await getObjection(id);
    if (objection.status !== "under_review") {
      throw conflict("قرار الدراسة نهائي ولا يُعاد فتحه");
    }
    if (reviewerId === objection.recordCreatorId) {
      throw forbidden("لا يدرس الاعتراض منشئ السجل الأصلي");
    }
    if (reviewerId !== objection.reviewerId) {
      throw forbidden("القرار لجهة الدراسة المسندة فقط");
    }
    const at = now().toISOString();
    const decided: Objection = {
      ...objection,
      status: decision,
      decisionReason: justification.trim(),
      decidedBy: reviewerId,
      decidedAt: at,
      updatedAt: at,
    };
    await repo.updateObjection(id, {
      status: decision,
      decisionReason: decided.decisionReason,
      decidedBy: reviewerId,
      decidedAt: at,
      updatedAt: at,
    });
    if (decision === "accepted") {
      await repo.requestCorrection(decided);
    }
    await repo.notifyStudent(
      objection.studentId,
      decision === "accepted" ? "قُبل اعتراضك" : "رُفض اعتراضك",
      `قرار دراسة الاعتراض على ${objection.recordType}: ${justification.trim()}`,
    );
    await repo.logChange({
      action: decision === "accepted" ? "objection_accepted" : "objection_rejected",
      objectionId: id,
      actorId: reviewerId,
      detail: `قرار نهائي ${decision === "accepted" ? "بالقبول وتصحيح السجل عبر خدمته المالكة" : "بالرفض وبقاء السجل كما هو"}: ${justification.trim()}`,
      at,
    });
    return decided;
  }

  async function listStudentObjections(studentId: string): Promise<Objection[]> {
    return (await repo.listObjections())
      .filter((o) => o.studentId === studentId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async function listReviewerQueue(reviewerId: string): Promise<Objection[]> {
    return (await repo.listObjections())
      .filter((o) => o.reviewerId === reviewerId && o.status === "under_review")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  return {
    setPeriod,
    createObjection,
    withdrawObjection,
    reassignReviewer,
    decideObjection,
    listStudentObjections,
    listReviewerQueue,
  };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

const RECORD_TABLES: Record<string, string> = {
  attendance: "attendance_records",
  attendance_record: "attendance_records",
};

export function createSupabaseObjectionRepository(): ObjectionRepository {
  const db = getAdminClient();
  if (!db) throw new Error("عميل قاعدة البيانات غير متاح");
  const mapObjection = (r: Row): Objection => ({
    id: String(r.id),
    studentId: String(r.student_id),
    recordType: String(r.record_type),
    recordId: String(r.record_id),
    recordCreatorId: String(r.record_creator_id ?? ""),
    reason: String(r.reason ?? ""),
    attachments: Array.isArray(r.attachments) ? r.attachments.map(String) : [],
    periodId: String(r.period_id ?? ""),
    status: (str(r.status) ?? "under_review") as ObjectionStatus,
    reviewerId: String(r.reviewer_id ?? ""),
    decisionReason: str(r.decision_reason),
    decidedBy: str(r.decided_by),
    decidedAt: str(r.decided_at),
    createdAt: String(r.created_at ?? ""),
    updatedAt: String(r.updated_at ?? ""),
  });
  return {
    async listObjections() {
      const { data, error } = await db.from("objections").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map(mapObjection);
    },
    async insertObjection(o) {
      const { error } = await db.from("objections").insert({
        id: o.id,
        student_id: o.studentId,
        record_type: o.recordType,
        record_id: o.recordId,
        record_creator_id: o.recordCreatorId || null,
        reason: o.reason,
        attachments: o.attachments,
        period_id: o.periodId || null,
        status: o.status,
        reviewer_id: o.reviewerId || null,
        created_at: o.createdAt,
        updated_at: o.updatedAt,
      });
      if (error) throw new Error(error.message);
    },
    async updateObjection(id, patch) {
      const row: Row = {};
      if (patch.status !== undefined) row.status = patch.status;
      if (patch.reviewerId !== undefined) row.reviewer_id = patch.reviewerId;
      if (patch.decisionReason !== undefined) row.decision_reason = patch.decisionReason;
      if (patch.decidedBy !== undefined) row.decided_by = patch.decidedBy;
      if (patch.decidedAt !== undefined) row.decided_at = patch.decidedAt;
      if (patch.updatedAt !== undefined) row.updated_at = patch.updatedAt;
      const { error } = await db.from("objections").update(row).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async listPeriods() {
      const { data, error } = await db.from("objection_periods").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        cycle: String(r.cycle ?? ""),
        opensAt: String(r.opens_at),
        closesAt: String(r.closes_at),
      }));
    },
    async insertPeriod(p) {
      const { error } = await db.from("objection_periods").insert({
        id: p.id,
        cycle: p.cycle,
        opens_at: p.opensAt,
        closes_at: p.closesAt,
      });
      if (error) throw new Error(error.message);
    },
    async getRecord(recordType, recordId) {
      const table = RECORD_TABLES[recordType];
      if (!table) return null;
      const { data, error } = await db.from(table).select("*").eq("id", recordId).maybeSingle();
      if (error) throw new Error(error.message);
      const row = data as Row | null;
      if (!row) return null;
      return {
        ownerId: String(row.student_id ?? row.user_id ?? ""),
        creatorId: String(row.created_by ?? row.recorded_by ?? row.marked_by ?? ""),
      };
    },
    async requestCorrection(o) {
      const { error } = await db.from("objection_correction_requests").insert({
        id: crypto.randomUUID(),
        objection_id: o.id,
        record_type: o.recordType,
        record_id: o.recordId,
        requested_by: o.decidedBy,
        justification: o.decisionReason,
        status: "pending",
        created_at: o.decidedAt,
      });
      if (error) throw new Error(error.message);
    },
    async notifyStudent(studentId, title, body) {
      const { error } = await db.from("notifications").insert({
        recipient_id: studentId,
        type: "objection_decision",
        title,
        body,
        created_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
    },
    async logChange(entry) {
      const auditId = crypto.randomUUID();
      const { error } = await db.from("audit_logs").insert({
        id: auditId,
        action: entry.action,
        entity_type: "objection",
        entity_id: entry.objectionId,
        actor_id: entry.actorId,
        result: "success",
        created_at: entry.at,
      });
      if (error) throw new Error(error.message);
      const { error: changeError } = await db.from("audit_changes").insert({
        id: crypto.randomUUID(),
        audit_log_id: auditId,
        field_name: "objection",
        old_value: null,
        new_value: entry.detail,
      });
      if (changeError) throw new Error(changeError.message);
    },
  };
}

export const objectionService = () => createObjectionService(createSupabaseObjectionRepository());

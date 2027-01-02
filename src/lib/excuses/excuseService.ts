/**
 * إدارة الأعذار — تقديم عذر موثق عن غياب بمستند مؤيد،
 * ومراجعة بنطاق قسم الطالب، وأثر تلقائي للاعتماد على
 * احتساب الغياب، ولا أثر على فصل مغلق ومؤرشف.
 *
 * - المهلة 7 أيام من وقوع الغياب، والمراجعة بنطاق قسم
 *   الطالب نفسه (قرارا المدير)، وتُفرضان على كل مسار
 *   (تقديم ومراجعة وقائمة مراجعة).
 * - حالة الفصل المغلق تُقرأ حيًا من قاعدة البيانات:
 *   سجل الغياب ← جلسته ← محاضرتها ← شعبتها ← فصلها،
 *   والفصل مغلق متى كان status في academic_terms خارج
 *   «active» و«planned» (حيًا كل الفصول الأربعة
 *   «planned» وتُسجَّل الغيابات عليها، فـ«planned»
 *   مفتوح لا مغلق؛ SRS لا يعرّف قيم الحالة أصلًا، وأي
 *   قيمة أخرى تُعامل كمغلقة تحفظًا إلى أن يحدد المدير).
 * - معرّفا الطالب فضاءان: attendance_records.student_id
 *   هو students.id بينما submitted_by هو users.id
 *   (students.user_id ← users.id)؛ فيُحلّ users.id إلى
 *   students.id قبل قراءة الغيابات.
 * - المرفق ملف مخزّن في Supabase Storage (حاوية
 *   excuse-attachments) لا اسم ملف فقط، مع تحقق نوع/حجم
 *   ورابط عرض موقّع للمراجع.
 * - أثر الاعتماد يمر عبر خدمة الحضور/الاحتساب
 *   (src/lib/attendance/attendanceService.ts) لا عبر
 *   تعديل مباشر على attendance_records، مع تسجيل كل
 *   تغيير حالة في attendance_revisions.
 */
import crypto from "crypto";
import { createAttendanceService } from "@/lib/attendance/attendanceService";
import { conflict, forbidden, notFound, validationError } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  EXCUSE_ATTACHMENTS_BUCKET,
  EXCUSE_ATTACHMENT_URL_TTL_SECONDS,
  validateAttachment,
  type AttachmentMeta,
} from "./attachment";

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
  attachmentMime: string | null;
  attachmentSizeBytes: number | null;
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
  recordAttendanceRevision(entry: {
    attendanceRecordId: string;
    oldValue: string;
    newValue: string;
    changedBy: string;
    reason: string;
  }): Promise<void>;
  getStudentDepartmentId(studentId: string): Promise<string | null>;
  /** يرفع ملف المرفق إلى حاوية التخزين ويعيد مساره المخزّن. */
  uploadAttachment(input: {
    studentId: string;
    excuseId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    data: Uint8Array;
  }): Promise<string>;
  /** رابط عرض موقّع للمرفق المخزّن، للمراجع ضمن نطاقه. */
  createAttachmentViewUrl(storagePath: string): Promise<string>;
  logChange(entry: {
    action: string;
    excuseId: string;
    actorId: string;
    detail: string;
  }): Promise<void>;
}

/** مهلة تقديم العذر بعد الغياب: 7 أيام. */
export const EXCUSE_DEADLINE_DAYS = 7;

export function createExcuseService(
  repo: ExcuseRepository,
  now = () => new Date(),
  attendance = createAttendanceService(repo),
) {
  async function submitExcuse(input: {
    studentId: string;
    attendanceRecordId: string;
    excuseType: string;
    periodStart: string;
    periodEnd: string;
    reason: string;
    attachmentRef: string;
    /** ملف المرفق الفعلي؛ إن وُجد يُرفع ويحلّ محله مساره المخزّن. */
    attachment?: AttachmentMeta & { data: Uint8Array };
  }): Promise<Excuse> {
    if (input.attachment) validateAttachment(input.attachment);
    if (!input.attachment && !input.attachmentRef?.trim()) {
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
    const excuseId = crypto.randomUUID();
    let attachmentRef = input.attachmentRef?.trim() ?? "";
    let attachmentMime: string | null = null;
    let attachmentSizeBytes: number | null = null;
    if (input.attachment) {
      attachmentRef = await repo.uploadAttachment({
        studentId: input.studentId,
        excuseId,
        fileName: input.attachment.fileName,
        mimeType: input.attachment.mimeType,
        sizeBytes: input.attachment.sizeBytes,
        data: input.attachment.data,
      });
      attachmentMime = input.attachment.mimeType;
      attachmentSizeBytes = input.attachment.sizeBytes;
    }
    const excuse: Excuse = {
      id: excuseId,
      studentId: input.studentId,
      attendanceRecordId: input.attendanceRecordId,
      excuseType: input.excuseType.trim(),
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      reason: input.reason.trim(),
      attachmentRef,
      attachmentMime,
      attachmentSizeBytes,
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
    if (decision === "approved") {
      const absences = (await repo.listAbsences(excuse.studentId)).filter(
        (a) => a.occurredAt >= excuse.periodStart && a.occurredAt <= excuse.periodEnd,
      );
      if (absences.some((a) => a.termClosed)) {
        throw conflict("لا أثر لأي عذر على فصل مغلق ومؤرشف");
      }
    }
    const reviewedAt = now().toISOString();
    await repo.updateExcuse(id, {
      status: decision,
      reviewNotes: notes?.trim() || null,
      reviewedBy: reviewerId,
      reviewedAt,
    });
    if (decision === "approved") {
      await attendance.applyExcusedAbsences({
        studentId: excuse.studentId,
        periodStart: excuse.periodStart,
        periodEnd: excuse.periodEnd,
        actorId: reviewerId,
        excuseId: id,
      });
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

  /** نسبة غياب الطالب بعد أثر الأعذار المعتمدة (عبر خدمة الحضور/الاحتساب). */
  async function absenceRate(studentId: string): Promise<number> {
    return attendance.absenceRate(studentId);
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

  async function listOwnExcuses(studentId: string) {
    return (await repo.listExcuses()).filter((e) => e.studentId === studentId);
  }

  async function listAllExcuses() {
    return repo.listExcuses();
  }

  async function getExcuse(id: string) {
    return (await repo.listExcuses()).find((e) => e.id === id) ?? null;
  }

  async function getStudentDepartmentId(studentId: string) {
    return repo.getStudentDepartmentId(studentId);
  }

  /**
   * رابط عرض موقّع لمرفق العذر المخزّن، بعد تحقق نطاق قسم
   * المراجع. المرفقات القديمة (اسم ملف فقط بلا مسار مخزّن)
   * لا رابط لها.
   */
  async function getAttachmentViewUrl(
    excuseId: string,
    reviewerDepartmentIds: string[],
  ): Promise<string> {
    const excuse = await getExcuse(excuseId);
    if (!excuse) throw notFound("العذر غير موجود");
    const studentDepartment = await repo.getStudentDepartmentId(excuse.studentId);
    if (!studentDepartment || !reviewerDepartmentIds.includes(studentDepartment)) {
      throw forbidden("لا يُعرض مرفق عذر خارج نطاق قسم المراجع");
    }
    if (!excuse.attachmentRef.includes("/")) {
      throw conflict("المرفق غير مخزّن في حاوية المرفقات؛ لا رابط عرض له");
    }
    return repo.createAttachmentViewUrl(excuse.attachmentRef);
  }

  return {
    submitExcuse,
    reviewExcuse,
    absenceRate,
    listForReview,
    listOwnExcuses,
    listAllExcuses,
    getExcuse,
    getStudentDepartmentId,
    getAttachmentViewUrl,
  };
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
        attachmentMime: str(r.attachment_mime),
        attachmentSizeBytes:
          r.attachment_size_bytes === null || r.attachment_size_bytes === undefined
            ? null
            : Number(r.attachment_size_bytes),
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
        attachment_mime: excuse.attachmentMime,
        attachment_size_bytes: excuse.attachmentSizeBytes,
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
      // studentId هنا users.id (المقدِّم/المسجَّل)؛ أما
      // attendance_records.student_id فهو students.id،
      // فيُحلّ عبر students.user_id (نمط ownedSections).
      // إن لم يوجد صف طالب يُستخدم المعرّف كما هو.
      const { data: studentRow } = await db
        .from("students")
        .select("id")
        .eq("user_id", studentId)
        .maybeSingle();
      const attendanceStudentId =
        (studentRow as Row | null)?.id != null ? String((studentRow as Row).id) : studentId;
      const { data, error } = await db
        .from("attendance_records")
        .select("id,student_id,status,recorded_at,session_id")
        .eq("student_id", attendanceStudentId);
      if (error) throw new Error(error.message);
      const records = (data as Row[]) ?? [];
      // حالة الفصل المغلق حيًا: سجل ← جلسة ← محاضرة ← شعبة ← فصل.
      const sessionIds = [
        ...new Set(records.map((r) => String(r.session_id ?? "")).filter(Boolean)),
      ];
      const termClosedBySession = new Map<string, boolean>();
      if (sessionIds.length > 0) {
        const { data: sessions, error: sessionsError } = await db
          .from("attendance_sessions")
          .select("id,lecture_id")
          .in("id", sessionIds);
        if (sessionsError) throw new Error(sessionsError.message);
        const sessionRows = (sessions as Row[]) ?? [];
        const lectureIds = [
          ...new Set(sessionRows.map((s) => String(s.lecture_id ?? "")).filter(Boolean)),
        ];
        const lectureBySession = new Map(
          sessionRows.map((s) => [String(s.id), String(s.lecture_id ?? "")]),
        );
        const termIdByLecture = new Map<string, string>();
        if (lectureIds.length > 0) {
          const { data: lectures, error: lecturesError } = await db
            .from("lectures")
            .select("id,section_id")
            .in("id", lectureIds);
          if (lecturesError) throw new Error(lecturesError.message);
          const lectureRows = (lectures as Row[]) ?? [];
          const sectionIds = [
            ...new Set(lectureRows.map((l) => String(l.section_id ?? "")).filter(Boolean)),
          ];
          const sectionByLecture = new Map(
            lectureRows.map((l) => [String(l.id), String(l.section_id ?? "")]),
          );
          if (sectionIds.length > 0) {
            const { data: sections, error: sectionsError } = await db
              .from("course_sections")
              .select("id,term_id")
              .in("id", sectionIds);
            if (sectionsError) throw new Error(sectionsError.message);
            const sectionRows = (sections as Row[]) ?? [];
            const termIds = [
              ...new Set(sectionRows.map((s) => String(s.term_id ?? "")).filter(Boolean)),
            ];
            const termBySection = new Map(
              sectionRows.map((s) => [String(s.id), String(s.term_id ?? "")]),
            );
            if (termIds.length > 0) {
              const { data: terms, error: termsError } = await db
                .from("academic_terms")
                .select("id,status")
                .in("id", termIds);
              if (termsError) throw new Error(termsError.message);
              // مغلق = status خارج active/planned؛ «planned»
              // مفتوح لأن الغيابات الحية مسجلة على فصول
              // «planned» (كل الفصول الأربعة حيًا).
              const closedByTerm = new Map(
                ((terms as Row[]) ?? []).map((t) => [
                  String(t.id),
                  !["active", "planned"].includes(String(t.status ?? "")),
                ]),
              );
              for (const [lectureId, sectionId] of sectionByLecture) {
                const termId = termBySection.get(sectionId) ?? "";
                termIdByLecture.set(lectureId, termId);
              }
              // يُبنى termClosed لكل جلسة من حالة فصلها.
              for (const [sessionId, lectureId] of lectureBySession) {
                const termId = termIdByLecture.get(lectureId) ?? "";
                termClosedBySession.set(sessionId, closedByTerm.get(termId) ?? false);
              }
            }
          }
        }
      }
      return records.map((r) => ({
        id: String(r.id),
        studentId: String(r.student_id),
        status: String(r.status),
        occurredAt: String(r.recorded_at ?? ""),
        termClosed: termClosedBySession.get(String(r.session_id ?? "")) ?? false,
      }));
    },
    async updateAbsenceStatus(id, status) {
      const { error } = await db.from("attendance_records").update({ status }).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async recordAttendanceRevision(entry) {
      const { error } = await db.from("attendance_revisions").insert({
        id: crypto.randomUUID(),
        attendance_record_id: entry.attendanceRecordId,
        old_value: entry.oldValue,
        new_value: entry.newValue,
        changed_by: entry.changedBy,
        reason: entry.reason,
      });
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
    async uploadAttachment(input) {
      const safeName = input.fileName.replace(/[^A-Za-z0-9._-]+/g, "_");
      const storagePath = `${input.studentId}/${input.excuseId}/${safeName}`;
      const { error } = await db.storage
        .from(EXCUSE_ATTACHMENTS_BUCKET)
        .upload(storagePath, input.data, {
          contentType: input.mimeType,
          upsert: false,
        });
      if (error) {
        if (/bucket not found/i.test(error.message)) {
          throw new Error(
            `حاوية مرفقات الأعذار غير موجودة (${EXCUSE_ATTACHMENTS_BUCKET})؛ أنشئها في Supabase Storage أولًا`,
          );
        }
        throw new Error(error.message);
      }
      return storagePath;
    },
    async createAttachmentViewUrl(storagePath) {
      const { data, error } = await db.storage
        .from(EXCUSE_ATTACHMENTS_BUCKET)
        .createSignedUrl(storagePath, EXCUSE_ATTACHMENT_URL_TTL_SECONDS);
      if (error) throw new Error(error.message);
      return data.signedUrl;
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

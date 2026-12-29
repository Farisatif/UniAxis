/**
 * إنشاء جلسات التحضير (جلسات الحضور) — فتح جلسة مرتبطة
 * بمحاضرة محددة يستطيع الدكتور أو السكرتارية عبرها
 * تسجيل حضور طلاب الشعبة، مع نافذة زمنية مرتبطة بوقت
 * المحاضرة، وقائمة طلاب متوقعة من مسجلي الشعبة، ومنع
 * أي ازدواج في إنشائها، وإغلاق يدوي أو تلقائي، وتسجيل
 * كل إنشاء وإغلاق في سجل الأنشطة.
 */
import crypto from "crypto";
import { conflict, forbidden, notFound, validationError } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export const OPEN_BEFORE_MINUTES = 15;

export type SessionStatus = "scheduled" | "open" | "closed" | "cancelled";

export interface PrepSession {
  id: string;
  lectureId: string;
  status: SessionStatus;
  openedAt: string | null;
  closedAt: string | null;
  createdBy: string;
  windowStart: string;
  windowEnd: string;
  closedBy: string | null;
  closeReason: string | null;
}

export interface PrepLecture {
  id: string;
  sectionId: string;
  startsAt: string;
  endsAt: string;
  status: string;
  doctorId: string | null;
}

export interface PrepRepository {
  listLectures(): Promise<PrepLecture[]>;
  listSessions(): Promise<PrepSession[]>;
  insertSession(session: PrepSession): Promise<void>;
  updateSession(id: string, patch: Partial<PrepSession>): Promise<void>;
  listEnrolledStudentIds(sectionId: string): Promise<string[]>;
  /** أدوار المنشئ: admin/supervisor/head أو دكتور الشعبة. */
  listActorRoles(actorId: string): Promise<string[]>;
  logChange(entry: {
    action: string;
    sessionId: string;
    actorId: string;
    detail: string;
  }): Promise<void>;
}

export function createPrepSessionService(repo: PrepRepository) {
  async function assertCreatorAuthorized(lecture: PrepLecture, actorId: string) {
    const roles = await repo.listActorRoles(actorId);
    const isStaff = roles.some((r) => ["admin", "supervisor", "head"].includes(r));
    const isLectureDoctor = lecture.doctorId === actorId;
    if (!isStaff && !isLectureDoctor) {
      throw forbidden("لا صلاحية لك على هذه الشعبة والمحاضرة");
    }
  }

  async function createSession(input: {
    lectureId: string;
    actorId: string;
    now?: Date;
  }): Promise<{ session: PrepSession; expectedStudentIds: string[] }> {
    const now = input.now ?? new Date();
    const lecture = (await repo.listLectures()).find((l) => l.id === input.lectureId);
    if (!lecture) throw notFound("المحاضرة غير موجودة");
    if (lecture.status === "cancelled") {
      throw conflict("لا تُفتح جلسة لمحاضرة ملغاة");
    }
    await assertCreatorAuthorized(lecture, input.actorId);
    const windowStart = new Date(
      new Date(lecture.startsAt).getTime() - OPEN_BEFORE_MINUTES * 60_000,
    );
    const windowEnd = new Date(lecture.endsAt);
    if (now < windowStart) {
      throw conflict(`لا تُفتح الجلسة قبل المحاضرة بأكثر من ${OPEN_BEFORE_MINUTES} دقيقة معتمدة`);
    }
    if (now > windowEnd) {
      throw conflict("انتهت نافذة المحاضرة، لا تُفتح جلستها بعد وقتها");
    }
    const sessions = await repo.listSessions();
    if (sessions.some((s) => s.lectureId === lecture.id && s.status === "open")) {
      throw conflict("توجد جلسة مفتوحة أصلًا لهذه المحاضرة");
    }
    const expectedStudentIds = await repo.listEnrolledStudentIds(lecture.sectionId);
    if (expectedStudentIds.length === 0) {
      throw validationError(
        [{ field: "sectionId", code: "empty", message: "لا طلاب مسجلون في هذه الشعبة" }],
        "لا تُنشأ جلسة لشعبة بلا طلاب مسجلين",
      );
    }
    const session: PrepSession = {
      id: crypto.randomUUID(),
      lectureId: lecture.id,
      status: "open",
      openedAt: now.toISOString(),
      closedAt: null,
      createdBy: input.actorId,
      windowStart: windowStart.toISOString(),
      windowEnd: windowEnd.toISOString(),
      closedBy: null,
      closeReason: null,
    };
    await repo.insertSession(session);
    await repo.logChange({
      action: "prep_session_created",
      sessionId: session.id,
      actorId: input.actorId,
      detail: `إنشاء جلسة تحضير لمحاضرة ${lecture.id} بقائمة متوقعة ${expectedStudentIds.length} طالبًا`,
    });
    return { session, expectedStudentIds };
  }

  async function closeSession(
    sessionId: string,
    actorId: string,
    reason = "manual",
  ): Promise<PrepSession> {
    const session = (await repo.listSessions()).find((s) => s.id === sessionId);
    if (!session) throw notFound("الجلسة غير موجودة");
    if (session.status !== "open") throw conflict("الجلسة ليست مفتوحة");
    const closedAt = new Date().toISOString();
    await repo.updateSession(sessionId, {
      status: "closed",
      closedAt,
      closedBy: actorId,
      closeReason: reason,
    });
    await repo.logChange({
      action: "prep_session_closed",
      sessionId,
      actorId,
      detail: `إغلاق جلسة تحضير (${reason})`,
    });
    return { ...session, status: "closed", closedAt, closedBy: actorId, closeReason: reason };
  }

  /** الإغلاق التلقائي بانتهاء النافذة، وجلسة فُتحت ولم تُغلق بنهاية اليوم تُغلق تلقائيًا. */
  async function autoCloseExpiredSessions(now = new Date()): Promise<number> {
    const sessions = await repo.listSessions();
    let closed = 0;
    for (const session of sessions) {
      if (session.status !== "open") continue;
      if (new Date(session.windowEnd) <= now) {
        await repo.updateSession(session.id, {
          status: "closed",
          closedAt: now.toISOString(),
          closeReason: "auto_window_end",
        });
        await repo.logChange({
          action: "prep_session_closed",
          sessionId: session.id,
          actorId: session.createdBy,
          detail: "إغلاق تلقائي بانتهاء نافذة الجلسة",
        });
        closed += 1;
      }
    }
    return closed;
  }

  async function listSessions(filter: { lectureId?: string; status?: SessionStatus } = {}) {
    return (await repo.listSessions())
      .filter((s) => !filter.lectureId || s.lectureId === filter.lectureId)
      .filter((s) => !filter.status || s.status === filter.status);
  }

  return { createSession, closeSession, autoCloseExpiredSessions, listSessions };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function createSupabasePrepRepository(): PrepRepository {
  const db = getAdminClient();
  if (!db) throw new Error("عميل قاعدة البيانات غير متاح");
  return {
    async listLectures() {
      const { data, error } = await db.from("lectures").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        sectionId: String(r.section_id),
        startsAt: String(r.starts_at),
        endsAt: String(r.ends_at),
        status: String(r.status),
        doctorId: str(r.doctor_id ?? r.instructor_id),
      }));
    },
    async listSessions() {
      const { data, error } = await db.from("attendance_sessions").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        lectureId: String(r.lecture_id),
        status: String(r.status) as SessionStatus,
        openedAt: str(r.opened_at),
        closedAt: str(r.closed_at),
        createdBy: String(r.created_by ?? ""),
        windowStart: String(r.window_start ?? ""),
        windowEnd: String(r.window_end ?? ""),
        closedBy: str(r.closed_by),
        closeReason: str(r.close_reason),
      }));
    },
    async insertSession(session) {
      const { error } = await db.from("attendance_sessions").insert({
        id: session.id,
        lecture_id: session.lectureId,
        status: session.status,
        opened_at: session.openedAt,
        created_by: session.createdBy,
        window_start: session.windowStart,
        window_end: session.windowEnd,
      });
      if (error) throw new Error(error.message);
    },
    async updateSession(id, patch) {
      const row: Row = {};
      if (patch.status !== undefined) row.status = patch.status;
      if (patch.closedAt !== undefined) row.closed_at = patch.closedAt;
      if (patch.closedBy !== undefined) row.closed_by = patch.closedBy;
      if (patch.closeReason !== undefined) row.close_reason = patch.closeReason;
      const { error } = await db.from("attendance_sessions").update(row).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async listEnrolledStudentIds(sectionId) {
      const { data, error } = await db
        .from("student_enrollments")
        .select("student_id")
        .eq("section_id", sectionId)
        .eq("status", "enrolled");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => String(r.student_id));
    },
    async listActorRoles(actorId) {
      const { data, error } = await db.from("user_roles").select("role_id").eq("user_id", actorId);
      if (error) return [];
      const roleIds = ((data as Row[]) ?? []).map((r) => String(r.role_id));
      if (!roleIds.length) return [];
      const { data: roles } = await db.from("roles").select("id,name").in("id", roleIds);
      return ((roles as Row[]) ?? []).map((r) => String(r.name));
    },
    async logChange(entry) {
      const auditId = crypto.randomUUID();
      const { error } = await db.from("audit_logs").insert({
        id: auditId,
        action: entry.action,
        entity_type: "attendance_session",
        entity_id: entry.sessionId,
        actor_id: entry.actorId,
        result: "success",
      });
      if (error) throw new Error(error.message);
      const { error: changeError } = await db.from("audit_changes").insert({
        id: crypto.randomUUID(),
        audit_log_id: auditId,
        field_name: "prep_session",
        old_value: null,
        new_value: entry.detail,
      });
      if (changeError) throw new Error(changeError.message);
    },
  };
}

export const prepSessionService = () => createPrepSessionService(createSupabasePrepRepository());

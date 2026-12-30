import crypto from "crypto";
import { conflict, forbidden, notFound, validationError } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export type SessionStatus = "scheduled" | "open" | "closed" | "cancelled";
export type ActorRole = "admin" | "head" | "supervisor" | "doctor" | "student";

export interface Actor {
  id: string;
  role: ActorRole;
  instructorId?: string | null;
}

export interface LectureRef {
  id: string;
  sectionId: string;
  courseId: string | null;
  roomId: string | null;
  instructorId: string | null;
  startsAt: string;
  endsAt: string;
  status: string;
}

export interface AttendanceSession {
  id: string;
  lectureId: string;
  sectionId: string;
  roomId: string | null;
  instructorId: string | null;
  status: SessionStatus;
  source: "manual" | "auto";
  openedAt: string | null;
  openedBy: string | null;
  closedAt: string | null;
  closedBy: string | null;
  cancelledAt: string | null;
  cancelledBy: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface AttendanceSessionRepository {
  listLectures(): Promise<LectureRef[]>;
  listSessions(): Promise<AttendanceSession[]>;
  insertSession(session: AttendanceSession): Promise<void>;
  updateSession(id: string, patch: Partial<AttendanceSession>): Promise<void>;
  isRoomAvailable(roomId: string, startsAt: string, endsAt: string): Promise<boolean>;
  logChange(entry: { actorId: string | null; action: string; sessionId: string }): Promise<void>;
}

const MANAGE_ROLES: ActorRole[] = ["admin", "head", "supervisor"];
const overlaps = (aStart: string, aEnd: string, bStart: string, bEnd: string) =>
  new Date(aStart).getTime() < new Date(bEnd).getTime() &&
  new Date(bStart).getTime() < new Date(aEnd).getTime();

export function createAttendanceSessionService(
  repo: AttendanceSessionRepository,
  now: () => Date = () => new Date(),
) {
  async function getLecture(lectureId: string): Promise<LectureRef> {
    const lecture = (await repo.listLectures()).find((l) => l.id === lectureId);
    if (!lecture) throw notFound("المحاضرة غير موجودة.");
    return lecture;
  }

  async function getSession(id: string): Promise<AttendanceSession> {
    const session = (await repo.listSessions()).find((s) => s.id === id);
    if (!session) throw notFound("جلسة التحضير غير موجودة.");
    return session;
  }

  function requireSectionInstructor(actor: Actor, lecture: LectureRef) {
    if (MANAGE_ROLES.includes(actor.role)) return;
    if (
      actor.role !== "doctor" ||
      !actor.instructorId ||
      actor.instructorId !== lecture.instructorId
    ) {
      throw forbidden("المدرس ليس مدرس هذه الشعبة، فلا يحق له فتح جلسة تحضيرها.");
    }
  }

  async function createSession(
    actor: Actor | null,
    lecture: LectureRef,
    source: "manual" | "auto",
  ): Promise<AttendanceSession> {
    if (lecture.status === "cancelled" || lecture.status === "postponed") {
      throw conflict("لا تُفتح جلسة تحضير لمحاضرة ملغاة أو مؤجلة.");
    }
    const sessions = await repo.listSessions();
    if (sessions.some((s) => s.lectureId === lecture.id && s.status !== "cancelled")) {
      throw conflict("توجد جلسة تحضير لهذه المحاضرة من قبل، فلا تُنشأ جلسة مكررة.");
    }
    const lectures = await repo.listLectures();
    const lectureById = new Map(lectures.map((l) => [l.id, l]));
    for (const other of sessions) {
      if (other.status === "cancelled" || other.status === "closed") continue;
      const otherLecture = lectureById.get(other.lectureId);
      if (
        !otherLecture ||
        !overlaps(lecture.startsAt, lecture.endsAt, otherLecture.startsAt, otherLecture.endsAt)
      )
        continue;
      if (lecture.roomId && other.roomId === lecture.roomId) {
        throw conflict("القاعة مشغولة بجلسة تحضير أخرى في نفس الوقت.");
      }
      if (lecture.instructorId && other.instructorId === lecture.instructorId) {
        throw conflict("المدرس لديه جلسة تحضير أخرى في نفس الوقت.");
      }
    }
    if (
      lecture.roomId &&
      !(await repo.isRoomAvailable(lecture.roomId, lecture.startsAt, lecture.endsAt))
    ) {
      throw conflict("القاعة غير متاحة في وقت المحاضرة.");
    }
    const session: AttendanceSession = {
      id: crypto.randomUUID(),
      lectureId: lecture.id,
      sectionId: lecture.sectionId,
      roomId: lecture.roomId,
      instructorId: lecture.instructorId,
      status: "scheduled",
      source,
      openedAt: null,
      openedBy: null,
      closedAt: null,
      closedBy: null,
      cancelledAt: null,
      cancelledBy: null,
      createdBy: actor?.id ?? null,
      createdAt: now().toISOString(),
    };
    await repo.insertSession(session);
    await repo.logChange({
      actorId: actor?.id ?? null,
      action: "attendance_session_created",
      sessionId: session.id,
    });
    return session;
  }

  async function transition(
    actor: Actor,
    id: string,
    action: "open" | "close" | "cancel",
  ): Promise<AttendanceSession> {
    const session = await getSession(id);
    const lecture = await getLecture(session.lectureId);
    requireSectionInstructor(actor, lecture);
    const at = now().toISOString();
    let patch: Partial<AttendanceSession>;
    if (action === "open") {
      if (session.status !== "scheduled") {
        throw conflict(`لا تُفتح جلسة حالتها ${session.status}؛ الفتح للمجدولة فقط.`);
      }
      patch = { status: "open", openedAt: at, openedBy: actor.id };
    } else if (action === "close") {
      if (session.status !== "open") {
        throw conflict(`لا تُغلق جلسة حالتها ${session.status}؛ الإغلاق للمفتوحة فقط.`);
      }
      patch = { status: "closed", closedAt: at, closedBy: actor.id };
    } else {
      if (session.status === "closed" || session.status === "cancelled") {
        throw conflict(`لا تُلغى جلسة حالتها ${session.status}.`);
      }
      patch = { status: "cancelled", cancelledAt: at, cancelledBy: actor.id };
    }
    await repo.updateSession(id, patch);
    await repo.logChange({
      actorId: actor.id,
      action: `attendance_session_${action === "open" ? "opened" : action === "close" ? "closed" : "cancelled"}`,
      sessionId: id,
    });
    return { ...session, ...patch };
  }

  return {
    async createManual(actor: Actor, lectureId: string): Promise<AttendanceSession> {
      if (!lectureId?.trim()) {
        throw validationError([
          { field: "lectureId", code: "REQUIRED", message: "المحاضرة مطلوبة." },
        ]);
      }
      const lecture = await getLecture(lectureId);
      requireSectionInstructor(actor, lecture);
      return createSession(actor, lecture, "manual");
    },

    async createDueSessions(at: Date = now()): Promise<AttendanceSession[]> {
      const lectures = await repo.listLectures();
      const sessions = await repo.listSessions();
      const covered = new Set(
        sessions.filter((s) => s.status !== "cancelled").map((s) => s.lectureId),
      );
      const created: AttendanceSession[] = [];
      for (const lecture of lectures) {
        if (covered.has(lecture.id)) continue;
        if (lecture.status !== "scheduled" && lecture.status !== "in_progress") continue;
        const start = new Date(lecture.startsAt).getTime();
        const end = new Date(lecture.endsAt).getTime();
        if (at.getTime() < start || at.getTime() >= end) continue;
        try {
          created.push(await createSession(null, lecture, "auto"));
        } catch {
          continue;
        }
      }
      return created;
    },

    openSession: (actor: Actor, id: string) => transition(actor, id, "open"),
    closeSession: (actor: Actor, id: string) => transition(actor, id, "close"),
    cancelSession: (actor: Actor, id: string) => transition(actor, id, "cancel"),
    getSession,

    async listSessions(
      filter: { sectionId?: string; instructorId?: string; status?: SessionStatus } = {},
    ) {
      return (await repo.listSessions()).filter(
        (s) =>
          (!filter.sectionId || s.sectionId === filter.sectionId) &&
          (!filter.instructorId || s.instructorId === filter.instructorId) &&
          (!filter.status || s.status === filter.status),
      );
    },
  };
}

export function createInMemoryAttendanceSessionRepository(
  seed: Partial<{
    lectures: LectureRef[];
    sessions: AttendanceSession[];
    unavailableRoomIds: string[];
  }> = {},
): AttendanceSessionRepository & { logs: string[] } {
  const lectures = [...(seed.lectures ?? [])];
  const sessions = [...(seed.sessions ?? [])];
  const logs: string[] = [];
  return {
    logs,
    async listLectures() {
      return [...lectures];
    },
    async listSessions() {
      return [...sessions];
    },
    async insertSession(session) {
      sessions.push(session);
    },
    async updateSession(id, patch) {
      const i = sessions.findIndex((s) => s.id === id);
      if (i >= 0) sessions[i] = { ...sessions[i], ...patch };
    },
    async isRoomAvailable(roomId) {
      return !(seed.unavailableRoomIds ?? []).includes(roomId);
    },
    async logChange(entry) {
      logs.push(entry.action);
    },
  };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function createSupabaseAttendanceSessionRepository(): AttendanceSessionRepository {
  const db = getAdminClient();
  if (!db) throw new Error("عميل قاعدة البيانات غير متاح");
  return {
    async listLectures() {
      const { data, error } = await db.from("lectures").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        sectionId: String(r.section_id),
        courseId: str(r.course_id),
        roomId: str(r.room_id),
        instructorId: str(r.instructor_id),
        startsAt: String(r.starts_at),
        endsAt: String(r.ends_at),
        status: String(r.status),
      }));
    },
    async listSessions() {
      const { data, error } = await db.from("attendance_sessions").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        lectureId: String(r.lecture_id),
        sectionId: String(r.section_id),
        roomId: str(r.room_id),
        instructorId: str(r.instructor_id),
        status: String(r.status) as SessionStatus,
        source: r.source === "auto" ? "auto" : "manual",
        openedAt: str(r.opened_at),
        openedBy: str(r.opened_by),
        closedAt: str(r.closed_at),
        closedBy: str(r.closed_by),
        cancelledAt: str(r.cancelled_at),
        cancelledBy: str(r.cancelled_by),
        createdBy: str(r.created_by),
        createdAt: String(r.created_at),
      }));
    },
    async insertSession(session) {
      const { error } = await db.from("attendance_sessions").insert({
        id: session.id,
        lecture_id: session.lectureId,
        section_id: session.sectionId,
        room_id: session.roomId,
        instructor_id: session.instructorId,
        status: session.status,
        source: session.source,
        created_by: session.createdBy,
        created_at: session.createdAt,
      });
      if (error) throw new Error(error.message);
    },
    async updateSession(id, patch) {
      const row: Row = {};
      if (patch.status !== undefined) row.status = patch.status;
      if (patch.openedAt !== undefined) row.opened_at = patch.openedAt;
      if (patch.openedBy !== undefined) row.opened_by = patch.openedBy;
      if (patch.closedAt !== undefined) row.closed_at = patch.closedAt;
      if (patch.closedBy !== undefined) row.closed_by = patch.closedBy;
      if (patch.cancelledAt !== undefined) row.cancelled_at = patch.cancelledAt;
      if (patch.cancelledBy !== undefined) row.cancelled_by = patch.cancelledBy;
      const { error } = await db.from("attendance_sessions").update(row).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async isRoomAvailable(roomId, startsAt, endsAt) {
      const { data, error } = await db
        .from("room_unavailability")
        .select("id")
        .eq("room_id", roomId)
        .lt("starts_at", endsAt)
        .gt("ends_at", startsAt);
      if (error) return true;
      return ((data as Row[]) ?? []).length === 0;
    },
    async logChange(entry) {
      const { error } = await db.from("audit_logs").insert({
        id: crypto.randomUUID(),
        action: entry.action,
        entity_type: "attendance_session",
        entity_id: entry.sessionId,
        actor_id: entry.actorId,
        result: "success",
      });
      if (error) throw new Error(error.message);
    },
  };
}

/**
 * خدمات الجداول — مواعيد اللقاءات الأسبوعية للشعب
 * (اليوم، الوقت، القاعة، الدكتور) مع كشف التعارضات
 * الثلاثة (الدكتور، القاعة، الشعبة) ومنعها عند الإنشاء
 * والتعديل، وإدارة المواعيد (تعديل/حذف/إيقاف مؤقت)
 * واستعلامات العرض، مع تسجيل كل تغيير في سجل الأنشطة.
 */
import crypto from "crypto";
import { conflict, notFound, validationError, type ValidationDetail } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export const MIN_MEETING_MINUTES = 15;
export const MAX_MEETING_MINUTES = 240;

export interface ScheduleEntry {
  sectionId: string;
  termId: string;
  sectionCode: string;
  sectionType: string;
  status: string;
  scheduleDay: string | null;
  startTime: string | null;
  endTime: string | null;
  roomId: string | null;
  doctorId: string | null;
  pausedUntil: string | null;
}

export interface ScheduleRoom {
  id: string;
  roomType: string | null;
  status: string;
}

export interface ScheduleTerm {
  id: string;
  startDate: string;
  endDate: string;
}

export interface ScheduleRepository {
  listEntries(): Promise<ScheduleEntry[]>;
  updateEntry(sectionId: string, patch: Partial<ScheduleEntry>): Promise<void>;
  listRooms(): Promise<ScheduleRoom[]>;
  listTerms(): Promise<ScheduleTerm[]>;
  countLecturesForSection(sectionId: string): Promise<number>;
  logChange(entry: {
    action: string;
    sectionId: string;
    actorId: string;
    detail: string;
  }): Promise<void>;
}

const DAY_ORDER: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

function detail(field: string, message: string): ValidationDetail {
  return { field, code: "invalid", message };
}

function minutesBetween(start: string, end: string): number {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  return eh * 60 + em - (sh * 60 + sm);
}

export function createScheduleService(repo: ScheduleRepository) {
  async function getEntry(sectionId: string): Promise<ScheduleEntry> {
    const entry = (await repo.listEntries()).find((e) => e.sectionId === sectionId);
    if (!entry) throw notFound("الشعبة غير موجودة");
    return entry;
  }

  function validateTimes(start: string, end: string): void {
    const details: ValidationDetail[] = [];
    const duration = minutesBetween(start, end);
    if (duration <= 0) {
      details.push(detail("endTime", "وقت الانتهاء يجب أن يكون بعد وقت البدء"));
    } else if (duration < MIN_MEETING_MINUTES || duration > MAX_MEETING_MINUTES) {
      details.push(
        detail("endTime", `مدة اللقاء يجب أن تكون بين ${MIN_MEETING_MINUTES} دقيقة و4 ساعات`),
      );
    }
    if (details.length) throw validationError(details, "وقت اللقاء غير صالح");
  }

  function assertNoConflict(entries: ScheduleEntry[], candidate: ScheduleEntry): void {
    if (!candidate.scheduleDay || !candidate.startTime || !candidate.endTime) return;
    for (const other of entries) {
      if (other.sectionId === candidate.sectionId) continue;
      if (other.status !== "active" && other.status !== "planned") continue;
      if (other.pausedUntil && new Date(other.pausedUntil) > new Date()) continue;
      if (other.scheduleDay !== candidate.scheduleDay) continue;
      if (!other.startTime || !other.endTime) continue;
      const overlap = candidate.startTime < other.endTime && other.startTime < candidate.endTime;
      if (!overlap) continue;
      if (other.sectionId && candidate.doctorId && other.doctorId === candidate.doctorId) {
        throw conflict(`تعارض الدكتور مع شعبة «${other.sectionCode}» في نفس الوقت`);
      }
      if (other.roomId && candidate.roomId && other.roomId === candidate.roomId) {
        throw conflict(`تعارض القاعة مع شعبة «${other.sectionCode}» في نفس الوقت`);
      }
      if (other.termId === candidate.termId && other.sectionId === candidate.sectionId) {
        throw conflict(`تعارض الشعبة مع لقاء قائم لنفس الشعبة في نفس الوقت`);
      }
    }
  }

  async function setMeeting(
    input: {
      sectionId: string;
      scheduleDay: string;
      startTime: string;
      endTime: string;
      roomId?: string | null;
      doctorId?: string | null;
      actorId: string;
    },
    existing?: ScheduleEntry,
  ): Promise<ScheduleEntry> {
    validateTimes(input.startTime, input.endTime);
    const entries = await repo.listEntries();
    const entry = existing ?? (await getEntry(input.sectionId));
    const term = (await repo.listTerms()).find((t) => t.id === entry.termId);
    if (!term) throw notFound("الفصل الدراسي غير موجود");
    const dayIndex = DAY_ORDER[input.scheduleDay.toLowerCase()];
    if (dayIndex === undefined) {
      throw validationError(
        [detail("scheduleDay", `يوم الجدول غير معروف: ${input.scheduleDay}`)],
        "يوم الجدول غير صالح",
      );
    }
    // يوم اللقاء يجب أن يقع ضمن تواريخ الفصل
    const cursor = new Date(`${term.startDate}T00:00:00Z`);
    const end = new Date(`${term.endDate}T00:00:00Z`);
    let dayInTerm = false;
    while (cursor <= end) {
      if (cursor.getUTCDay() === dayIndex) {
        dayInTerm = true;
        break;
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    if (!dayInTerm) {
      throw validationError(
        [detail("scheduleDay", "يوم اللقاء خارج تواريخ الفصل الدراسي")],
        "الموعد خارج تواريخ الفصل",
      );
    }
    if (input.roomId) {
      const room = (await repo.listRooms()).find((r) => r.id === input.roomId);
      if (!room) throw notFound("القاعة غير موجودة");
      if (room.status !== "active") throw conflict("القاعة غير متاحة");
      const needsLab = entry.sectionType === "practical" || entry.sectionType === "lab";
      if (needsLab && room.roomType !== "lab") {
        throw conflict("اللقاء العملي أو المختبري يتطلب قاعة من نوع معمل");
      }
    }
    const candidate: ScheduleEntry = {
      ...entry,
      scheduleDay: input.scheduleDay,
      startTime: input.startTime,
      endTime: input.endTime,
      roomId: input.roomId ?? entry.roomId,
      doctorId: input.doctorId ?? entry.doctorId,
    };
    assertNoConflict(entries, candidate);
    await repo.updateEntry(entry.sectionId, {
      scheduleDay: candidate.scheduleDay,
      startTime: candidate.startTime,
      endTime: candidate.endTime,
      roomId: candidate.roomId,
      doctorId: candidate.doctorId,
    });
    await repo.logChange({
      action: "schedule_meeting_set",
      sectionId: entry.sectionId,
      actorId: input.actorId,
      detail: `موعد ${candidate.scheduleDay} ${candidate.startTime}-${candidate.endTime} لشعبة ${entry.sectionCode}`,
    });
    return candidate;
  }

  async function updateMeeting(input: {
    sectionId: string;
    scheduleDay?: string;
    startTime?: string;
    endTime?: string;
    roomId?: string | null;
    doctorId?: string | null;
    actorId: string;
  }): Promise<ScheduleEntry> {
    const entry = await getEntry(input.sectionId);
    const merged = {
      sectionId: input.sectionId,
      scheduleDay: input.scheduleDay ?? entry.scheduleDay ?? "",
      startTime: input.startTime ?? entry.startTime ?? "",
      endTime: input.endTime ?? entry.endTime ?? "",
      roomId: input.roomId !== undefined ? input.roomId : entry.roomId,
      doctorId: input.doctorId !== undefined ? input.doctorId : entry.doctorId,
      actorId: input.actorId,
    };
    return setMeeting(merged, entry);
  }

  async function deleteMeeting(sectionId: string, actorId: string): Promise<void> {
    const entry = await getEntry(sectionId);
    if (!entry.scheduleDay) throw notFound("لا موعد محدد لهذه الشعبة");
    const lectures = await repo.countLecturesForSection(sectionId);
    if (lectures > 0) {
      throw conflict("لا يُحذف موعد بدأت محاضراته");
    }
    await repo.updateEntry(sectionId, {
      scheduleDay: null,
      startTime: null,
      endTime: null,
      roomId: null,
    });
    await repo.logChange({
      action: "schedule_meeting_deleted",
      sectionId,
      actorId,
      detail: `حذف موعد شعبة ${entry.sectionCode} قبل بدء محاضراتها`,
    });
  }

  async function pauseMeeting(
    sectionId: string,
    until: string,
    actorId: string,
  ): Promise<ScheduleEntry> {
    const entry = await getEntry(sectionId);
    if (new Date(until) <= new Date()) {
      throw validationError(
        [detail("pausedUntil", "تاريخ نهاية الإيقاف يجب أن يكون في المستقبل")],
        "تاريخ الإيقاف غير صالح",
      );
    }
    await repo.updateEntry(sectionId, { pausedUntil: until });
    await repo.logChange({
      action: "schedule_meeting_paused",
      sectionId,
      actorId,
      detail: `إيقاف مؤقت لموعد شعبة ${entry.sectionCode} حتى ${until}`,
    });
    return { ...entry, pausedUntil: until };
  }

  async function listWeeklySchedule(
    filter: {
      sectionId?: string;
      doctorId?: string;
      roomId?: string;
      termId?: string;
    } = {},
  ): Promise<ScheduleEntry[]> {
    const entries = await repo.listEntries();
    return entries
      .filter((e) => e.scheduleDay && e.startTime && e.endTime)
      .filter((e) => !filter.sectionId || e.sectionId === filter.sectionId)
      .filter((e) => !filter.doctorId || e.doctorId === filter.doctorId)
      .filter((e) => !filter.roomId || e.roomId === filter.roomId)
      .filter((e) => !filter.termId || e.termId === filter.termId)
      .sort(
        (a, b) =>
          DAY_ORDER[a.scheduleDay!.toLowerCase()] - DAY_ORDER[b.scheduleDay!.toLowerCase()] ||
          a.startTime!.localeCompare(b.startTime!),
      );
  }

  /** بيانات الجدول منظمة لخدمة توليد المحاضرات. */
  async function scheduleForLectureGeneration(termId: string) {
    const entries = await listWeeklySchedule({ termId });
    return entries.map((e) => ({
      sectionId: e.sectionId,
      scheduleDay: e.scheduleDay,
      startTime: e.startTime,
      endTime: e.endTime,
      roomId: e.roomId,
      doctorId: e.doctorId,
      pausedUntil: e.pausedUntil,
    }));
  }

  return {
    setMeeting,
    updateMeeting,
    deleteMeeting,
    pauseMeeting,
    listWeeklySchedule,
    listDoctorSchedule: (doctorId: string, termId?: string) =>
      listWeeklySchedule({ doctorId, termId }),
    listRoomSchedule: (roomId: string, termId?: string) => listWeeklySchedule({ roomId, termId }),
    scheduleForLectureGeneration,
  };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function createSupabaseScheduleRepository(): ScheduleRepository {
  const db = getAdminClient();
  if (!db) throw new Error("عميل قاعدة البيانات غير متاح");
  return {
    async listEntries() {
      const { data, error } = await db.from("course_sections").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        sectionId: String(r.id),
        termId: String(r.term_id),
        sectionCode: String(r.section_code),
        sectionType: String(r.section_type ?? "theoretical"),
        status: String(r.status),
        scheduleDay: str(r.schedule_day),
        startTime: str(r.start_time),
        endTime: str(r.end_time),
        roomId: str(r.room_id),
        doctorId: str(r.doctor_id),
        pausedUntil: str(r.schedule_paused_until),
      }));
    },
    async updateEntry(sectionId, patch) {
      const row: Row = {};
      if (patch.scheduleDay !== undefined) row.schedule_day = patch.scheduleDay;
      if (patch.startTime !== undefined) row.start_time = patch.startTime;
      if (patch.endTime !== undefined) row.end_time = patch.endTime;
      if (patch.roomId !== undefined) row.room_id = patch.roomId;
      if (patch.doctorId !== undefined) row.doctor_id = patch.doctorId;
      if (patch.pausedUntil !== undefined) row.schedule_paused_until = patch.pausedUntil;
      const { error } = await db.from("course_sections").update(row).eq("id", sectionId);
      if (error) throw new Error(error.message);
    },
    async listRooms() {
      const { data, error } = await db.from("rooms").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        roomType: str(r.room_type),
        status: String(r.status ?? "active"),
      }));
    },
    async listTerms() {
      const { data, error } = await db.from("academic_terms").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        startDate: String(r.start_date),
        endDate: String(r.end_date),
      }));
    },
    async countLecturesForSection(sectionId) {
      const { count, error } = await db
        .from("lectures")
        .select("id", { count: "exact", head: true })
        .eq("section_id", sectionId);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    async logChange(entry) {
      const auditId = crypto.randomUUID();
      const { error } = await db.from("audit_logs").insert({
        id: auditId,
        action: entry.action,
        entity_type: "course_section",
        entity_id: entry.sectionId,
        actor_id: entry.actorId,
        result: "success",
      });
      if (error) throw new Error(error.message);
      const { error: changeError } = await db.from("audit_changes").insert({
        id: crypto.randomUUID(),
        audit_log_id: auditId,
        field_name: "schedule",
        old_value: null,
        new_value: entry.detail,
      });
      if (changeError) throw new Error(changeError.message);
    },
  };
}

export const scheduleService = () => createScheduleService(createSupabaseScheduleRepository());

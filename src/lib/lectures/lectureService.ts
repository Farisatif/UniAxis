/**
 * خدمات المحاضرات — توليد محاضرات الشعبة من جدولها الأسبوعي
 * عبر أسابيع الفصل مع استثناء الإجازات ومنع التكرار، إدارة
 * الحالات (مجدولة/عُقدت/ملغاة/مؤجلة)، المحاضرات الإضافية
 * والتعويضية بفحص تعارض كامل، واستعلامات للخدمات المستهلكة.
 */
import crypto from "crypto";
import { conflict, notFound, validationError, type ValidationDetail } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export type LectureStatus = "scheduled" | "in_progress" | "completed" | "cancelled" | "postponed";
export type LectureType = "regular" | "extra" | "makeup";

export interface Lecture {
  id: string;
  sectionId: string;
  instructorId: string | null;
  roomId: string | null;
  startsAt: string;
  endsAt: string;
  status: LectureStatus;
  lectureType: LectureType;
  originalLectureId: string | null;
  cancelReason: string | null;
  cancelledBy: string | null;
}

export interface LectureSection {
  id: string;
  termId: string;
  status: string;
  scheduleDay: string | null;
  startTime: string | null;
  endTime: string | null;
  roomId: string | null;
  doctorId: string | null;
}

export interface LectureTerm {
  id: string;
  startDate: string;
  endDate: string;
}

export interface LectureRepository {
  listLectures(): Promise<Lecture[]>;
  insertLecture(lecture: Lecture): Promise<void>;
  updateLecture(id: string, patch: Partial<Lecture>): Promise<void>;
  listSections(): Promise<LectureSection[]>;
  listTerms(): Promise<LectureTerm[]>;
  logAudit(entry: { action: string; lectureId: string; detail: string }): Promise<void>;
}

const DAY_INDEX: Record<string, number> = {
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

function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return new Date(aStart) < new Date(bEnd) && new Date(bStart) < new Date(aEnd);
}

export function createLectureService(repo: LectureRepository) {
  async function getLecture(id: string): Promise<Lecture> {
    const lecture = (await repo.listLectures()).find((l) => l.id === id);
    if (!lecture) throw notFound("المحاضرة غير موجودة");
    return lecture;
  }

  function assertNoConflict(
    lectures: Lecture[],
    candidate: {
      sectionId: string;
      instructorId: string | null;
      roomId: string | null;
      startsAt: string;
      endsAt: string;
    },
  ): void {
    const active = lectures.filter((l) => l.status === "scheduled" || l.status === "in_progress");
    for (const other of active) {
      if (!overlaps(candidate.startsAt, candidate.endsAt, other.startsAt, other.endsAt)) {
        continue;
      }
      if (other.sectionId === candidate.sectionId) {
        throw conflict("تعارض مع محاضرة قائمة لنفس الشعبة في نفس الوقت");
      }
      if (candidate.instructorId && other.instructorId === candidate.instructorId) {
        throw conflict("تعارض مع محاضرة قائمة لنفس الدكتور في نفس الوقت");
      }
      if (candidate.roomId && other.roomId === candidate.roomId) {
        throw conflict("تعارض مع محاضرة قائمة في نفس القاعة في نفس الوقت");
      }
    }
  }

  /** توليد محاضرات الشعبة لكل أسبوع من الفصل، بلا تكرار وبلا إجازات. */
  async function generateLectures(
    sectionId: string,
    options: { holidays?: string[] } = {},
  ): Promise<{ created: number; skippedExisting: number; skippedHolidays: number }> {
    const sections = await repo.listSections();
    const section = sections.find((s) => s.id === sectionId);
    if (!section) throw notFound("الشعبة غير موجودة");
    if (!section.scheduleDay || !section.startTime || !section.endTime) {
      throw validationError(
        [detail("scheduleDay", "الشعبة بلا موعد أسبوعي في جدولها")],
        "لا يمكن توليد محاضرات شعبة بلا جدول",
      );
    }
    const term = (await repo.listTerms()).find((t) => t.id === section.termId);
    if (!term) throw notFound("الفصل الدراسي غير موجود");
    const holidays = new Set(options.holidays ?? []);
    const existing = await repo.listLectures();
    const existingKeys = new Set(
      existing
        .filter((l) => l.sectionId === sectionId && l.lectureType === "regular")
        .map((l) => new Date(l.startsAt).toISOString()),
    );
    const targetDay = DAY_INDEX[section.scheduleDay.toLowerCase()];
    if (targetDay === undefined) {
      throw validationError(
        [detail("scheduleDay", `يوم الجدول غير معروف: ${section.scheduleDay}`)],
        "يوم الجدول غير صالح",
      );
    }
    let created = 0;
    let skippedExisting = 0;
    let skippedHolidays = 0;
    const cursor = new Date(`${term.startDate}T00:00:00Z`);
    const end = new Date(`${term.endDate}T00:00:00Z`);
    while (cursor <= end) {
      if (cursor.getUTCDay() === targetDay) {
        const date = cursor.toISOString().slice(0, 10);
        if (holidays.has(date)) {
          skippedHolidays += 1;
        } else {
          const startsAt = `${date}T${section.startTime}:00Z`;
          const endsAt = `${date}T${section.endTime}:00Z`;
          if (existingKeys.has(new Date(startsAt).toISOString())) {
            skippedExisting += 1;
          } else {
            await repo.insertLecture({
              id: crypto.randomUUID(),
              sectionId,
              instructorId: section.doctorId,
              roomId: section.roomId,
              startsAt,
              endsAt,
              status: "scheduled",
              lectureType: "regular",
              originalLectureId: null,
              cancelReason: null,
              cancelledBy: null,
            });
            created += 1;
          }
        }
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    await repo.logAudit({
      action: "lectures_generated",
      lectureId: sectionId,
      detail: `توليد ${created} محاضرة، موجود سابقًا ${skippedExisting}، إجازات ${skippedHolidays}`,
    });
    return { created, skippedExisting, skippedHolidays };
  }

  async function cancelLecture(
    id: string,
    input: { reason: string; actorId: string },
  ): Promise<Lecture> {
    const lecture = await getLecture(id);
    if (!input.reason?.trim()) {
      throw validationError([detail("reason", "سبب الإلغاء مطلوب")], "سبب الإلغاء مطلوب");
    }
    if (lecture.status === "completed") {
      throw conflict("لا تُلغى محاضرة عُقدت");
    }
    await repo.updateLecture(id, {
      status: "cancelled",
      cancelReason: input.reason,
      cancelledBy: input.actorId,
    });
    await repo.logAudit({
      action: "lecture_cancelled",
      lectureId: id,
      detail: `إلغاء بواسطة ${input.actorId}: ${input.reason}`,
    });
    return {
      ...lecture,
      status: "cancelled",
      cancelReason: input.reason,
      cancelledBy: input.actorId,
    };
  }

  async function markHeld(id: string): Promise<Lecture> {
    const lecture = await getLecture(id);
    if (lecture.status === "cancelled" || lecture.status === "postponed") {
      throw conflict("لا تُعقد محاضرة ملغاة أو مؤجلة");
    }
    await repo.updateLecture(id, { status: "completed" });
    return { ...lecture, status: "completed" };
  }

  async function createExtraOrMakeup(input: {
    sectionId: string;
    instructorId?: string | null;
    roomId?: string | null;
    startsAt: string;
    endsAt: string;
    lectureType: "extra" | "makeup";
    originalLectureId?: string | null;
  }): Promise<Lecture> {
    if (!(new Date(input.endsAt) > new Date(input.startsAt))) {
      throw validationError(
        [detail("endsAt", "نهاية المحاضرة يجب أن تكون بعد بدايتها")],
        "وقت المحاضرة غير صالح",
      );
    }
    if (input.lectureType === "makeup" && !input.originalLectureId) {
      throw validationError(
        [detail("originalLectureId", "المحاضرة التعويضية ترتبط بأصلها الملغي أو المؤجل")],
        "ربط التعويضية بأصلها مطلوب",
      );
    }
    const lectures = await repo.listLectures();
    if (input.originalLectureId) {
      const original = lectures.find((l) => l.id === input.originalLectureId);
      if (!original) throw notFound("المحاضرة الأصلية غير موجودة");
      if (original.status !== "cancelled" && original.status !== "postponed") {
        throw conflict("التعويضية ترتبط بمحاضرة ملغاة أو مؤجلة فقط");
      }
    }
    const candidate = {
      sectionId: input.sectionId,
      instructorId: input.instructorId ?? null,
      roomId: input.roomId ?? null,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
    };
    assertNoConflict(lectures, candidate);
    const lecture: Lecture = {
      id: crypto.randomUUID(),
      ...candidate,
      status: "scheduled",
      lectureType: input.lectureType,
      originalLectureId: input.originalLectureId ?? null,
      cancelReason: null,
      cancelledBy: null,
    };
    await repo.insertLecture(lecture);
    await repo.logAudit({
      action: input.lectureType === "makeup" ? "lecture_makeup_created" : "lecture_extra_created",
      lectureId: lecture.id,
      detail:
        input.lectureType === "makeup"
          ? `تعويضية مرتبطة بالأصل ${input.originalLectureId}`
          : "محاضرة إضافية خارج الجدول",
    });
    return lecture;
  }

  /** تأجيل محاضرة وربطها بتعويضية عند إنشائها. */
  async function postponeLecture(
    id: string,
    makeup?: { startsAt: string; endsAt: string; roomId?: string | null },
  ): Promise<{ lecture: Lecture; makeup: Lecture | null }> {
    const lecture = await getLecture(id);
    if (lecture.status === "completed" || lecture.status === "cancelled") {
      throw conflict("لا تُؤجل محاضرة عُقدت أو أُلغيت");
    }
    await repo.updateLecture(id, { status: "postponed" });
    await repo.logAudit({
      action: "lecture_postponed",
      lectureId: id,
      detail: "تأجيل محاضرة",
    });
    let makeupLecture: Lecture | null = null;
    if (makeup) {
      makeupLecture = await createExtraOrMakeup({
        sectionId: lecture.sectionId,
        instructorId: lecture.instructorId,
        roomId: makeup.roomId ?? lecture.roomId,
        startsAt: makeup.startsAt,
        endsAt: makeup.endsAt,
        lectureType: "makeup",
        originalLectureId: id,
      });
    }
    return { lecture: { ...lecture, status: "postponed" }, makeup: makeupLecture };
  }

  async function listLectures(
    filter: {
      sectionId?: string;
      instructorId?: string;
      termId?: string;
      status?: LectureStatus;
      lectureType?: LectureType;
      from?: string;
      to?: string;
    } = {},
  ): Promise<Lecture[]> {
    let lectures = await repo.listLectures();
    if (filter.termId) {
      const sections = await repo.listSections();
      const termSections = new Set(
        sections.filter((s) => s.termId === filter.termId).map((s) => s.id),
      );
      lectures = lectures.filter((l) => termSections.has(l.sectionId));
    }
    return lectures
      .filter((l) => !filter.sectionId || l.sectionId === filter.sectionId)
      .filter((l) => !filter.instructorId || l.instructorId === filter.instructorId)
      .filter((l) => !filter.status || l.status === filter.status)
      .filter((l) => !filter.lectureType || l.lectureType === filter.lectureType)
      .filter((l) => !filter.from || new Date(l.startsAt) >= new Date(filter.from))
      .filter((l) => !filter.to || new Date(l.startsAt) <= new Date(filter.to))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  async function nextLecture(sectionId: string, now: Date = new Date()): Promise<Lecture | null> {
    const upcoming = (await listLectures({ sectionId, status: "scheduled" })).filter(
      (l) => new Date(l.startsAt) >= now,
    );
    return upcoming[0] ?? null;
  }

  return {
    generateLectures,
    cancelLecture,
    markHeld,
    postponeLecture,
    createExtraLecture: (input: {
      sectionId: string;
      instructorId?: string | null;
      roomId?: string | null;
      startsAt: string;
      endsAt: string;
    }) => createExtraOrMakeup({ ...input, lectureType: "extra" }),
    createMakeupLecture: (input: {
      sectionId: string;
      instructorId?: string | null;
      roomId?: string | null;
      startsAt: string;
      endsAt: string;
      originalLectureId: string;
    }) => createExtraOrMakeup({ ...input, lectureType: "makeup" }),
    listLectures,
    nextLecture,
  };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function createSupabaseLectureRepository(): LectureRepository {
  const db = getAdminClient();
  if (!db) throw new Error("عميل قاعدة البيانات غير متاح");
  return {
    async listLectures() {
      const { data, error } = await db.from("lectures").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        sectionId: String(r.section_id),
        instructorId: str(r.instructor_id),
        roomId: str(r.room_id),
        startsAt: String(r.starts_at),
        endsAt: String(r.ends_at),
        status: String(r.status) as LectureStatus,
        lectureType: (str(r.lecture_type) ?? "regular") as LectureType,
        originalLectureId: str(r.original_lecture_id),
        cancelReason: str(r.cancel_reason),
        cancelledBy: str(r.cancelled_by),
      }));
    },
    async insertLecture(l) {
      const { error } = await db.from("lectures").insert({
        id: l.id,
        section_id: l.sectionId,
        instructor_id: l.instructorId,
        room_id: l.roomId,
        starts_at: l.startsAt,
        ends_at: l.endsAt,
        status: l.status,
        lecture_type: l.lectureType,
        original_lecture_id: l.originalLectureId,
        cancel_reason: l.cancelReason,
        cancelled_by: l.cancelledBy,
      });
      if (error) throw new Error(error.message);
    },
    async updateLecture(id, patch) {
      const row: Row = {};
      if (patch.status !== undefined) row.status = patch.status;
      if (patch.startsAt !== undefined) row.starts_at = patch.startsAt;
      if (patch.endsAt !== undefined) row.ends_at = patch.endsAt;
      if (patch.roomId !== undefined) row.room_id = patch.roomId;
      if (patch.instructorId !== undefined) row.instructor_id = patch.instructorId;
      if (patch.cancelReason !== undefined) row.cancel_reason = patch.cancelReason;
      if (patch.cancelledBy !== undefined) row.cancelled_by = patch.cancelledBy;
      const { error } = await db.from("lectures").update(row).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async listSections() {
      const { data, error } = await db.from("course_sections").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        termId: String(r.term_id),
        status: String(r.status),
        scheduleDay: str(r.schedule_day),
        startTime: str(r.start_time),
        endTime: str(r.end_time),
        roomId: str(r.room_id),
        doctorId: str(r.doctor_id),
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
    async logAudit(entry) {
      const auditId = crypto.randomUUID();
      const { error } = await db.from("audit_logs").insert({
        id: auditId,
        action: entry.action,
        entity_type: "lecture",
        entity_id: entry.lectureId,
        result: "success",
      });
      if (error) throw new Error(error.message);
      const { error: changeError } = await db.from("audit_changes").insert({
        id: crypto.randomUUID(),
        audit_log_id: auditId,
        field_name: "lecture",
        old_value: null,
        new_value: entry.detail,
      });
      if (changeError) throw new Error(changeError.message);
    },
  };
}

export const lectureService = () => createLectureService(createSupabaseLectureRepository());

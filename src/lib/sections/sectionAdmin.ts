/**
 * إدارة الشعب الدراسية — إضافة/عرض/تعديل/حذف الشعب مع
 * منع تعارض القاعة والموعد، وحذف الشعبة الفارغة فقط.
 */
import crypto from "crypto";
import {
  conflict,
  forbidden,
  notFound,
  validationError,
  type ValidationDetail,
} from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export interface SectionAdmin {
  id: string;
  courseId: string;
  termId: string;
  sectionCode: string;
  capacity: number | null;
  roomId: string | null;
  scheduleDay: string | null;
  startTime: string | null;
  endTime: string | null;
  status: string;
}

export interface SectionAdminRepository {
  listSections(): Promise<SectionAdmin[]>;
  getSection(id: string): Promise<SectionAdmin | null>;
  insertSection(section: SectionAdmin): Promise<void>;
  updateSection(id: string, patch: Partial<SectionAdmin>): Promise<void>;
  deleteSection(id: string): Promise<void>;
  countEnrollments(sectionId: string): Promise<number>;
}

function detail(field: string, message: string): ValidationDetail {
  return { field, code: "invalid", message };
}

export function createSectionAdminService(repo: SectionAdminRepository) {
  async function createSection(
    input: {
      courseId: string;
      termId: string;
      sectionCode: string;
      capacity?: number;
      roomId?: string;
      scheduleDay?: string;
      startTime?: string;
      endTime?: string;
    },
    actorRole: string,
  ): Promise<SectionAdmin> {
    if (actorRole !== "admin" && actorRole !== "supervisor" && actorRole !== "head") {
      throw forbidden("إدارة الشعب تتطلب صلاحية مسؤول أكاديمي");
    }
    const details: ValidationDetail[] = [];
    if (!input.courseId?.trim()) details.push(detail("courseId", "المقرر مطلوب"));
    if (!input.termId?.trim()) details.push(detail("termId", "الفصل الدراسي مطلوب"));
    if (!input.sectionCode?.trim()) details.push(detail("sectionCode", "رمز الشعبة مطلوب"));
    if (input.capacity !== undefined && input.capacity <= 0) {
      details.push(detail("capacity", "سعة الشعبة يجب أن تكون موجبة"));
    }
    if (input.startTime && input.endTime && input.startTime >= input.endTime) {
      details.push(detail("endTime", "وقت نهاية الشعبة يجب أن يكون بعد بدايتها"));
    }
    if (details.length) throw validationError(details, "بيانات الشعبة غير صالحة");
    const sections = await repo.listSections();
    if (
      sections.some(
        (s) =>
          s.courseId === input.courseId &&
          s.termId === input.termId &&
          s.sectionCode === input.sectionCode.trim(),
      )
    ) {
      throw conflict("توجد شعبة بنفس الرمز لهذا المقرر في هذا الفصل");
    }
    if (
      input.roomId &&
      input.scheduleDay &&
      input.startTime &&
      input.endTime &&
      sections.some(
        (s) =>
          s.roomId === input.roomId &&
          s.scheduleDay === input.scheduleDay &&
          s.startTime &&
          s.endTime &&
          input.startTime! < s.endTime &&
          s.startTime < input.endTime!,
      )
    ) {
      throw conflict("تعارض في القاعة والموعد مع شعبة أخرى");
    }
    const section: SectionAdmin = {
      id: crypto.randomUUID(),
      courseId: input.courseId,
      termId: input.termId,
      sectionCode: input.sectionCode.trim(),
      capacity: input.capacity ?? null,
      roomId: input.roomId ?? null,
      scheduleDay: input.scheduleDay ?? null,
      startTime: input.startTime ?? null,
      endTime: input.endTime ?? null,
      status: "planned",
    };
    await repo.insertSection(section);
    return section;
  }

  async function updateSection(
    id: string,
    patch: Partial<SectionAdmin>,
    actorRole: string,
  ): Promise<SectionAdmin> {
    if (actorRole !== "admin" && actorRole !== "supervisor" && actorRole !== "head") {
      throw forbidden("إدارة الشعب تتطلب صلاحية مسؤول أكاديمي");
    }
    const section = await repo.getSection(id);
    if (!section) throw notFound("الشعبة غير موجودة");
    if (patch.capacity !== undefined && patch.capacity !== null && patch.capacity <= 0) {
      throw validationError(
        [detail("capacity", "سعة الشعبة يجب أن تكون موجبة")],
        "بيانات الشعبة غير صالحة",
      );
    }
    const start = patch.startTime ?? section.startTime;
    const end = patch.endTime ?? section.endTime;
    if (start && end && start >= end) {
      throw validationError(
        [detail("endTime", "وقت نهاية الشعبة يجب أن يكون بعد بدايتها")],
        "بيانات الشعبة غير صالحة",
      );
    }
    const room = patch.roomId ?? section.roomId;
    const day = patch.scheduleDay ?? section.scheduleDay;
    if (room && day && start && end) {
      const sections = await repo.listSections();
      if (
        sections.some(
          (s) =>
            s.id !== id &&
            s.roomId === room &&
            s.scheduleDay === day &&
            s.startTime &&
            s.endTime &&
            start < s.endTime &&
            s.startTime < end,
        )
      ) {
        throw conflict("تعارض في القاعة والموعد مع شعبة أخرى");
      }
    }
    await repo.updateSection(id, patch);
    return { ...section, ...patch };
  }

  async function deleteSection(id: string, actorRole: string): Promise<void> {
    if (actorRole !== "admin" && actorRole !== "supervisor" && actorRole !== "head") {
      throw forbidden("إدارة الشعب تتطلب صلاحية مسؤول أكاديمي");
    }
    const section = await repo.getSection(id);
    if (!section) throw notFound("الشعبة غير موجودة");
    const enrolled = await repo.countEnrollments(id);
    if (enrolled > 0) {
      throw conflict("لا يمكن حذف شعبة فيها طلاب مسجلون");
    }
    await repo.deleteSection(id);
  }

  async function openRegistration(id: string, actorRole: string): Promise<SectionAdmin> {
    if (!["admin", "supervisor", "head"].includes(actorRole)) {
      throw forbidden("إدارة الشعب تتطلب صلاحية مسؤول أكاديمي");
    }
    const section = await repo.getSection(id);
    if (!section) throw notFound("الشعبة غير موجودة");
    await repo.updateSection(id, { status: "active" });
    return { ...section, status: "active" };
  }

  async function closeSection(id: string, actorRole: string): Promise<SectionAdmin> {
    if (!["admin", "supervisor", "head"].includes(actorRole)) {
      throw forbidden("إدارة الشعب تتطلب صلاحية مسؤول أكاديمي");
    }
    const section = await repo.getSection(id);
    if (!section) throw notFound("الشعبة غير موجودة");
    await repo.updateSection(id, { status: "closed" });
    return { ...section, status: "closed" };
  }

  async function mergeSections(
    sourceId: string,
    targetId: string,
    actorRole: string,
  ): Promise<{ source: SectionAdmin; target: SectionAdmin }> {
    if (!["admin", "supervisor", "head"].includes(actorRole)) {
      throw forbidden("إدارة الشعب تتطلب صلاحية مسؤول أكاديمي");
    }
    const source = await repo.getSection(sourceId);
    const target = await repo.getSection(targetId);
    if (!source || !target) throw notFound("الشعبة غير موجودة");
    await repo.updateSection(sourceId, { status: "closed" });
    return { source: { ...source, status: "closed" }, target };
  }

  async function vacantSeats(id: string): Promise<number | null> {
    const section = await repo.getSection(id);
    if (!section) throw notFound("الشعبة غير موجودة");
    if (section.capacity === null) return null;
    const enrolled = await repo.countEnrollments(id);
    return Math.max(0, section.capacity - enrolled);
  }

  async function listCourseSections(courseId: string): Promise<SectionAdmin[]> {
    const sections = await repo.listSections();
    return sections.filter((s) => s.courseId === courseId);
  }

  return {
    createSection,
    updateSection,
    deleteSection,
    listCourseSections,
    openRegistration,
    closeSection,
    mergeSections,
    vacantSeats,
  };
}

type Row = Record<string, unknown>;

function toSection(row: Row): SectionAdmin {
  return {
    id: String(row.id),
    courseId: String(row.course_id),
    termId: String(row.term_id),
    sectionCode: String(row.section_code),
    capacity: row.capacity === null || row.capacity === undefined ? null : Number(row.capacity),
    roomId: row.room_id === null || row.room_id === undefined ? null : String(row.room_id),
    scheduleDay:
      row.schedule_day === null || row.schedule_day === undefined ? null : String(row.schedule_day),
    startTime:
      row.start_time === null || row.start_time === undefined ? null : String(row.start_time),
    endTime: row.end_time === null || row.end_time === undefined ? null : String(row.end_time),
    status: String(row.status ?? "planned"),
  };
}

export function createSupabaseSectionAdminRepository(): SectionAdminRepository {
  const db = getAdminClient();
  if (!db) throw new Error("عميل قاعدة البيانات غير متاح");
  return {
    async listSections() {
      const { data, error } = await db.from("course_sections").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map(toSection);
    },
    async getSection(id) {
      const { data, error } = await db
        .from("course_sections")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? toSection(data as Row) : null;
    },
    async insertSection(section) {
      const { error } = await db.from("course_sections").insert({
        id: section.id,
        course_id: section.courseId,
        term_id: section.termId,
        section_code: section.sectionCode,
        status: section.status,
        capacity: section.capacity,
        room_id: section.roomId,
        schedule_day: section.scheduleDay,
        start_time: section.startTime,
        end_time: section.endTime,
      });
      if (error) throw new Error(error.message);
    },
    async updateSection(id, patch) {
      const row: Row = {};
      if (patch.sectionCode !== undefined) row.section_code = patch.sectionCode;
      if (patch.capacity !== undefined) row.capacity = patch.capacity;
      if (patch.roomId !== undefined) row.room_id = patch.roomId;
      if (patch.scheduleDay !== undefined) row.schedule_day = patch.scheduleDay;
      if (patch.startTime !== undefined) row.start_time = patch.startTime;
      if (patch.endTime !== undefined) row.end_time = patch.endTime;
      if (patch.status !== undefined) row.status = patch.status;
      const { error } = await db.from("course_sections").update(row).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async deleteSection(id) {
      const { error } = await db.from("course_sections").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
    async countEnrollments(sectionId) {
      const { count, error } = await db
        .from("student_enrollments")
        .select("id", { count: "exact", head: true })
        .eq("section_id", sectionId)
        .eq("status", "enrolled");
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  };
}

export const sectionAdminService = () =>
  createSectionAdminService(createSupabaseSectionAdminRepository());

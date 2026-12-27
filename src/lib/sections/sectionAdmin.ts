/**
 * إدارة الشعب الدراسية — إضافة/عرض/تعديل/حذف الشعب مع
 * الترقيم التلقائي ونوع الشعبة وربط الدكتور المكلف،
 * منع تعارض القاعة والموعد، حذف الشعبة الفارغة فقط،
 * عرض المسجلين، ونقل طالب بين الشعب مع تسجيل الحركة.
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

export const SECTION_TYPES = ["theoretical", "practical", "lab"] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

export interface SectionAdmin {
  id: string;
  courseId: string;
  termId: string;
  sectionCode: string;
  sectionType: string;
  doctorId: string | null;
  capacity: number | null;
  roomId: string | null;
  scheduleDay: string | null;
  startTime: string | null;
  endTime: string | null;
  status: string;
}

export interface SectionEnrollment {
  id: string;
  studentId: string;
  sectionId: string;
  status: string;
}

export interface SectionAdminRepository {
  listSections(): Promise<SectionAdmin[]>;
  getSection(id: string): Promise<SectionAdmin | null>;
  insertSection(section: SectionAdmin): Promise<void>;
  updateSection(id: string, patch: Partial<SectionAdmin>): Promise<void>;
  deleteSection(id: string): Promise<void>;
  countEnrollments(sectionId: string): Promise<number>;
  listSectionEnrollments(sectionId: string): Promise<SectionEnrollment[]>;
  listStudentEnrollments(studentId: string): Promise<SectionEnrollment[]>;
  updateEnrollmentSection(enrollmentId: string, sectionId: string): Promise<void>;
  logMovement(entry: {
    studentId: string;
    fromSectionId: string;
    toSectionId: string;
  }): Promise<void>;
}

function detail(field: string, message: string): ValidationDetail {
  return { field, code: "invalid", message };
}

function requireAcademicAdmin(actorRole: string): void {
  if (actorRole !== "admin" && actorRole !== "supervisor" && actorRole !== "head") {
    throw forbidden("إدارة الشعب تتطلب صلاحية مسؤول أكاديمي");
  }
}

/** الترقيم التلقائي: الرقم التالي بعد أعلى رمز رقمي لشعب المقرر في الفصل. */
export function nextSectionCode(existingCodes: string[]): string {
  const numeric = existingCodes
    .map((c) => Number.parseInt(c, 10))
    .filter((n) => Number.isInteger(n) && n > 0);
  let next = numeric.length ? Math.max(...numeric) + 1 : existingCodes.length + 1;
  while (existingCodes.includes(String(next))) next += 1;
  return String(next);
}

export function createSectionAdminService(repo: SectionAdminRepository) {
  async function createSection(
    input: {
      courseId: string;
      termId: string;
      sectionCode?: string;
      sectionType?: string;
      doctorId?: string;
      capacity?: number;
      roomId?: string;
      scheduleDay?: string;
      startTime?: string;
      endTime?: string;
    },
    actorRole: string,
  ): Promise<SectionAdmin> {
    requireAcademicAdmin(actorRole);
    const details: ValidationDetail[] = [];
    if (!input.courseId?.trim()) details.push(detail("courseId", "المقرر مطلوب"));
    if (!input.termId?.trim()) details.push(detail("termId", "الفصل الدراسي مطلوب"));
    if (
      input.sectionType !== undefined &&
      !(SECTION_TYPES as readonly string[]).includes(input.sectionType)
    ) {
      details.push(detail("sectionType", "نوع الشعبة يجب أن يكون نظريًا أو عمليًا أو مختبرًا"));
    }
    if (input.capacity !== undefined && input.capacity <= 0) {
      details.push(detail("capacity", "سعة الشعبة يجب أن تكون موجبة"));
    }
    if (input.startTime && input.endTime && input.startTime >= input.endTime) {
      details.push(detail("endTime", "وقت نهاية الشعبة يجب أن يكون بعد بدايتها"));
    }
    if (details.length) throw validationError(details, "بيانات الشعبة غير صالحة");
    const sections = await repo.listSections();
    const siblings = sections.filter(
      (s) => s.courseId === input.courseId && s.termId === input.termId,
    );
    const sectionCode = input.sectionCode?.trim()
      ? input.sectionCode.trim()
      : nextSectionCode(siblings.map((s) => s.sectionCode));
    if (siblings.some((s) => s.sectionCode === sectionCode)) {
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
      sectionCode,
      sectionType: input.sectionType ?? "theoretical",
      doctorId: input.doctorId ?? null,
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
    requireAcademicAdmin(actorRole);
    const section = await repo.getSection(id);
    if (!section) throw notFound("الشعبة غير موجودة");
    if (
      patch.sectionType !== undefined &&
      !(SECTION_TYPES as readonly string[]).includes(patch.sectionType)
    ) {
      throw validationError(
        [detail("sectionType", "نوع الشعبة يجب أن يكون نظريًا أو عمليًا أو مختبرًا")],
        "بيانات الشعبة غير صالحة",
      );
    }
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

  async function assignDoctor(
    id: string,
    doctorId: string,
    actorRole: string,
  ): Promise<SectionAdmin> {
    requireAcademicAdmin(actorRole);
    const section = await repo.getSection(id);
    if (!section) throw notFound("الشعبة غير موجودة");
    await repo.updateSection(id, { doctorId });
    return { ...section, doctorId };
  }

  async function deleteSection(id: string, actorRole: string): Promise<void> {
    requireAcademicAdmin(actorRole);
    const section = await repo.getSection(id);
    if (!section) throw notFound("الشعبة غير موجودة");
    const enrolled = await repo.countEnrollments(id);
    if (enrolled > 0) {
      throw conflict("لا يمكن حذف شعبة فيها طلاب مسجلون");
    }
    await repo.deleteSection(id);
  }

  async function openRegistration(id: string, actorRole: string): Promise<SectionAdmin> {
    requireAcademicAdmin(actorRole);
    const section = await repo.getSection(id);
    if (!section) throw notFound("الشعبة غير موجودة");
    await repo.updateSection(id, { status: "active" });
    return { ...section, status: "active" };
  }

  async function closeSection(id: string, actorRole: string): Promise<SectionAdmin> {
    requireAcademicAdmin(actorRole);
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
    requireAcademicAdmin(actorRole);
    const source = await repo.getSection(sourceId);
    const target = await repo.getSection(targetId);
    if (!source || !target) throw notFound("الشعبة غير موجودة");
    if (target.capacity !== null) {
      const targetEnrolled = await repo.countEnrollments(targetId);
      const sourceEnrolled = await repo.countEnrollments(sourceId);
      if (targetEnrolled + sourceEnrolled > target.capacity) {
        throw conflict("سعة الشعبة الهدف لا تستوعب مسجلي الشعبتين معًا");
      }
    }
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

  /** عرض المسجلين النشطين في الشعبة. */
  async function listEnrolledStudents(sectionId: string): Promise<SectionEnrollment[]> {
    const section = await repo.getSection(sectionId);
    if (!section) throw notFound("الشعبة غير موجودة");
    const enrollments = await repo.listSectionEnrollments(sectionId);
    return enrollments.filter((e) => e.status === "enrolled");
  }

  /**
   * نقل طالب بين شعبتين: فحص سعة الشعبة الهدف، وفحص التعارض الزمني
   * مع بقية شعب الطالب المسجلة، وتسجيل الحركة في سجل التدقيق.
   */
  async function transferStudent(
    input: { studentId: string; fromSectionId: string; toSectionId: string },
    actorRole: string,
  ): Promise<SectionEnrollment> {
    requireAcademicAdmin(actorRole);
    const target = await repo.getSection(input.toSectionId);
    if (!target) throw notFound("الشعبة الهدف غير موجودة");
    const studentEnrollments = await repo.listStudentEnrollments(input.studentId);
    const enrollment = studentEnrollments.find(
      (e) => e.sectionId === input.fromSectionId && e.status === "enrolled",
    );
    if (!enrollment) throw notFound("تسجيل الطالب في الشعبة المصدر غير موجود");
    if (
      studentEnrollments.some((e) => e.sectionId === input.toSectionId && e.status === "enrolled")
    ) {
      throw conflict("الطالب مسجل أصلًا في الشعبة الهدف");
    }
    if (target.capacity !== null) {
      const enrolled = await repo.countEnrollments(input.toSectionId);
      if (enrolled >= target.capacity) {
        throw conflict("الشعبة الهدف ممتلئة ولا مقاعد شاغرة فيها");
      }
    }
    if (target.scheduleDay && target.startTime && target.endTime) {
      const sections = await repo.listSections();
      const clash = studentEnrollments
        .filter((e) => e.status === "enrolled" && e.sectionId !== input.fromSectionId)
        .map((e) => sections.find((s) => s.id === e.sectionId))
        .find(
          (s) =>
            s &&
            s.scheduleDay === target.scheduleDay &&
            s.startTime &&
            s.endTime &&
            target.startTime! < s.endTime &&
            s.startTime < target.endTime!,
        );
      if (clash) {
        throw conflict(`تعارض زمني مع شعبة الطالب «${clash.sectionCode}» في نفس اليوم والموعد`);
      }
    }
    await repo.updateEnrollmentSection(enrollment.id, input.toSectionId);
    await repo.logMovement({
      studentId: input.studentId,
      fromSectionId: input.fromSectionId,
      toSectionId: input.toSectionId,
    });
    return { ...enrollment, sectionId: input.toSectionId };
  }

  /** بحث/تصفية الشعب حسب المقرر والفصل والنوع والحالة والدكتور ورمز الشعبة. */
  async function searchSections(filter: {
    courseId?: string;
    termId?: string;
    sectionType?: string;
    status?: string;
    doctorId?: string;
    query?: string;
  }): Promise<SectionAdmin[]> {
    const sections = await repo.listSections();
    return sections.filter(
      (s) =>
        (!filter.courseId || s.courseId === filter.courseId) &&
        (!filter.termId || s.termId === filter.termId) &&
        (!filter.sectionType || s.sectionType === filter.sectionType) &&
        (!filter.status || s.status === filter.status) &&
        (!filter.doctorId || s.doctorId === filter.doctorId) &&
        (!filter.query || s.sectionCode.includes(filter.query.trim())),
    );
  }

  /** تفاصيل الشعبة المجمّعة: بياناتها وعدد المسجلين والمقاعد الشاغرة. */
  async function getSectionDetails(id: string): Promise<{
    section: SectionAdmin;
    enrolledCount: number;
    vacantSeats: number | null;
    enrolled: SectionEnrollment[];
  }> {
    const section = await repo.getSection(id);
    if (!section) throw notFound("الشعبة غير موجودة");
    const enrolled = await listEnrolledStudents(id);
    return {
      section,
      enrolledCount: enrolled.length,
      vacantSeats:
        section.capacity === null ? null : Math.max(0, section.capacity - enrolled.length),
      enrolled,
    };
  }

  return {
    createSection,
    updateSection,
    assignDoctor,
    deleteSection,
    listCourseSections,
    searchSections,
    getSectionDetails,
    openRegistration,
    closeSection,
    mergeSections,
    vacantSeats,
    listEnrolledStudents,
    transferStudent,
  };
}

type Row = Record<string, unknown>;

function toSection(row: Row): SectionAdmin {
  return {
    id: String(row.id),
    courseId: String(row.course_id),
    termId: String(row.term_id),
    sectionCode: String(row.section_code),
    sectionType:
      row.section_type === null || row.section_type === undefined
        ? "theoretical"
        : String(row.section_type),
    doctorId: row.doctor_id === null || row.doctor_id === undefined ? null : String(row.doctor_id),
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

function toEnrollment(row: Row): SectionEnrollment {
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    sectionId: String(row.section_id),
    status: String(row.status),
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
        section_type: section.sectionType,
        doctor_id: section.doctorId,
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
      if (patch.sectionType !== undefined) row.section_type = patch.sectionType;
      if (patch.doctorId !== undefined) row.doctor_id = patch.doctorId;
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
    async listSectionEnrollments(sectionId) {
      const { data, error } = await db
        .from("student_enrollments")
        .select("*")
        .eq("section_id", sectionId);
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map(toEnrollment);
    },
    async listStudentEnrollments(studentId) {
      const { data, error } = await db
        .from("student_enrollments")
        .select("*")
        .eq("student_id", studentId);
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map(toEnrollment);
    },
    async updateEnrollmentSection(enrollmentId, sectionId) {
      const { error } = await db
        .from("student_enrollments")
        .update({ section_id: sectionId })
        .eq("id", enrollmentId);
      if (error) throw new Error(error.message);
    },
    async logMovement(entry) {
      const auditId = crypto.randomUUID();
      const { error } = await db.from("audit_logs").insert({
        id: auditId,
        action: "section_transfer",
        entity_type: "student_enrollment",
        entity_id: entry.studentId,
        result: "success",
      });
      if (error) throw new Error(error.message);
      const { error: changeError } = await db.from("audit_changes").insert({
        id: crypto.randomUUID(),
        audit_log_id: auditId,
        field_name: "section_id",
        old_value: entry.fromSectionId,
        new_value: entry.toSectionId,
      });
      if (changeError) throw new Error(changeError.message);
    },
  };
}

export const sectionAdminService = () =>
  createSectionAdminService(createSupabaseSectionAdminRepository());

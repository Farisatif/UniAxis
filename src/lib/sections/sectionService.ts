/**
 * خدمات الشعب والتسجيل — إدارة الشعب الدراسية وتسجيل الطلاب
 * وتخصيص المدرسين في UniAxis.
 */
import crypto from "crypto";
import {
  conflict,
  internalError,
  notFound,
  validationError,
  type ValidationDetail,
} from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export type SectionStatus = "planned" | "active" | "closed" | "cancelled";
export type EnrollmentStatus = "enrolled" | "withdrawn" | "completed" | "cancelled";

export interface CourseSection {
  id: string;
  courseId: string;
  termId: string;
  sectionCode: string;
  status: SectionStatus;
  capacity: number | null;
}

export interface Enrollment {
  id: string;
  studentId: string;
  sectionId: string;
  status: EnrollmentStatus;
  enrolledAt: string;
}

export interface EnrollmentContext {
  studentDepartmentId?: string;
  courseDepartmentId?: string;
  studentLevel?: number;
  courseLevel?: number;
  studentAcademicStatus?: string;
  prerequisitesMet?: boolean;
  courseStatus?: string;
  termStatus?: string;
  conflictingCourseName?: string;
  registrationLocked?: boolean;
  approvalRef?: string;
  reason?: string;
  actorId?: string;
}

export interface SectionRepository {
  listSections(): Promise<CourseSection[]>;
  getSection(id: string): Promise<CourseSection | null>;
  insertSection(section: CourseSection): Promise<void>;
  updateSection(id: string, patch: Partial<CourseSection>): Promise<void>;
  listEnrollments(sectionId: string): Promise<Enrollment[]>;
  insertEnrollment(enrollment: Enrollment): Promise<void>;
  updateEnrollment(id: string, status: EnrollmentStatus): Promise<void>;
  listAssignments(sectionId: string): Promise<Array<{ instructorId: string; status: string }>>;
  insertAssignment(sectionId: string, instructorId: string): Promise<void>;
  listInstructorSections(instructorId: string): Promise<string[]>;
  insertAudit?(entry: {
    actorId: string;
    action: string;
    entityId: string;
    reason: string;
  }): Promise<void>;
}

function detail(field: string, message: string): ValidationDetail {
  return { field, code: "invalid", message };
}

export function createSectionService(repo: SectionRepository) {
  async function createSection(input: {
    courseId: string;
    termId: string;
    sectionCode: string;
    capacity?: number;
    courseStatus?: string;
    termStatus?: string;
  }): Promise<CourseSection> {
    if (input.courseStatus && input.courseStatus !== "active") {
      throw conflict("لا يمكن فتح شعبة لمقرر موقوف أو غير نشط");
    }
    if (input.termStatus && ["closed", "archived"].includes(input.termStatus)) {
      throw conflict("لا يمكن فتح شعبة في فصل مغلق أو مؤرشف");
    }
    const details: ValidationDetail[] = [];
    if (!input.courseId?.trim()) details.push(detail("courseId", "المقرر مطلوب"));
    if (!input.termId?.trim()) details.push(detail("termId", "الفصل الدراسي مطلوب"));
    if (!input.sectionCode?.trim()) details.push(detail("sectionCode", "رمز الشعبة مطلوب"));
    if (input.capacity !== undefined && input.capacity <= 0) {
      details.push(detail("capacity", "سعة الشعبة يجب أن تكون موجبة"));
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
    const section: CourseSection = {
      id: crypto.randomUUID(),
      courseId: input.courseId,
      termId: input.termId,
      sectionCode: input.sectionCode.trim(),
      status: "planned",
      capacity: input.capacity ?? null,
    };
    await repo.insertSection(section);
    return section;
  }

  async function updateSection(
    id: string,
    patch: { sectionCode?: string; capacity?: number; status?: SectionStatus },
  ): Promise<CourseSection> {
    const section = await repo.getSection(id);
    if (!section) throw notFound("الشعبة غير موجودة");
    if (section.status === "cancelled") throw conflict("الشعبة الملغاة لا تقبل التعديل");
    if (patch.capacity !== undefined) {
      const enrolled = (await repo.listEnrollments(id)).filter(
        (e) => e.status === "enrolled",
      ).length;
      if (patch.capacity < enrolled) {
        throw conflict("لا يمكن خفض السعة دون عدد المسجلين الحاليين");
      }
    }
    await repo.updateSection(id, patch);
    return { ...section, ...patch };
  }

  async function enrollStudent(
    sectionId: string,
    studentId: string,
    context: EnrollmentContext = {},
  ): Promise<Enrollment> {
    if (context.studentAcademicStatus && context.studentAcademicStatus !== "active") {
      throw conflict("الطالب غير منتظم أكاديميًا ولا يحق له التسجيل");
    }
    if (
      context.studentDepartmentId &&
      context.courseDepartmentId &&
      context.studentDepartmentId !== context.courseDepartmentId
    ) {
      throw conflict("الطالب من قسم آخر ولا يحق له التسجيل في هذا المقرر");
    }
    if (
      context.studentLevel !== undefined &&
      context.courseLevel !== undefined &&
      context.studentLevel < context.courseLevel
    ) {
      throw conflict("مستوى الطالب أقل من مستوى المقرر");
    }
    if (context.prerequisitesMet === false) {
      throw conflict("الطالب لم يستوفِ المتطلبات السابقة للمقرر");
    }
    if (context.conflictingCourseName) {
      throw conflict(`تعارض زمني مع مقرر ${context.conflictingCourseName}`);
    }
    const section = await repo.getSection(sectionId);
    if (!section) throw notFound("الشعبة غير موجودة");
    if (section.status === "cancelled" || section.status === "closed") {
      throw conflict("لا يمكن التسجيل في شعبة مغلقة أو ملغاة");
    }
    const enrollments = await repo.listEnrollments(sectionId);
    if (enrollments.some((e) => e.studentId === studentId && e.status === "enrolled")) {
      throw conflict("الطالب مسجل أصلًا في هذه الشعبة");
    }
    const sections = await repo.listSections();
    for (const other of sections) {
      if (
        other.id !== sectionId &&
        other.courseId === section.courseId &&
        other.termId === section.termId
      ) {
        const otherEnrollments = await repo.listEnrollments(other.id);
        if (otherEnrollments.some((e) => e.studentId === studentId && e.status === "enrolled")) {
          throw conflict("الطالب مسجل أصلًا في شعبة أخرى لنفس المقرر في هذا الفصل");
        }
      }
    }
    const active = enrollments.filter((e) => e.status === "enrolled").length;
    if (section.capacity !== null && active >= section.capacity) {
      throw conflict("الشعبة ممتلئة، اكتملت سعتها");
    }
    const enrollment: Enrollment = {
      id: crypto.randomUUID(),
      studentId,
      sectionId,
      status: "enrolled",
      enrolledAt: new Date().toISOString(),
    };
    await repo.insertEnrollment(enrollment);
    await repo.insertAudit?.({
      actorId: context.actorId ?? "system",
      action: "enroll",
      entityId: enrollment.id,
      reason: context.reason ?? "تسجيل طالب في شعبة",
    });
    return enrollment;
  }

  async function withdrawStudent(
    sectionId: string,
    studentId: string,
    context: EnrollmentContext = {},
  ): Promise<void> {
    if (context.registrationLocked && !context.approvalRef) {
      throw conflict("لا يمكن الإلغاء بعد قفل التسجيل إلا باعتماد موثق");
    }
    const enrollments = await repo.listEnrollments(sectionId);
    const enrollment = enrollments.find(
      (e) => e.studentId === studentId && e.status === "enrolled",
    );
    if (!enrollment) throw notFound("لا يوجد تسجيل نشط لهذا الطالب في الشعبة");
    await repo.updateEnrollment(enrollment.id, "withdrawn");
    await repo.insertAudit?.({
      actorId: context.actorId ?? "system",
      action: "withdraw",
      entityId: enrollment.id,
      reason: context.reason ?? "سحب طالب من شعبة",
    });
  }

  async function assignInstructor(sectionId: string, instructorId: string): Promise<void> {
    const section = await repo.getSection(sectionId);
    if (!section) throw notFound("الشعبة غير موجودة");
    const assignments = await repo.listAssignments(sectionId);
    if (assignments.some((a) => a.instructorId === instructorId && a.status === "active")) {
      throw conflict("المدرس مخصص أصلًا لهذه الشعبة");
    }
    await repo.insertAssignment(sectionId, instructorId);
  }

  async function listSectionStudents(sectionId: string): Promise<Enrollment[]> {
    const enrollments = await repo.listEnrollments(sectionId);
    return enrollments
      .filter((e) => e.status === "enrolled")
      .sort((a, b) => a.studentId.localeCompare(b.studentId));
  }

  async function listInstructorSections(instructorId: string): Promise<CourseSection[]> {
    const ids = await repo.listInstructorSections(instructorId);
    const sections = await repo.listSections();
    return sections.filter((s) => ids.includes(s.id));
  }

  async function remainingSeats(sectionId: string): Promise<number | null> {
    const section = await repo.getSection(sectionId);
    if (!section) throw notFound("الشعبة غير موجودة");
    if (section.capacity === null) return null;
    const enrolled = (await repo.listEnrollments(sectionId)).filter(
      (e) => e.status === "enrolled",
    ).length;
    return Math.max(0, section.capacity - enrolled);
  }

  async function listStudentCoursesInTerm(
    studentId: string,
    termId: string,
  ): Promise<CourseSection[]> {
    const sections = await repo.listSections();
    const result: CourseSection[] = [];
    for (const section of sections.filter((s) => s.termId === termId)) {
      const enrollments = await repo.listEnrollments(section.id);
      if (enrollments.some((e) => e.studentId === studentId && e.status === "enrolled")) {
        result.push(section);
      }
    }
    return result;
  }

  async function searchSections(filter: {
    courseId?: string;
    termId?: string;
    status?: SectionStatus;
  }): Promise<CourseSection[]> {
    const sections = await repo.listSections();
    return sections.filter(
      (s) =>
        (!filter.courseId || s.courseId === filter.courseId) &&
        (!filter.termId || s.termId === filter.termId) &&
        (!filter.status || s.status === filter.status),
    );
  }

  return {
    createSection,
    updateSection,
    enrollStudent,
    withdrawStudent,
    assignInstructor,
    listSectionStudents,
    listInstructorSections,
    remainingSeats,
    listStudentCoursesInTerm,
    searchSections,
  };
}

type Row = Record<string, unknown>;

function toSection(row: Row): CourseSection {
  return {
    id: String(row.id),
    courseId: String(row.course_id),
    termId: String(row.term_id),
    sectionCode: String(row.section_code),
    status: (row.status as SectionStatus) ?? "planned",
    capacity: row.capacity === null || row.capacity === undefined ? null : Number(row.capacity),
  };
}

export function createSupabaseSectionRepository(): SectionRepository {
  const db = getAdminClient();
  if (!db) throw internalError("عميل قاعدة البيانات غير متاح");
  return {
    async listSections() {
      const { data, error } = await db.from("course_sections").select("*");
      if (error) throw internalError(error.message);
      return ((data as Row[]) ?? []).map(toSection);
    },
    async getSection(id) {
      const { data, error } = await db
        .from("course_sections")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw internalError(error.message);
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
      });
      if (error) throw internalError(error.message);
    },
    async updateSection(id, patch) {
      const row: Row = {};
      if (patch.sectionCode !== undefined) row.section_code = patch.sectionCode;
      if (patch.capacity !== undefined) row.capacity = patch.capacity;
      if (patch.status !== undefined) row.status = patch.status;
      const { error } = await db.from("course_sections").update(row).eq("id", id);
      if (error) throw internalError(error.message);
    },
    async listEnrollments(sectionId) {
      const { data, error } = await db
        .from("student_enrollments")
        .select("*")
        .eq("section_id", sectionId);
      if (error) throw internalError(error.message);
      return ((data as Row[]) ?? []).map((row) => ({
        id: String(row.id),
        studentId: String(row.student_id),
        sectionId: String(row.section_id),
        status: row.status as EnrollmentStatus,
        enrolledAt: String(row.enrolled_at ?? ""),
      }));
    },
    async insertEnrollment(enrollment) {
      const { error } = await db.from("student_enrollments").insert({
        id: enrollment.id,
        student_id: enrollment.studentId,
        section_id: enrollment.sectionId,
        status: enrollment.status,
        enrolled_at: enrollment.enrolledAt,
      });
      if (error) throw internalError(error.message);
    },
    async updateEnrollment(id, status) {
      const { error } = await db.from("student_enrollments").update({ status }).eq("id", id);
      if (error) throw internalError(error.message);
    },
    async listAssignments(sectionId) {
      const { data, error } = await db
        .from("instructor_assignments")
        .select("instructor_id,status")
        .eq("section_id", sectionId);
      if (error) throw internalError(error.message);
      return ((data as Row[]) ?? []).map((row) => ({
        instructorId: String(row.instructor_id),
        status: String(row.status ?? "active"),
      }));
    },
    async insertAssignment(sectionId, instructorId) {
      const { error } = await db.from("instructor_assignments").insert({
        id: crypto.randomUUID(),
        section_id: sectionId,
        instructor_id: instructorId,
        status: "active",
      });
      if (error) throw internalError(error.message);
    },
    async listInstructorSections(instructorId) {
      const { data, error } = await db
        .from("instructor_assignments")
        .select("section_id")
        .eq("instructor_id", instructorId)
        .eq("status", "active");
      if (error) throw internalError(error.message);
      return ((data as Row[]) ?? []).map((row) => String(row.section_id));
    },
  };
}

export const sectionService = () => createSectionService(createSupabaseSectionRepository());

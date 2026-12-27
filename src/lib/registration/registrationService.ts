/**
 * إدارة التسجيل الأكاديمي — فترات التسجيل والحذف والإضافة،
 * عرض المقررات المتاحة، تنفيذ التسجيل بكل قواعد الرفض
 * (المتطلب السابق، تعارض المواعيد، الحد الأقصى للساعات،
 * سعة الشعبة مع قائمة الانتظار)، وصلاحيات الأدوار،
 * مع تسجيل كل عملية في سجل قابل للمراجعة.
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

export const DEFAULT_MAX_CREDIT_HOURS = 18;
export const ACADEMIC_AFFAIRS_ROLES = ["admin", "supervisor", "head"] as const;

export interface RegistrationPeriod {
  id: string;
  termId: string;
  startsAt: string;
  endsAt: string;
  addDropStartsAt: string | null;
  addDropEndsAt: string | null;
  isOpen: boolean;
}

export interface RegistrationCourse {
  id: string;
  departmentId: string | null;
  courseCode: string;
  title: string;
  creditHours: number;
  academicLevel: number;
  status: string;
}

export interface RegistrationSection {
  id: string;
  courseId: string;
  termId: string;
  sectionCode: string;
  status: string;
  capacity: number | null;
  scheduleDay: string | null;
  startTime: string | null;
  endTime: string | null;
}

export interface RegistrationEnrollment {
  id: string;
  studentId: string;
  sectionId: string;
  status: string;
}

export interface WaitlistEntry {
  id: string;
  studentId: string;
  sectionId: string;
  status: string;
  createdAt: string;
}

export interface RegistrationRepository {
  listPeriods(): Promise<RegistrationPeriod[]>;
  insertPeriod(period: RegistrationPeriod): Promise<void>;
  updatePeriod(id: string, patch: Partial<RegistrationPeriod>): Promise<void>;
  listCourses(): Promise<RegistrationCourse[]>;
  listSections(): Promise<RegistrationSection[]>;
  listStudentEnrollments(studentId: string): Promise<RegistrationEnrollment[]>;
  countSectionEnrollments(sectionId: string): Promise<number>;
  insertEnrollment(enrollment: RegistrationEnrollment): Promise<void>;
  updateEnrollmentStatus(id: string, status: string): Promise<void>;
  listPrerequisites(courseId: string): Promise<string[]>;
  listWaitlist(sectionId: string): Promise<WaitlistEntry[]>;
  insertWaitlist(entry: WaitlistEntry): Promise<void>;
  updateWaitlistStatus(id: string, status: string): Promise<void>;
  logAudit(entry: {
    action: string;
    studentId: string;
    sectionId: string;
    detail: string;
  }): Promise<void>;
}

export interface Actor {
  role: string;
  studentId?: string;
}

function detail(field: string, message: string): ValidationDetail {
  return { field, code: "invalid", message };
}

function isAcademicAffairs(role: string): boolean {
  return (ACADEMIC_AFFAIRS_ROLES as readonly string[]).includes(role);
}

function requireAcademicAffairs(actor: Actor): void {
  if (!isAcademicAffairs(actor.role)) {
    throw forbidden("إدارة فترات التسجيل للشؤون الأكاديمية فقط");
  }
}

/** الطالب يتصرف على تسجيله فقط؛ الشؤون الأكاديمية على أي طالب؛ غيرهم ممنوع. */
function requireCanActOnStudent(actor: Actor, studentId: string): void {
  if (isAcademicAffairs(actor.role)) return;
  if (actor.role === "student" && actor.studentId === studentId) return;
  throw forbidden("لا يمكنك الاطلاع على تسجيل طالب آخر أو تعديله");
}

function within(now: Date, start: string | null, end: string | null): boolean {
  if (!start || !end) return false;
  const t = now.getTime();
  return t >= new Date(start).getTime() && t <= new Date(end).getTime();
}

export function createRegistrationService(
  repo: RegistrationRepository,
  options: { maxCreditHours?: number } = {},
) {
  const maxCreditHours = options.maxCreditHours ?? DEFAULT_MAX_CREDIT_HOURS;

  async function periodForTerm(termId: string): Promise<RegistrationPeriod | null> {
    const periods = await repo.listPeriods();
    return periods.find((p) => p.termId === termId) ?? null;
  }

  async function createPeriod(
    input: {
      termId: string;
      startsAt: string;
      endsAt: string;
      addDropStartsAt?: string;
      addDropEndsAt?: string;
    },
    actor: Actor,
  ): Promise<RegistrationPeriod> {
    requireAcademicAffairs(actor);
    const details: ValidationDetail[] = [];
    if (!input.termId?.trim()) details.push(detail("termId", "الفصل الدراسي مطلوب"));
    if (!(new Date(input.endsAt) > new Date(input.startsAt))) {
      details.push(detail("endsAt", "نهاية فترة التسجيل يجب أن تكون بعد بدايتها"));
    }
    if (
      input.addDropStartsAt &&
      input.addDropEndsAt &&
      !(new Date(input.addDropEndsAt) > new Date(input.addDropStartsAt))
    ) {
      details.push(detail("addDropEndsAt", "نهاية فترة الحذف والإضافة يجب أن تكون بعد بدايتها"));
    }
    if (details.length) throw validationError(details, "بيانات فترة التسجيل غير صالحة");
    const period: RegistrationPeriod = {
      id: crypto.randomUUID(),
      termId: input.termId,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      addDropStartsAt: input.addDropStartsAt ?? null,
      addDropEndsAt: input.addDropEndsAt ?? null,
      isOpen: false,
    };
    await repo.insertPeriod(period);
    return period;
  }

  async function setPeriodOpen(id: string, isOpen: boolean, actor: Actor) {
    requireAcademicAffairs(actor);
    const periods = await repo.listPeriods();
    const period = periods.find((p) => p.id === id);
    if (!period) throw notFound("فترة التسجيل غير موجودة");
    await repo.updatePeriod(id, { isOpen });
    return { ...period, isOpen };
  }

  /** مقررات خطة الطالب للفصل مع الشعب والمقاعد وتمييز المجتاز والمسجَّل. */
  async function listAvailableCourses(
    studentId: string,
    termId: string,
    filter: { academicLevel?: number; departmentId?: string; query?: string } = {},
  ) {
    const [courses, sections, enrollments] = await Promise.all([
      repo.listCourses(),
      repo.listSections(),
      repo.listStudentEnrollments(studentId),
    ]);
    const sectionById = new Map(sections.map((s) => [s.id, s]));
    const passedCourseIds = new Set(
      enrollments
        .filter((e) => e.status === "completed")
        .map((e) => sectionById.get(e.sectionId)?.courseId)
        .filter(Boolean),
    );
    const registeredCourseIds = new Set(
      enrollments
        .filter((e) => e.status === "enrolled")
        .map((e) => sectionById.get(e.sectionId))
        .filter((s) => s && s.termId === termId)
        .map((s) => s!.courseId),
    );
    const result = [];
    for (const course of courses) {
      if (course.status !== "active") continue;
      if (filter.academicLevel !== undefined && course.academicLevel !== filter.academicLevel)
        continue;
      if (filter.departmentId && course.departmentId !== filter.departmentId) continue;
      if (filter.query && !`${course.courseCode} ${course.title}`.includes(filter.query.trim()))
        continue;
      const courseSections = sections.filter(
        (s) => s.courseId === course.id && s.termId === termId && s.status === "active",
      );
      if (!courseSections.length) continue;
      const withSeats = [];
      for (const section of courseSections) {
        const enrolled = await repo.countSectionEnrollments(section.id);
        withSeats.push({
          section,
          enrolledCount: enrolled,
          vacantSeats: section.capacity === null ? null : Math.max(0, section.capacity - enrolled),
        });
      }
      result.push({
        course,
        sections: withSeats,
        passed: passedCourseIds.has(course.id),
        alreadyRegistered: registeredCourseIds.has(course.id),
      });
    }
    return result;
  }

  async function register(
    input: { studentId: string; sectionId: string; now?: Date; viaAddDrop?: boolean },
    actor: Actor,
  ): Promise<{ status: "enrolled" | "waitlisted"; enrollmentId?: string; waitlistId?: string }> {
    requireCanActOnStudent(actor, input.studentId);
    const now = input.now ?? new Date();
    const sections = await repo.listSections();
    const section = sections.find((s) => s.id === input.sectionId);
    if (!section) throw notFound("الشعبة غير موجودة");
    if (section.status !== "active") throw conflict("الشعبة غير مفتوحة للتسجيل");
    const period = await periodForTerm(section.termId);
    const inRegistration = !!period && period.isOpen && within(now, period.startsAt, period.endsAt);
    const inAddDrop =
      !!period && period.isOpen && within(now, period.addDropStartsAt, period.addDropEndsAt);
    if (input.viaAddDrop) {
      if (!inAddDrop) throw conflict("الإضافة متاحة في فترة الحذف والإضافة المفتوحة فقط");
    } else if (!inRegistration && !inAddDrop) {
      throw conflict("التسجيل خارج فترة التسجيل المفتوحة");
    }
    const courses = await repo.listCourses();
    const course = courses.find((c) => c.id === section.courseId);
    if (!course) throw notFound("المقرر غير موجود");
    const enrollments = await repo.listStudentEnrollments(input.studentId);
    const sectionById = new Map(sections.map((s) => [s.id, s]));
    const activeEnrollments = enrollments.filter((e) => e.status === "enrolled");
    if (
      activeEnrollments.some((e) => {
        const s = sectionById.get(e.sectionId);
        return s && s.courseId === course.id && s.termId === section.termId;
      })
    ) {
      throw conflict("الطالب مسجل أصلًا في هذا المقرر في هذا الفصل");
    }
    const prerequisites = await repo.listPrerequisites(course.id);
    const passedCourseIds = new Set(
      enrollments
        .filter((e) => e.status === "completed")
        .map((e) => sectionById.get(e.sectionId)?.courseId),
    );
    const missing = prerequisites.filter((id) => !passedCourseIds.has(id));
    if (missing.length) {
      const missingCourse = courses.find((c) => c.id === missing[0]);
      throw conflict(`لم يُجتز المتطلب السابق «${missingCourse?.title ?? missing[0]}» لهذا المقرر`);
    }
    if (section.scheduleDay && section.startTime && section.endTime) {
      const clash = activeEnrollments
        .map((e) => sectionById.get(e.sectionId))
        .find(
          (s) =>
            s &&
            s.termId === section.termId &&
            s.scheduleDay === section.scheduleDay &&
            s.startTime &&
            s.endTime &&
            section.startTime! < s.endTime &&
            s.startTime < section.endTime!,
        );
      if (clash) {
        throw conflict(`تعارض مواعيد مع شعبة «${clash.sectionCode}» المسجلة في نفس اليوم`);
      }
    }
    const currentHours = activeEnrollments
      .map((e) => sectionById.get(e.sectionId))
      .filter((s) => s && s.termId === section.termId)
      .reduce((sum, s) => sum + (courses.find((c) => c.id === s!.courseId)?.creditHours ?? 0), 0);
    if (currentHours + course.creditHours > maxCreditHours) {
      throw conflict(
        `تجاوز الحد الأقصى للساعات المعتمدة (${maxCreditHours}): الحالي ${currentHours} والمقرر ${course.creditHours}`,
      );
    }
    const enrolledCount = await repo.countSectionEnrollments(section.id);
    if (section.capacity !== null && enrolledCount >= section.capacity) {
      const entry: WaitlistEntry = {
        id: crypto.randomUUID(),
        studentId: input.studentId,
        sectionId: section.id,
        status: "waiting",
        createdAt: now.toISOString(),
      };
      await repo.insertWaitlist(entry);
      await repo.logAudit({
        action: "registration_waitlisted",
        studentId: input.studentId,
        sectionId: section.id,
        detail: "الشعبة ممتلئة، حُفظ التسجيل قيد الانتظار",
      });
      return { status: "waitlisted", waitlistId: entry.id };
    }
    const enrollment: RegistrationEnrollment = {
      id: crypto.randomUUID(),
      studentId: input.studentId,
      sectionId: section.id,
      status: "enrolled",
    };
    await repo.insertEnrollment(enrollment);
    await repo.logAudit({
      action: input.viaAddDrop ? "registration_added" : "registration_enrolled",
      studentId: input.studentId,
      sectionId: section.id,
      detail: `تسجيل مؤكد في مقرر ${course.courseCode}`,
    });
    return { status: "enrolled", enrollmentId: enrollment.id };
  }

  async function drop(
    input: { studentId: string; sectionId: string; now?: Date },
    actor: Actor,
  ): Promise<void> {
    requireCanActOnStudent(actor, input.studentId);
    const now = input.now ?? new Date();
    const sections = await repo.listSections();
    const section = sections.find((s) => s.id === input.sectionId);
    if (!section) throw notFound("الشعبة غير موجودة");
    const period = await periodForTerm(section.termId);
    if (!period || !period.isOpen || !within(now, period.addDropStartsAt, period.addDropEndsAt)) {
      throw conflict("الحذف متاح في فترة الحذف والإضافة المفتوحة فقط");
    }
    const enrollments = await repo.listStudentEnrollments(input.studentId);
    const enrollment = enrollments.find(
      (e) => e.sectionId === input.sectionId && e.status === "enrolled",
    );
    if (!enrollment) throw notFound("تسجيل الطالب في هذه الشعبة غير موجود");
    await repo.updateEnrollmentStatus(enrollment.id, "withdrawn");
    await repo.logAudit({
      action: "registration_dropped",
      studentId: input.studentId,
      sectionId: section.id,
      detail: "حذف مقرر خلال فترة الحذف والإضافة",
    });
  }

  /** معالجة الانتظار: ترقية أول منتظر عند توفر مقعد (الشؤون الأكاديمية). */
  async function processWaitlist(sectionId: string, actor: Actor) {
    requireAcademicAffairs(actor);
    const sections = await repo.listSections();
    const section = sections.find((s) => s.id === sectionId);
    if (!section) throw notFound("الشعبة غير موجودة");
    const waiting = (await repo.listWaitlist(sectionId))
      .filter((w) => w.status === "waiting")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    if (!waiting.length) return { promoted: null };
    const enrolledCount = await repo.countSectionEnrollments(sectionId);
    if (section.capacity !== null && enrolledCount >= section.capacity) {
      return { promoted: null };
    }
    const first = waiting[0];
    const enrollment: RegistrationEnrollment = {
      id: crypto.randomUUID(),
      studentId: first.studentId,
      sectionId,
      status: "enrolled",
    };
    await repo.insertEnrollment(enrollment);
    await repo.updateWaitlistStatus(first.id, "promoted");
    await repo.logAudit({
      action: "registration_waitlist_promoted",
      studentId: first.studentId,
      sectionId,
      detail: "ترقية من قائمة الانتظار عند توفر مقعد",
    });
    return { promoted: first.studentId };
  }

  async function getStudentRegistration(studentId: string, actor: Actor) {
    requireCanActOnStudent(actor, studentId);
    const [sections, courses, enrollments] = await Promise.all([
      repo.listSections(),
      repo.listCourses(),
      repo.listStudentEnrollments(studentId),
    ]);
    const sectionById = new Map(sections.map((s) => [s.id, s]));
    return enrollments.map((e) => {
      const section = sectionById.get(e.sectionId);
      return {
        enrollment: e,
        section: section ?? null,
        course: section ? (courses.find((c) => c.id === section.courseId) ?? null) : null,
      };
    });
  }

  return {
    createPeriod,
    openPeriod: (id: string, actor: Actor) => setPeriodOpen(id, true, actor),
    closePeriod: (id: string, actor: Actor) => setPeriodOpen(id, false, actor),
    listAvailableCourses,
    registerStudent: register,
    addCourse: (input: { studentId: string; sectionId: string; now?: Date }, actor: Actor) =>
      register({ ...input, viaAddDrop: true }, actor),
    dropCourse: drop,
    processWaitlist,
    getStudentRegistration,
  };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function createSupabaseRegistrationRepository(): RegistrationRepository {
  const db = getAdminClient();
  if (!db) throw new Error("عميل قاعدة البيانات غير متاح");
  return {
    async listPeriods() {
      const { data, error } = await db.from("registration_periods").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        termId: String(r.term_id),
        startsAt: String(r.starts_at),
        endsAt: String(r.ends_at),
        addDropStartsAt: str(r.add_drop_starts_at),
        addDropEndsAt: str(r.add_drop_ends_at),
        isOpen: Boolean(r.is_open),
      }));
    },
    async insertPeriod(p) {
      const { error } = await db.from("registration_periods").insert({
        id: p.id,
        term_id: p.termId,
        starts_at: p.startsAt,
        ends_at: p.endsAt,
        add_drop_starts_at: p.addDropStartsAt,
        add_drop_ends_at: p.addDropEndsAt,
        is_open: p.isOpen,
      });
      if (error) throw new Error(error.message);
    },
    async updatePeriod(id, patch) {
      const row: Row = {};
      if (patch.isOpen !== undefined) row.is_open = patch.isOpen;
      if (patch.startsAt !== undefined) row.starts_at = patch.startsAt;
      if (patch.endsAt !== undefined) row.ends_at = patch.endsAt;
      if (patch.addDropStartsAt !== undefined) row.add_drop_starts_at = patch.addDropStartsAt;
      if (patch.addDropEndsAt !== undefined) row.add_drop_ends_at = patch.addDropEndsAt;
      const { error } = await db.from("registration_periods").update(row).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async listCourses() {
      const { data, error } = await db.from("courses").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        departmentId: str(r.department_id),
        courseCode: String(r.course_code),
        title: String(r.title),
        creditHours: Number(r.credit_hours ?? 0),
        academicLevel: Number(r.academic_level ?? 1),
        status: String(r.status ?? "active"),
      }));
    },
    async listSections() {
      const { data, error } = await db.from("course_sections").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        courseId: String(r.course_id),
        termId: String(r.term_id),
        sectionCode: String(r.section_code),
        status: String(r.status),
        capacity: r.capacity === null || r.capacity === undefined ? null : Number(r.capacity),
        scheduleDay: str(r.schedule_day),
        startTime: str(r.start_time),
        endTime: str(r.end_time),
      }));
    },
    async listStudentEnrollments(studentId) {
      const { data, error } = await db
        .from("student_enrollments")
        .select("*")
        .eq("student_id", studentId);
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        studentId: String(r.student_id),
        sectionId: String(r.section_id),
        status: String(r.status),
      }));
    },
    async countSectionEnrollments(sectionId) {
      const { count, error } = await db
        .from("student_enrollments")
        .select("id", { count: "exact", head: true })
        .eq("section_id", sectionId)
        .eq("status", "enrolled");
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    async insertEnrollment(e) {
      const { error } = await db.from("student_enrollments").insert({
        id: e.id,
        student_id: e.studentId,
        section_id: e.sectionId,
        status: e.status,
      });
      if (error) throw new Error(error.message);
    },
    async updateEnrollmentStatus(id, status) {
      const { error } = await db.from("student_enrollments").update({ status }).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async listPrerequisites(courseId) {
      const { data, error } = await db
        .from("course_prerequisites")
        .select("prerequisite_course_id")
        .eq("course_id", courseId);
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => String(r.prerequisite_course_id));
    },
    async listWaitlist(sectionId) {
      const { data, error } = await db
        .from("registration_waitlist")
        .select("*")
        .eq("section_id", sectionId);
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        studentId: String(r.student_id),
        sectionId: String(r.section_id),
        status: String(r.status),
        createdAt: String(r.created_at),
      }));
    },
    async insertWaitlist(e) {
      const { error } = await db.from("registration_waitlist").insert({
        id: e.id,
        student_id: e.studentId,
        section_id: e.sectionId,
        status: e.status,
      });
      if (error) throw new Error(error.message);
    },
    async updateWaitlistStatus(id, status) {
      const { error } = await db.from("registration_waitlist").update({ status }).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async logAudit(entry) {
      const auditId = crypto.randomUUID();
      const { error } = await db.from("audit_logs").insert({
        id: auditId,
        action: entry.action,
        entity_type: "student_enrollment",
        entity_id: entry.studentId,
        result: "success",
      });
      if (error) throw new Error(error.message);
      const { error: changeError } = await db.from("audit_changes").insert({
        id: crypto.randomUUID(),
        audit_log_id: auditId,
        field_name: "section_id",
        old_value: null,
        new_value: `${entry.sectionId} — ${entry.detail}`,
      });
      if (changeError) throw new Error(changeError.message);
    },
  };
}

export const registrationService = () =>
  createRegistrationService(createSupabaseRegistrationRepository());

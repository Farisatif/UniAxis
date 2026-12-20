/**
 * خدمة الدكاترة — المرجع الموحد لبيانات الدكتور وحالته في UniAxis.
 *
 * تدير دورة حياة الدكتور: إنشاء الملف (اسم، رقم وظيفي فريد ثابت، بريد
 * رسمي فريد، تخصص)، التعيين في قسم أكاديمي واحد رئيس ونقله مع حفظ
 * التاريخ، الحالة الإدارية (فعّال، إجازة، موقوف مؤقتًا، منتهي الخدمة)
 * بسبب وتاريخ لكل تغيير، العبء التدريسي الأسبوعي مقابل حد القسم
 * الأقصى من الإعدادات، الأنشطة الأكاديمية والإشرافية، واستعلامات
 * جاهزة للخدمات المستهلكة (بالمعرّف وبالقسم وفحص أهلية الإسناد).
 *
 * حدود الخدمة: إسناد المقررات وجدولتها لمهام الجدولة — هنا العرض
 * والتنبيه وفحص الأهلية فقط؛ حسابات الدخول لمهام المصادقة؛ لا حذف
 * نهائيًا — إنهاء الخدمة بدلًا منه. كل تغيير جوهري يُسجَّل في
 * audit_logs/audit_changes بتاريخه وسببه ومنفّذه.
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

/** حالات الدكتور الإدارية الأربع. */
export type InstructorStatus = "active" | "leave" | "suspended" | "terminated";

/** مفتاح إعداد الحد الأقصى للعبء الأسبوعي (ساعات) في إعدادات القسم. */
export const MAX_WEEKLY_HOURS_KEY = "instructors.max_weekly_hours";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface DepartmentRef {
  id: string;
  code: string | null;
  name: string;
}

export interface InstructorProfile {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  employeeNumber: string;
  specialization: string | null;
  status: InstructorStatus;
  department: DepartmentRef | null;
}

export type AlertCode =
  | "LOAD_EXCEEDED"
  | "LOAD_WOULD_EXCEED"
  | "ON_LEAVE"
  | "SUSPENDED"
  | "TERMINATED";

export interface InstructorAlert {
  code: AlertCode;
  message: string;
}

export interface SectionLoad {
  sectionId: string;
  sectionCode: string | null;
  students: number;
}

export interface CourseLoad {
  courseId: string;
  code: string | null;
  name: string;
  sections: SectionLoad[];
  students: number;
}

export interface TeachingLoad {
  instructorId: string;
  termId: string | null;
  courses: CourseLoad[];
  /** ساعات محاضرات الأسبوع الحالي (الاثنين–الأحد بتوقيت عدن) في الفصل الحالي. */
  weeklyHours: number;
  /** الحد الأقصى من إعدادات القسم، أو null إن لم يُضبط. */
  maxWeeklyHours: number | null;
  alerts: InstructorAlert[];
}

export interface AssignmentEligibility {
  instructorId: string;
  eligible: boolean;
  alerts: InstructorAlert[];
}

export type ActivityType = "research_supervision" | "committee" | "administrative";

export interface InstructorActivity {
  id: string;
  type: ActivityType;
  title: string;
  details: string | null;
  recordedBy: string | null;
  occurredAt: string;
}

// ---------------------------------------------------------------------------
// واجهة مستودع البيانات (قابلة للحقن: Supabase في الإنتاج وذاكرة في الاختبارات)
// ---------------------------------------------------------------------------

export interface InstructorRow {
  id: string;
  userId: string;
  employeeNumber: string;
  specialization: string | null;
  status: string;
}

export interface UserRow {
  id: string;
  fullName: string;
  email: string;
  status: string;
}

export interface AuditChangeInput {
  fieldName: string;
  oldValue: string | null;
  newValue: string | null;
}

export interface AuditInput {
  actorId: string | null;
  action: string;
  entityId: string;
  changes: AuditChangeInput[];
}

export interface AuditEntry {
  id: string;
  actorId: string | null;
  action: string;
  occurredAt: string;
  changes: AuditChangeInput[];
}

export interface InstructorRepository {
  findUserByEmail(email: string): Promise<UserRow | null>;
  getUser(id: string): Promise<UserRow | null>;
  createUser(input: { fullName: string; email: string }): Promise<UserRow>;
  updateUser(id: string, changes: { fullName?: string; email?: string }): Promise<void>;
  findInstructorByEmployeeNumber(employeeNumber: string): Promise<InstructorRow | null>;
  findInstructorByUserId(userId: string): Promise<InstructorRow | null>;
  getInstructor(id: string): Promise<InstructorRow | null>;
  createInstructor(input: {
    userId: string;
    employeeNumber: string;
    specialization: string;
    status: InstructorStatus;
  }): Promise<InstructorRow>;
  updateInstructor(
    id: string,
    changes: { specialization?: string; status?: InstructorStatus },
  ): Promise<void>;
  listInstructors(): Promise<InstructorRow[]>;
  getDepartment(id: string): Promise<DepartmentRef | null>;
  getUserDepartmentIds(userId: string): Promise<string[]>;
  setUserDepartment(userId: string, departmentId: string): Promise<void>;
  listUserIdsByDepartment(departmentId: string): Promise<string[]>;
  getCurrentTerm(todayAden: string): Promise<{ id: string } | null>;
  listAssignments(instructorId: string): Promise<Array<{ sectionId: string }>>;
  listSections(ids: string[]): Promise<Array<{ id: string; courseId: string; termId: string; sectionCode: string | null }>>;
  listCourses(ids: string[]): Promise<Array<{ id: string; code: string | null; name: string }>>;
  countEnrolledStudents(sectionIds: string[]): Promise<Map<string, number>>;
  listLectures(
    instructorId: string,
    fromIso: string,
    toIso: string,
  ): Promise<Array<{ startsAt: string; endsAt: string; sectionId: string }>>;
  getSetting(key: string, scopeType: string, scopeId: string | null): Promise<unknown>;
  writeAudit(input: AuditInput): Promise<void>;
  listAudit(entityId: string, actions: string[]): Promise<AuditEntry[]>;
}

// ---------------------------------------------------------------------------
// منطق الخدمة
// ---------------------------------------------------------------------------

/** مطابقة قيمة التخزين إلى حالة المهمة؛ inactive القديمة تُقرأ منتهي خدمة. */
function toStatus(raw: string): InstructorStatus {
  switch (raw) {
    case "active":
      return "active";
    case "leave":
      return "leave";
    case "suspended":
      return "suspended";
    case "terminated":
    case "inactive":
      return "terminated";
    default:
      return "suspended";
  }
}

/** نافذة الأسبوع الحالي (الاثنين 00:00 – الأحد 24:00) بتوقيت عدن UTC+3. */
export function adenWeekWindow(now: Date): { start: Date; end: Date; todayAden: string } {
  const aden = new Date(now.getTime() + 3 * 3_600_000);
  const mondayOffset = (aden.getUTCDay() + 6) % 7;
  const mondayUtc = Date.UTC(
    aden.getUTCFullYear(),
    aden.getUTCMonth(),
    aden.getUTCDate() - mondayOffset,
  );
  const start = new Date(mondayUtc - 3 * 3_600_000);
  const end = new Date(start.getTime() + 7 * 24 * 3_600_000);
  const todayAden = aden.toISOString().slice(0, 10);
  return { start, end, todayAden };
}

function requireFields(input: Record<string, unknown>, fields: string[]): void {
  const details: ValidationDetail[] = [];
  for (const field of fields) {
    const value = input[field];
    if (typeof value !== "string" || value.trim().length === 0) {
      details.push({ field, code: "REQUIRED", message: "حقل مطلوب" });
    }
  }
  if (details.length > 0) {
    throw validationError(details);
  }
}

export function createInstructorService(
  repo: InstructorRepository,
  deps: { now?: () => Date } = {},
) {
  const now = deps.now ?? (() => new Date());

  async function toProfile(row: InstructorRow): Promise<InstructorProfile> {
    const user = await repo.getUser(row.userId);
    if (!user) {
      throw internalError();
    }
    const departmentIds = await repo.getUserDepartmentIds(row.userId);
    const department = departmentIds.length > 0 ? await repo.getDepartment(departmentIds[0]) : null;
    return {
      id: row.id,
      userId: row.userId,
      fullName: user.fullName,
      email: user.email,
      employeeNumber: row.employeeNumber,
      specialization: row.specialization,
      status: toStatus(row.status),
      department,
    };
  }

  async function mustGetInstructor(id: string): Promise<InstructorRow> {
    const row = await repo.getInstructor(id);
    if (!row) {
      throw notFound();
    }
    return row;
  }

  async function maxWeeklyHours(departmentId: string | null): Promise<number | null> {
    const read = async (scopeType: string, scopeId: string | null): Promise<number | null> => {
      const value = await repo.getSetting(MAX_WEEKLY_HOURS_KEY, scopeType, scopeId);
      return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
    };
    if (departmentId) {
      const departmentValue = await read("department", departmentId);
      if (departmentValue !== null) {
        return departmentValue;
      }
    }
    return read("global", null);
  }

  async function computeLoad(profile: InstructorProfile): Promise<TeachingLoad> {
    const { start, end, todayAden } = adenWeekWindow(now());
    const term = await repo.getCurrentTerm(todayAden);
    const assignments = await repo.listAssignments(profile.id);
    const sectionIds = assignments.map((a) => a.sectionId);
    const sections = await repo.listSections(sectionIds);
    const termSections = term ? sections.filter((s) => s.termId === term.id) : [];
    const courses = await repo.listCourses([...new Set(termSections.map((s) => s.courseId))]);
    const courseById = new Map(courses.map((c) => [c.id, c]));
    const studentCounts = await repo.countEnrolledStudents(termSections.map((s) => s.id));

    const courseLoads: CourseLoad[] = [];
    for (const course of courses) {
      const ownSections = termSections.filter((s) => s.courseId === course.id);
      if (ownSections.length === 0) continue;
      const sectionLoads = ownSections.map((s) => ({
        sectionId: s.id,
        sectionCode: s.sectionCode,
        students: studentCounts.get(s.id) ?? 0,
      }));
      courseLoads.push({
        courseId: course.id,
        code: course.code,
        name: course.name,
        sections: sectionLoads,
        students: sectionLoads.reduce((sum, s) => sum + s.students, 0),
      });
    }
    void courseById;

    const lectures = await repo.listLectures(profile.id, start.toISOString(), end.toISOString());
    const termSectionIds = new Set(termSections.map((s) => s.id));
    const weeklyMinutes = lectures
      .filter((l) => termSectionIds.has(l.sectionId))
      .reduce((sum, l) => sum + Math.max(0, (Date.parse(l.endsAt) - Date.parse(l.startsAt)) / 60_000), 0);
    const weeklyHours = Math.round((weeklyMinutes / 60) * 100) / 100;

    const max = await maxWeeklyHours(profile.department?.id ?? null);
    const alerts: InstructorAlert[] = [];
    if (max !== null && weeklyHours > max) {
      alerts.push({
        code: "LOAD_EXCEEDED",
        message: `تجاوز العبء التدريسي الأسبوعي (${weeklyHours} ساعة) الحد الأقصى المعتمد (${max} ساعة)`,
      });
    }
    return {
      instructorId: profile.id,
      termId: term?.id ?? null,
      courses: courseLoads,
      weeklyHours,
      maxWeeklyHours: max,
      alerts,
    };
  }

  return {
    /** إنشاء ملف دكتور: رقم وظيفي وبريد فريدان، وقسم رئيس واحد. */
    async createInstructor(
      input: {
        fullName: string;
        employeeNumber: string;
        email: string;
        specialization: string;
        departmentId: string;
      },
      actorId: string,
    ): Promise<InstructorProfile> {
      requireFields(input as unknown as Record<string, unknown>, [
        "fullName",
        "employeeNumber",
        "email",
        "specialization",
        "departmentId",
      ]);
      const email = input.email.trim().toLowerCase();
      if (!EMAIL_PATTERN.test(email)) {
        throw validationError([{ field: "email", code: "INVALID", message: "صيغة البريد غير صحيحة" }]);
      }
      const department = await repo.getDepartment(input.departmentId);
      if (!department) {
        throw validationError([{ field: "departmentId", code: "NOT_FOUND", message: "القسم غير موجود" }]);
      }
      if (await repo.findInstructorByEmployeeNumber(input.employeeNumber.trim())) {
        throw conflict("الرقم الوظيفي مستخدم لدكتور آخر");
      }
      let user = await repo.findUserByEmail(email);
      if (user && (await repo.findInstructorByUserId(user.id))) {
        throw conflict("البريد الرسمي مستخدم لدكتور آخر");
      }
      if (!user) {
        user = await repo.createUser({ fullName: input.fullName.trim(), email });
      }
      const created = await repo.createInstructor({
        userId: user.id,
        employeeNumber: input.employeeNumber.trim(),
        specialization: input.specialization.trim(),
        status: "active",
      });
      await repo.setUserDepartment(user.id, department.id);
      await repo.writeAudit({
        actorId,
        action: "instructor.created",
        entityId: created.id,
        changes: [
          { fieldName: "employee_number", oldValue: null, newValue: created.employeeNumber },
          { fieldName: "department_id", oldValue: null, newValue: department.id },
          { fieldName: "academic_status", oldValue: null, newValue: "active" },
        ],
      });
      return toProfile(created);
    },

    /** تعديل بيانات الملف؛ الرقم الوظيفي ثابت، والتغييرات الجوهرية تُسجَّل. */
    async updateInstructor(
      id: string,
      changes: { fullName?: string; email?: string; specialization?: string; employeeNumber?: string },
      actorId: string,
    ): Promise<InstructorProfile> {
      const row = await mustGetInstructor(id);
      if (
        changes.employeeNumber !== undefined &&
        changes.employeeNumber.trim() !== row.employeeNumber
      ) {
        throw validationError([{ field: "employeeNumber", code: "IMMUTABLE", message: "الرقم الوظيفي ثابت لا يتغير بعد الإنشاء" }]);
      }
      const user = await repo.getUser(row.userId);
      if (!user) {
        throw internalError();
      }
      const auditChanges: AuditChangeInput[] = [];
      const userChanges: { fullName?: string; email?: string } = {};
      if (changes.fullName !== undefined && changes.fullName.trim() !== user.fullName) {
        userChanges.fullName = changes.fullName.trim();
        auditChanges.push({ fieldName: "full_name", oldValue: user.fullName, newValue: userChanges.fullName });
      }
      if (changes.email !== undefined) {
        const email = changes.email.trim().toLowerCase();
        if (!EMAIL_PATTERN.test(email)) {
          throw validationError([{ field: "email", code: "INVALID", message: "صيغة البريد غير صحيحة" }]);
        }
        if (email !== user.email) {
          const existing = await repo.findUserByEmail(email);
          if (existing && existing.id !== user.id) {
            throw conflict("البريد الرسمي مستخدم لدكتور آخر");
          }
          userChanges.email = email;
          auditChanges.push({ fieldName: "email", oldValue: user.email, newValue: email });
        }
      }
      if (Object.keys(userChanges).length > 0) {
        await repo.updateUser(user.id, userChanges);
      }
      if (
        changes.specialization !== undefined &&
        changes.specialization.trim() !== (row.specialization ?? "")
      ) {
        const oldSpecialization = row.specialization;
        await repo.updateInstructor(id, { specialization: changes.specialization.trim() });
        auditChanges.push({
          fieldName: "specialization",
          oldValue: oldSpecialization,
          newValue: changes.specialization.trim(),
        });
      }
      if (auditChanges.length > 0) {
        await repo.writeAudit({ actorId, action: "instructor.updated", entityId: id, changes: auditChanges });
      }
      return toProfile(await mustGetInstructor(id));
    },

    /** بحث بالاسم أو الرقم الوظيفي أو التخصص أو القسم (مطابقة جزئية). */
    async searchInstructors(criteria: {
      name?: string;
      employeeNumber?: string;
      specialization?: string;
      departmentId?: string;
    }): Promise<InstructorProfile[]> {
      const rows = await repo.listInstructors();
      const profiles: InstructorProfile[] = [];
      for (const row of rows) {
        profiles.push(await toProfile(row));
      }
      const match = (value: string | null, needle?: string) =>
        needle === undefined || (value ?? "").toLowerCase().includes(needle.trim().toLowerCase());
      return profiles
        .filter(
          (p) =>
            match(p.fullName, criteria.name) &&
            match(p.employeeNumber, criteria.employeeNumber) &&
            match(p.specialization, criteria.specialization) &&
            (criteria.departmentId === undefined || p.department?.id === criteria.departmentId),
        )
        .slice(0, 50);
    },

    /** نقل الدكتور لقسم آخر: التاريخ والعبء السابق محفوظان، والنقل مسجل بسببه. */
    async transferDepartment(
      id: string,
      departmentId: string,
      reason: string,
      actorId: string,
    ): Promise<InstructorProfile> {
      requireFields({ reason } as Record<string, unknown>, ["reason"]);
      const row = await mustGetInstructor(id);
      const department = await repo.getDepartment(departmentId);
      if (!department) {
        throw validationError([{ field: "departmentId", code: "NOT_FOUND", message: "القسم غير موجود" }]);
      }
      const currentIds = await repo.getUserDepartmentIds(row.userId);
      const previousId = currentIds[0] ?? null;
      if (previousId === departmentId) {
        return toProfile(row);
      }
      await repo.setUserDepartment(row.userId, departmentId);
      await repo.writeAudit({
        actorId,
        action: "instructor.department_transferred",
        entityId: id,
        changes: [
          { fieldName: "department_id", oldValue: previousId, newValue: departmentId },
          { fieldName: "reason", oldValue: null, newValue: reason.trim() },
        ],
      });
      return toProfile(row);
    },

    /** ضبط الحالة الإدارية بسبب مسجل؛ إنهاء الخدمة بدل الحذف. */
    async setInstructorStatus(
      id: string,
      status: InstructorStatus,
      reason: string,
      actorId: string,
    ): Promise<InstructorProfile> {
      requireFields({ reason } as Record<string, unknown>, ["reason"]);
      const row = await mustGetInstructor(id);
      const previous = toStatus(row.status);
      if (previous === status) {
        return toProfile(row);
      }
      await repo.updateInstructor(id, { status });
      await repo.writeAudit({
        actorId,
        action: "instructor.status_changed",
        entityId: id,
        changes: [
          { fieldName: "academic_status", oldValue: previous, newValue: status },
          { fieldName: "reason", oldValue: null, newValue: reason.trim() },
        ],
      });
      return toProfile(await mustGetInstructor(id));
    },

    /** استعلام بالمعرّف للخدمات المستهلكة: البيانات والحالة والقسم والعبء. */
    async getInstructorById(id: string): Promise<InstructorProfile & { load: TeachingLoad }> {
      const profile = await toProfile(await mustGetInstructor(id));
      return { ...profile, load: await computeLoad(profile) };
    },

    /** قائمة دكاترة قسم بحالاتهم؛ قوائم الإسناد تستبعد منتهي الخدمة. */
    async listDepartmentInstructors(
      departmentId: string,
      options: { forAssignment?: boolean } = {},
    ): Promise<InstructorProfile[]> {
      const department = await repo.getDepartment(departmentId);
      if (!department) {
        throw notFound();
      }
      const userIds = await repo.listUserIdsByDepartment(departmentId);
      const profiles: InstructorProfile[] = [];
      for (const userId of userIds) {
        const row = await repo.findInstructorByUserId(userId);
        if (row) {
          profiles.push(await toProfile(row));
        }
      }
      return options.forAssignment
        ? profiles.filter((p) => p.status !== "terminated")
        : profiles;
    },

    /** العبء التدريسي للفصل الحالي مع تنبيه التجاوز. */
    async getTeachingLoad(id: string): Promise<TeachingLoad> {
      const profile = await toProfile(await mustGetInstructor(id));
      return computeLoad(profile);
    },

    /**
     * فحص أهلية الإسناد لمهام الجدولة: الموقوف ومنتهي الخدمة مرفوضان،
     * والإجازة وتجاوز العبء تنبيهان لا رفض.
     */
    async checkAssignmentEligibility(
      id: string,
      additionalWeeklyHours = 0,
    ): Promise<AssignmentEligibility> {
      const profile = await toProfile(await mustGetInstructor(id));
      const alerts: InstructorAlert[] = [];
      if (profile.status === "suspended") {
        alerts.push({ code: "SUSPENDED", message: "الدكتور موقوف مؤقتًا — لا تُسند له مقررات جديدة" });
        return { instructorId: id, eligible: false, alerts };
      }
      if (profile.status === "terminated") {
        alerts.push({ code: "TERMINATED", message: "الدكتور منتهي الخدمة — لا تُسند له مقررات جديدة" });
        return { instructorId: id, eligible: false, alerts };
      }
      if (profile.status === "leave") {
        alerts.push({ code: "ON_LEAVE", message: "الدكتور في إجازة — إسناد مقرر له يحتاج انتباهًا" });
      }
      const load = await computeLoad(profile);
      alerts.push(...load.alerts);
      if (
        load.maxWeeklyHours !== null &&
        load.weeklyHours + additionalWeeklyHours > load.maxWeeklyHours &&
        !alerts.some((a) => a.code === "LOAD_EXCEEDED")
      ) {
        alerts.push({
          code: "LOAD_WOULD_EXCEED",
          message: `الإسناد الجديد سيجعل العبء (${load.weeklyHours + additionalWeeklyHours} ساعة) يتجاوز الحد الأقصى (${load.maxWeeklyHours} ساعة)`,
        });
      }
      return { instructorId: id, eligible: true, alerts };
    },

    /** تسجيل نشاط أكاديمي أو إشرافي في ملف الدكتور. */
    async recordActivity(
      id: string,
      activity: { type: ActivityType; title: string; details?: string },
      actorId: string,
    ): Promise<InstructorActivity> {
      requireFields(activity as unknown as Record<string, unknown>, ["type", "title"]);
      await mustGetInstructor(id);
      await repo.writeAudit({
        actorId,
        action: "instructor.activity_recorded",
        entityId: id,
        changes: [
          { fieldName: "activity_type", oldValue: null, newValue: activity.type },
          { fieldName: "title", oldValue: null, newValue: activity.title.trim() },
          { fieldName: "details", oldValue: null, newValue: activity.details?.trim() ?? null },
        ],
      });
      const entries = await repo.listAudit(id, ["instructor.activity_recorded"]);
      const last = entries[entries.length - 1];
      return {
        id: last?.id ?? "",
        type: activity.type,
        title: activity.title.trim(),
        details: activity.details?.trim() ?? null,
        recordedBy: actorId,
        occurredAt: last?.occurredAt ?? now().toISOString(),
      };
    },

    /** أنشطة الدكتور المسجلة، الأحدث أولًا. */
    async listActivities(id: string): Promise<InstructorActivity[]> {
      await mustGetInstructor(id);
      const entries = await repo.listAudit(id, ["instructor.activity_recorded"]);
      return entries
        .map((entry) => {
          const field = (name: string) =>
            entry.changes.find((c) => c.fieldName === name)?.newValue ?? null;
          return {
            id: entry.id,
            type: (field("activity_type") ?? "administrative") as ActivityType,
            title: field("title") ?? "",
            details: field("details"),
            recordedBy: entry.actorId,
            occurredAt: entry.occurredAt,
          };
        })
        .reverse();
    },
  };
}

export type InstructorService = ReturnType<typeof createInstructorService>;

// ---------------------------------------------------------------------------
// مستودع Supabase
// ---------------------------------------------------------------------------

function fail(error: unknown): never {
  throw internalError(undefined, error);
}

export const supabaseInstructorRepository: InstructorRepository = {
  async findUserByEmail(email) {
    const { data, error } = await getAdminClient()
      .from("users")
      .select("id, full_name, email, status")
      .eq("email", email)
      .maybeSingle();
    if (error) fail(error);
    return data
      ? { id: data.id, fullName: data.full_name, email: data.email, status: data.status }
      : null;
  },
  async getUser(id) {
    const { data, error } = await getAdminClient()
      .from("users")
      .select("id, full_name, email, status")
      .eq("id", id)
      .maybeSingle();
    if (error) fail(error);
    return data
      ? { id: data.id, fullName: data.full_name, email: data.email, status: data.status }
      : null;
  },
  async createUser(input) {
    const id = crypto.randomUUID();
    const { error } = await getAdminClient()
      .from("users")
      .insert({ id, full_name: input.fullName, email: input.email, status: "pending" });
    if (error) fail(error);
    return { id, fullName: input.fullName, email: input.email, status: "pending" };
  },
  async updateUser(id, changes) {
    const patch: Record<string, string> = {};
    if (changes.fullName !== undefined) patch.full_name = changes.fullName;
    if (changes.email !== undefined) patch.email = changes.email;
    const { error } = await getAdminClient().from("users").update(patch).eq("id", id);
    if (error) fail(error);
  },
  async findInstructorByEmployeeNumber(employeeNumber) {
    const { data, error } = await getAdminClient()
      .from("instructors")
      .select("id, user_id, employee_number, specialization, academic_status")
      .eq("employee_number", employeeNumber)
      .maybeSingle();
    if (error) fail(error);
    return data ? mapInstructor(data) : null;
  },
  async findInstructorByUserId(userId) {
    const { data, error } = await getAdminClient()
      .from("instructors")
      .select("id, user_id, employee_number, specialization, academic_status")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) fail(error);
    return data ? mapInstructor(data) : null;
  },
  async getInstructor(id) {
    const { data, error } = await getAdminClient()
      .from("instructors")
      .select("id, user_id, employee_number, specialization, academic_status")
      .eq("id", id)
      .maybeSingle();
    if (error) fail(error);
    return data ? mapInstructor(data) : null;
  },
  async createInstructor(input) {
    const id = crypto.randomUUID();
    const { error } = await getAdminClient().from("instructors").insert({
      id,
      user_id: input.userId,
      employee_number: input.employeeNumber,
      specialization: input.specialization,
      academic_status: input.status,
    });
    if (error) fail(error);
    return {
      id,
      userId: input.userId,
      employeeNumber: input.employeeNumber,
      specialization: input.specialization,
      status: input.status,
    };
  },
  async updateInstructor(id, changes) {
    const patch: Record<string, string> = {};
    if (changes.specialization !== undefined) patch.specialization = changes.specialization;
    if (changes.status !== undefined) patch.academic_status = changes.status;
    const { error } = await getAdminClient().from("instructors").update(patch).eq("id", id);
    if (error) fail(error);
  },
  async listInstructors() {
    const { data, error } = await getAdminClient()
      .from("instructors")
      .select("id, user_id, employee_number, specialization, academic_status");
    if (error) fail(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map(mapInstructor);
  },
  async getDepartment(id) {
    const { data, error } = await getAdminClient()
      .from("academic_departments")
      .select("id, code, name")
      .eq("id", id)
      .maybeSingle();
    if (error) fail(error);
    return data ? { id: data.id, code: data.code ?? null, name: data.name } : null;
  },
  async getUserDepartmentIds(userId) {
    const { data, error } = await getAdminClient()
      .from("user_departments")
      .select("department_id")
      .eq("user_id", userId);
    if (error) fail(error);
    return ((data ?? []) as Array<{ department_id: string }>).map((r) => r.department_id);
  },
  async setUserDepartment(userId, departmentId) {
    const supabase = getAdminClient();
    const { error: deleteError } = await supabase
      .from("user_departments")
      .delete()
      .eq("user_id", userId);
    if (deleteError) fail(deleteError);
    const { error } = await supabase.from("user_departments").insert({
      user_id: userId,
      department_id: departmentId,
      membership_status: "active",
    });
    if (error) fail(error);
  },
  async listUserIdsByDepartment(departmentId) {
    const { data, error } = await getAdminClient()
      .from("user_departments")
      .select("user_id")
      .eq("department_id", departmentId);
    if (error) fail(error);
    return ((data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id);
  },
  async getCurrentTerm(todayAden) {
    const { data, error } = await getAdminClient()
      .from("academic_terms")
      .select("id, start_date, end_date")
      .order("start_date", { ascending: false });
    if (error) fail(error);
    const terms = (data ?? []) as Array<{ id: string; start_date: string; end_date: string }>;
    const containing = terms.find((t) => t.start_date <= todayAden && todayAden <= t.end_date);
    if (containing) return { id: containing.id };
    const started = terms.find((t) => t.start_date <= todayAden);
    return started ? { id: started.id } : null;
  },
  async listAssignments(instructorId) {
    const { data, error } = await getAdminClient()
      .from("instructor_assignments")
      .select("section_id")
      .eq("instructor_id", instructorId);
    if (error) fail(error);
    return ((data ?? []) as Array<{ section_id: string }>).map((r) => ({ sectionId: r.section_id }));
  },
  async listSections(ids) {
    if (ids.length === 0) return [];
    const { data, error } = await getAdminClient()
      .from("course_sections")
      .select("id, course_id, term_id, section_code")
      .in("id", ids);
    if (error) fail(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      id: String(r.id),
      courseId: String(r.course_id),
      termId: String(r.term_id),
      sectionCode: (r.section_code as string | null) ?? null,
    }));
  },
  async listCourses(ids) {
    if (ids.length === 0) return [];
    const { data, error } = await getAdminClient()
      .from("courses")
      .select("id, code, name")
      .in("id", ids);
    if (error) fail(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      id: String(r.id),
      code: (r.code as string | null) ?? null,
      name: String(r.name),
    }));
  },
  async countEnrolledStudents(sectionIds) {
    const counts = new Map<string, number>();
    if (sectionIds.length === 0) return counts;
    const { data, error } = await getAdminClient()
      .from("student_enrollments")
      .select("section_id, status")
      .in("section_id", sectionIds);
    if (error) fail(error);
    for (const row of (data ?? []) as Array<{ section_id: string; status: string }>) {
      if (row.status === "enrolled") {
        counts.set(row.section_id, (counts.get(row.section_id) ?? 0) + 1);
      }
    }
    return counts;
  },
  async listLectures(instructorId, fromIso, toIso) {
    const { data, error } = await getAdminClient()
      .from("lectures")
      .select("starts_at, ends_at, section_id")
      .eq("instructor_id", instructorId)
      .gte("starts_at", fromIso)
      .lt("starts_at", toIso);
    if (error) fail(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      startsAt: String(r.starts_at),
      endsAt: String(r.ends_at),
      sectionId: String(r.section_id),
    }));
  },
  async getSetting(key, scopeType, scopeId) {
    let query = getAdminClient()
      .from("system_settings")
      .select("setting_value")
      .eq("setting_key", key)
      .eq("scope_type", scopeType);
    query = scopeId === null ? query.is("scope_id", null) : query.eq("scope_id", scopeId);
    const { data, error } = await query.maybeSingle();
    if (error) fail(error);
    return data ? (data as { setting_value: unknown }).setting_value : null;
  },
  async writeAudit(input) {
    const supabase = getAdminClient();
    const auditId = crypto.randomUUID();
    const { error } = await supabase.from("audit_logs").insert({
      id: auditId,
      actor_id: input.actorId,
      action: input.action,
      entity_type: "instructor",
      entity_id: input.entityId,
      occurred_at: new Date().toISOString(),
      result: "SUCCESS",
    });
    if (error) fail(error);
    if (input.changes.length > 0) {
      const { error: changesError } = await supabase.from("audit_changes").insert(
        input.changes.map((c) => ({
          id: crypto.randomUUID(),
          audit_log_id: auditId,
          field_name: c.fieldName,
          old_value: c.oldValue,
          new_value: c.newValue,
        })),
      );
      if (changesError) fail(changesError);
    }
  },
  async listAudit(entityId, actions) {
    const supabase = getAdminClient();
    const { data, error } = await supabase
      .from("audit_logs")
      .select("id, actor_id, action, occurred_at")
      .eq("entity_type", "instructor")
      .eq("entity_id", entityId)
      .in("action", actions)
      .order("occurred_at", { ascending: true });
    if (error) fail(error);
    const logs = (data ?? []) as Array<Record<string, unknown>>;
    if (logs.length === 0) return [];
    const { data: changeRows, error: changesError } = await supabase
      .from("audit_changes")
      .select("audit_log_id, field_name, old_value, new_value")
      .in(
        "audit_log_id",
        logs.map((l) => String(l.id)),
      );
    if (changesError) fail(changesError);
    const byLog = new Map<string, AuditChangeInput[]>();
    for (const row of (changeRows ?? []) as Array<Record<string, unknown>>) {
      const key = String(row.audit_log_id);
      const list = byLog.get(key) ?? [];
      list.push({
        fieldName: String(row.field_name),
        oldValue: (row.old_value as string | null) ?? null,
        newValue: (row.new_value as string | null) ?? null,
      });
      byLog.set(key, list);
    }
    return logs.map((l) => ({
      id: String(l.id),
      actorId: (l.actor_id as string | null) ?? null,
      action: String(l.action),
      occurredAt: String(l.occurred_at),
      changes: byLog.get(String(l.id)) ?? [],
    }));
  },
};

function mapInstructor(row: Record<string, unknown>): InstructorRow {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    employeeNumber: String(row.employee_number),
    specialization: (row.specialization as string | null) ?? null,
    status: String(row.academic_status),
  };
}

/** خدمة الدكاترة الجاهزة للخدمات المستهلكة (مستودع Supabase). */
export const instructorService: InstructorService =
  createInstructorService(supabaseInstructorRepository);

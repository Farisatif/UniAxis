/**
 * خدمة الدكاترة — المرجع الموحد لبيانات الدكتور وحالته وإسناداته في UniAxis.
 *
 * تدير دورة حياة الدكتور: إنشاء الملف (اسم، رقم وظيفي فريد ثابت، بريد
 * رسمي فريد، تخصص، درجة علمية)، التعيين في قسم أكاديمي واحد رئيس
 * ونقله مع حفظ التاريخ، الحالة الإدارية (على رأس العمل، إجازة،
 * منتدب، موقوف، منتهي الخدمة) بسبب وتاريخ لكل تغيير، وإسناد
 * المقررات بفصل وشعبة مع إلغاء ونقل بسجل تاريخي لا يُمحى، وعرض
 * مقررات الدكتور الحالية والسابقة مرتبة بالفصل، واستعلامات جاهزة
 * للخدمات المستهلكة (بالمعرّف وبالقسم وفحص أهلية الإسناد).
 *
 * حدود الخدمة (قرار المدير 21 ديسمبر 2026): حساب العبء التدريسي
 * (النصاب) والأنشطة الأكاديمية والإشرافية خارج النطاق؛ حسابات
 * الدخول لمهام المصادقة (صف مستخدم أساسي بلا بيانات دخول مسموح عند
 * إنشاء الملف)؛ لا حذف نهائيًا — إنهاء الخدمة (inactive) بدلًا منه.
 * كل تغيير جوهري يُسجَّل في audit_logs/audit_changes بتاريخه وسببه
 * ومنفّذه.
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

/**
 * حالات الدكتور الإدارية: active على رأس العمل، leave إجازة،
 * seconded منتدب، suspended موقوف، inactive منتهي الخدمة.
 */
export type InstructorStatus = "active" | "leave" | "seconded" | "suspended" | "inactive";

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
  academicDegree: string | null;
  status: InstructorStatus;
  department: DepartmentRef | null;
}

export type AlertCode =
  "SUSPENDED" | "INACTIVE" | "ON_LEAVE" | "SECONDED" | "CROSS_DEPARTMENT" | "ALREADY_ASSIGNED";

export interface InstructorAlert {
  code: AlertCode;
  message: string;
}

export interface AssignmentEligibility {
  instructorId: string;
  eligible: boolean;
  alerts: InstructorAlert[];
}

export interface CrossDepartmentApproval {
  approvedBy: string;
  reference: string;
}

export interface InstructorCourse {
  assignmentId: string;
  courseId: string;
  courseCode: string | null;
  courseTitle: string;
  sectionId: string;
  sectionCode: string | null;
  termId: string;
  termName: string;
  termStartDate: string;
  status: "active" | "cancelled";
  isCurrentTerm: boolean;
}

// ---------------------------------------------------------------------------
// واجهة مستودع البيانات (قابلة للحقن: Supabase في الإنتاج وذاكرة في الاختبارات)
// ---------------------------------------------------------------------------

export interface InstructorRow {
  id: string;
  userId: string;
  employeeNumber: string;
  specialization: string | null;
  academicDegree: string | null;
  status: string;
}

export interface UserRow {
  id: string;
  fullName: string;
  email: string;
  status: string;
}

export interface SectionRow {
  id: string;
  courseId: string;
  termId: string;
  sectionCode: string | null;
}

export interface CourseRow {
  id: string;
  code: string | null;
  title: string;
  departmentId: string | null;
}

export interface TermRow {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
}

export interface AssignmentRow {
  id: string;
  instructorId: string;
  sectionId: string;
  assignmentType: string | null;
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
    academicDegree: string;
    status: InstructorStatus;
  }): Promise<InstructorRow>;
  updateInstructor(
    id: string,
    changes: { specialization?: string; academicDegree?: string; status?: InstructorStatus },
  ): Promise<void>;
  listInstructors(): Promise<InstructorRow[]>;
  getDepartment(id: string): Promise<DepartmentRef | null>;
  getUserDepartmentIds(userId: string): Promise<string[]>;
  setUserDepartment(userId: string, departmentId: string): Promise<void>;
  listUserIdsByDepartment(departmentId: string): Promise<string[]>;
  getSection(id: string): Promise<SectionRow | null>;
  getCourse(id: string): Promise<CourseRow | null>;
  getTerm(id: string): Promise<TermRow | null>;
  getCurrentTerm(todayAden: string): Promise<TermRow | null>;
  createAssignment(input: {
    instructorId: string;
    sectionId: string;
    assignmentType: string;
  }): Promise<AssignmentRow>;
  getAssignment(id: string): Promise<AssignmentRow | null>;
  setAssignmentStatus(id: string, status: "active" | "cancelled"): Promise<void>;
  listAssignmentsByInstructor(instructorId: string): Promise<AssignmentRow[]>;
  listAssignmentsBySection(sectionId: string): Promise<AssignmentRow[]>;
  writeAudit(input: AuditInput): Promise<void>;
}

// ---------------------------------------------------------------------------
// منطق الخدمة
// ---------------------------------------------------------------------------

function toStatus(raw: string): InstructorStatus {
  switch (raw) {
    case "active":
    case "leave":
    case "seconded":
    case "suspended":
    case "inactive":
      return raw;
    default:
      return "suspended";
  }
}

/** تاريخ اليوم بتوقيت عدن (UTC+3) بصيغة ISO. */
export function adenToday(now: Date): string {
  return new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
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
      academicDegree: row.academicDegree,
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

  async function eligibilityFor(
    profile: InstructorProfile,
    sectionId?: string,
    approval?: CrossDepartmentApproval,
  ): Promise<AssignmentEligibility> {
    const alerts: InstructorAlert[] = [];
    if (profile.status === "suspended") {
      alerts.push({ code: "SUSPENDED", message: "الدكتور موقوف — لا تُسند له مقررات جديدة" });
      return { instructorId: profile.id, eligible: false, alerts };
    }
    if (profile.status === "inactive") {
      alerts.push({ code: "INACTIVE", message: "الدكتور منتهي الخدمة — لا تُسند له مقررات جديدة" });
      return { instructorId: profile.id, eligible: false, alerts };
    }
    if (profile.status === "leave") {
      alerts.push({ code: "ON_LEAVE", message: "الدكتور في إجازة — إسناد مقرر له يحتاج انتباهًا" });
    }
    if (profile.status === "seconded") {
      alerts.push({ code: "SECONDED", message: "الدكتور منتدب — إسناد مقرر له يحتاج انتباهًا" });
    }
    if (sectionId) {
      const section = await repo.getSection(sectionId);
      if (!section) {
        throw notFound();
      }
      const assignments = await repo.listAssignmentsByInstructor(profile.id);
      if (assignments.some((a) => a.sectionId === sectionId && a.status === "active")) {
        alerts.push({ code: "ALREADY_ASSIGNED", message: "الدكتور مسند إلى هذه الشعبة أصلًا" });
        return { instructorId: profile.id, eligible: false, alerts };
      }
      const course = await repo.getCourse(section.courseId);
      const courseDepartmentId = course?.departmentId ?? null;
      if (
        courseDepartmentId !== null &&
        profile.department !== null &&
        courseDepartmentId !== profile.department.id
      ) {
        const hasApproval =
          approval !== undefined &&
          approval.approvedBy.trim().length > 0 &&
          approval.reference.trim().length > 0;
        if (!hasApproval) {
          alerts.push({
            code: "CROSS_DEPARTMENT",
            message: "إسناد مقرر من قسم مختلف مرفوض إلا باعتماد موثق",
          });
          return { instructorId: profile.id, eligible: false, alerts };
        }
      }
    }
    return { instructorId: profile.id, eligible: true, alerts };
  }

  async function coursesOf(instructorId: string): Promise<InstructorCourse[]> {
    const assignments = await repo.listAssignmentsByInstructor(instructorId);
    const currentTerm = await repo.getCurrentTerm(adenToday(now()));
    const courses: InstructorCourse[] = [];
    for (const assignment of assignments) {
      const section = await repo.getSection(assignment.sectionId);
      if (!section) continue;
      const course = await repo.getCourse(section.courseId);
      const term = await repo.getTerm(section.termId);
      if (!course || !term) continue;
      courses.push({
        assignmentId: assignment.id,
        courseId: course.id,
        courseCode: course.code,
        courseTitle: course.title,
        sectionId: section.id,
        sectionCode: section.sectionCode,
        termId: term.id,
        termName: term.name,
        termStartDate: term.startDate,
        status: assignment.status === "cancelled" ? "cancelled" : "active",
        isCurrentTerm: currentTerm !== null && term.id === currentTerm.id,
      });
    }
    return courses.sort((a, b) => {
      if (a.termStartDate !== b.termStartDate) return a.termStartDate < b.termStartDate ? 1 : -1;
      return (a.courseCode ?? "") < (b.courseCode ?? "") ? -1 : 1;
    });
  }

  return {
    /** إنشاء ملف دكتور: رقم وظيفي وبريد فريدان، ملف واحد لكل حساب، وقسم رئيس واحد. */
    async createInstructor(
      input: {
        fullName: string;
        employeeNumber: string;
        email: string;
        specialization: string;
        academicDegree: string;
        departmentId: string;
      },
      actorId: string,
    ): Promise<InstructorProfile> {
      requireFields(input as unknown as Record<string, unknown>, [
        "fullName",
        "employeeNumber",
        "email",
        "specialization",
        "academicDegree",
        "departmentId",
      ]);
      const email = input.email.trim().toLowerCase();
      if (!EMAIL_PATTERN.test(email)) {
        throw validationError([
          { field: "email", code: "INVALID", message: "صيغة البريد غير صحيحة" },
        ]);
      }
      const department = await repo.getDepartment(input.departmentId);
      if (!department) {
        throw validationError([
          { field: "departmentId", code: "NOT_FOUND", message: "القسم غير موجود" },
        ]);
      }
      if (await repo.findInstructorByEmployeeNumber(input.employeeNumber.trim())) {
        throw conflict("الرقم الوظيفي مستخدم لدكتور آخر");
      }
      let user = await repo.findUserByEmail(email);
      if (user && (await repo.findInstructorByUserId(user.id))) {
        throw conflict("لهذا الحساب ملف دكتور قائم — لا يُنشأ ملفان لحساب واحد");
      }
      if (!user) {
        user = await repo.createUser({ fullName: input.fullName.trim(), email });
      }
      const created = await repo.createInstructor({
        userId: user.id,
        employeeNumber: input.employeeNumber.trim(),
        specialization: input.specialization.trim(),
        academicDegree: input.academicDegree.trim(),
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
      changes: {
        fullName?: string;
        email?: string;
        specialization?: string;
        academicDegree?: string;
        employeeNumber?: string;
      },
      actorId: string,
    ): Promise<InstructorProfile> {
      const row = await mustGetInstructor(id);
      if (
        changes.employeeNumber !== undefined &&
        changes.employeeNumber.trim() !== row.employeeNumber
      ) {
        throw validationError([
          {
            field: "employeeNumber",
            code: "IMMUTABLE",
            message: "الرقم الوظيفي ثابت لا يتغير بعد الإنشاء",
          },
        ]);
      }
      const user = await repo.getUser(row.userId);
      if (!user) {
        throw internalError();
      }
      const auditChanges: AuditChangeInput[] = [];
      const userChanges: { fullName?: string; email?: string } = {};
      if (changes.fullName !== undefined && changes.fullName.trim() !== user.fullName) {
        userChanges.fullName = changes.fullName.trim();
        auditChanges.push({
          fieldName: "full_name",
          oldValue: user.fullName,
          newValue: userChanges.fullName,
        });
      }
      if (changes.email !== undefined) {
        const email = changes.email.trim().toLowerCase();
        if (!EMAIL_PATTERN.test(email)) {
          throw validationError([
            { field: "email", code: "INVALID", message: "صيغة البريد غير صحيحة" },
          ]);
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
      const instructorChanges: { specialization?: string; academicDegree?: string } = {};
      if (
        changes.specialization !== undefined &&
        changes.specialization.trim() !== (row.specialization ?? "")
      ) {
        instructorChanges.specialization = changes.specialization.trim();
        auditChanges.push({
          fieldName: "specialization",
          oldValue: row.specialization,
          newValue: instructorChanges.specialization,
        });
      }
      if (
        changes.academicDegree !== undefined &&
        changes.academicDegree.trim() !== (row.academicDegree ?? "")
      ) {
        instructorChanges.academicDegree = changes.academicDegree.trim();
        auditChanges.push({
          fieldName: "academic_degree",
          oldValue: row.academicDegree,
          newValue: instructorChanges.academicDegree,
        });
      }
      if (Object.keys(instructorChanges).length > 0) {
        await repo.updateInstructor(id, instructorChanges);
      }
      if (auditChanges.length > 0) {
        await repo.writeAudit({
          actorId,
          action: "instructor.updated",
          entityId: id,
          changes: auditChanges,
        });
      }
      return toProfile(await mustGetInstructor(id));
    },

    /**
     * بحث بالاسم أو الرقم الوظيفي أو التخصص، وتصفية بالقسم والحالة.
     * نطاق قسم اختياري يقيّد الاستعلامات الإدارية بقسم المنفّذ.
     */
    async searchInstructors(criteria: {
      name?: string;
      employeeNumber?: string;
      specialization?: string;
      departmentId?: string;
      status?: InstructorStatus;
      scopeDepartmentId?: string;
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
            (criteria.departmentId === undefined || p.department?.id === criteria.departmentId) &&
            (criteria.status === undefined || p.status === criteria.status) &&
            (criteria.scopeDepartmentId === undefined ||
              p.department?.id === criteria.scopeDepartmentId),
        )
        .slice(0, 50);
    },

    /** نقل الدكتور لقسم آخر: الإسنادات والتاريخ محفوظة، والنقل مسجل بسببه. */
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
        throw validationError([
          { field: "departmentId", code: "NOT_FOUND", message: "القسم غير موجود" },
        ]);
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

    /** ضبط الحالة الإدارية بسبب مسجل؛ إنهاء الخدمة (inactive) بدل الحذف. */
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

    /** استعلام بالمعرّف للخدمات المستهلكة: البيانات والحالة والقسم والمقررات. */
    async getInstructorById(
      id: string,
    ): Promise<InstructorProfile & { courses: InstructorCourse[] }> {
      const profile = await toProfile(await mustGetInstructor(id));
      return { ...profile, courses: await coursesOf(id) };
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
      return options.forAssignment ? profiles.filter((p) => p.status !== "inactive") : profiles;
    },

    /**
     * فحص أهلية الإسناد لمهام الجدولة: رفض للموقوف ومنتهي الخدمة
     * وللإسناد خارج القسم بلا اعتماد موثق وللإسناد المكرر، وتنبيه
     * للإجازة والانتداب.
     */
    async checkAssignmentEligibility(
      id: string,
      options: { sectionId?: string; crossDepartmentApproval?: CrossDepartmentApproval } = {},
    ): Promise<AssignmentEligibility> {
      const profile = await toProfile(await mustGetInstructor(id));
      return eligibilityFor(profile, options.sectionId, options.crossDepartmentApproval);
    },

    /** إسناد شعبة (بفصلها) إلى دكتور بعد فحص الأهلية، مع تسجيل الإسناد. */
    async assignSection(
      instructorId: string,
      sectionId: string,
      actorId: string,
      options: { assignmentType?: string; crossDepartmentApproval?: CrossDepartmentApproval } = {},
    ): Promise<InstructorCourse> {
      const profile = await toProfile(await mustGetInstructor(instructorId));
      const eligibility = await eligibilityFor(profile, sectionId, options.crossDepartmentApproval);
      if (!eligibility.eligible) {
        throw conflict(eligibility.alerts[0]?.message ?? "الدكتور غير مؤهل لهذا الإسناد");
      }
      const section = await repo.getSection(sectionId);
      if (!section) {
        throw notFound();
      }
      const assignment = await repo.createAssignment({
        instructorId,
        sectionId,
        assignmentType: options.assignmentType?.trim() || "primary",
      });
      const changes: AuditChangeInput[] = [
        { fieldName: "assignment_id", oldValue: null, newValue: assignment.id },
        { fieldName: "section_id", oldValue: null, newValue: sectionId },
        { fieldName: "course_id", oldValue: null, newValue: section.courseId },
        { fieldName: "term_id", oldValue: null, newValue: section.termId },
      ];
      if (options.crossDepartmentApproval) {
        changes.push({
          fieldName: "cross_department_approval",
          oldValue: null,
          newValue: `${options.crossDepartmentApproval.approvedBy}: ${options.crossDepartmentApproval.reference}`,
        });
      }
      for (const alert of eligibility.alerts) {
        changes.push({ fieldName: "alert", oldValue: null, newValue: alert.code });
      }
      await repo.writeAudit({
        actorId,
        action: "instructor.assigned",
        entityId: instructorId,
        changes,
      });
      const courses = await coursesOf(instructorId);
      const created = courses.find((c) => c.assignmentId === assignment.id);
      if (!created) {
        throw internalError();
      }
      return created;
    },

    /** إلغاء إسناد: يبقى في السجل التاريخي بحالة ملغي ولا يُمحى. */
    async cancelAssignment(assignmentId: string, reason: string, actorId: string): Promise<void> {
      requireFields({ reason } as Record<string, unknown>, ["reason"]);
      const assignment = await repo.getAssignment(assignmentId);
      if (!assignment) {
        throw notFound();
      }
      if (assignment.status === "cancelled") {
        throw conflict("الإسناد ملغي أصلًا");
      }
      await repo.setAssignmentStatus(assignmentId, "cancelled");
      await repo.writeAudit({
        actorId,
        action: "instructor.assignment_cancelled",
        entityId: assignment.instructorId,
        changes: [
          { fieldName: "assignment_id", oldValue: null, newValue: assignmentId },
          { fieldName: "section_id", oldValue: null, newValue: assignment.sectionId },
          { fieldName: "status", oldValue: "active", newValue: "cancelled" },
          { fieldName: "reason", oldValue: null, newValue: reason.trim() },
        ],
      });
    },

    /** نقل إسناد لشعبة أخرى: القديم يبقى ملغيًا في السجل والجديد نشط. */
    async transferAssignment(
      assignmentId: string,
      newSectionId: string,
      reason: string,
      actorId: string,
      options: { crossDepartmentApproval?: CrossDepartmentApproval } = {},
    ): Promise<InstructorCourse> {
      requireFields({ reason } as Record<string, unknown>, ["reason"]);
      const assignment = await repo.getAssignment(assignmentId);
      if (!assignment) {
        throw notFound();
      }
      if (assignment.status === "cancelled") {
        throw conflict("الإسناد ملغي أصلًا — لا يُنقل");
      }
      const profile = await toProfile(await mustGetInstructor(assignment.instructorId));
      const eligibility = await eligibilityFor(
        profile,
        newSectionId,
        options.crossDepartmentApproval,
      );
      if (!eligibility.eligible) {
        throw conflict(eligibility.alerts[0]?.message ?? "الدكتور غير مؤهل لهذا الإسناد");
      }
      await this.cancelAssignment(assignmentId, reason, actorId);
      const created = await this.assignSection(assignment.instructorId, newSectionId, actorId, {
        assignmentType: assignment.assignmentType ?? "primary",
        crossDepartmentApproval: options.crossDepartmentApproval,
      });
      await repo.writeAudit({
        actorId,
        action: "instructor.assignment_transferred",
        entityId: assignment.instructorId,
        changes: [
          { fieldName: "from_assignment_id", oldValue: null, newValue: assignmentId },
          { fieldName: "to_assignment_id", oldValue: null, newValue: created.assignmentId },
          { fieldName: "reason", oldValue: null, newValue: reason.trim() },
        ],
      });
      return created;
    },

    /** مقررات الدكتور الحالية والسابقة مرتبة بالفصل (الأحدث أولًا). */
    async listInstructorCourses(instructorId: string): Promise<InstructorCourse[]> {
      await mustGetInstructor(instructorId);
      return coursesOf(instructorId);
    },

    /** دكاترة شعبة المسندون نشطًا — الإسناد ظاهر لدى المقرر كما لدى الدكتور. */
    async listSectionInstructors(sectionId: string): Promise<InstructorProfile[]> {
      const section = await repo.getSection(sectionId);
      if (!section) {
        throw notFound();
      }
      const assignments = await repo.listAssignmentsBySection(sectionId);
      const profiles: InstructorProfile[] = [];
      for (const assignment of assignments) {
        if (assignment.status !== "active") continue;
        const row = await repo.getInstructor(assignment.instructorId);
        if (row) {
          profiles.push(await toProfile(row));
        }
      }
      return profiles;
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

const INSTRUCTOR_SELECT =
  "id, user_id, employee_number, specialization, academic_degree, academic_status";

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
      .select(INSTRUCTOR_SELECT)
      .eq("employee_number", employeeNumber)
      .maybeSingle();
    if (error) fail(error);
    return data ? mapInstructor(data) : null;
  },
  async findInstructorByUserId(userId) {
    const { data, error } = await getAdminClient()
      .from("instructors")
      .select(INSTRUCTOR_SELECT)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) fail(error);
    return data ? mapInstructor(data) : null;
  },
  async getInstructor(id) {
    const { data, error } = await getAdminClient()
      .from("instructors")
      .select(INSTRUCTOR_SELECT)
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
      academic_degree: input.academicDegree,
      academic_status: input.status,
    });
    if (error) fail(error);
    return {
      id,
      userId: input.userId,
      employeeNumber: input.employeeNumber,
      specialization: input.specialization,
      academicDegree: input.academicDegree,
      status: input.status,
    };
  },
  async updateInstructor(id, changes) {
    const patch: Record<string, string> = {};
    if (changes.specialization !== undefined) patch.specialization = changes.specialization;
    if (changes.academicDegree !== undefined) patch.academic_degree = changes.academicDegree;
    if (changes.status !== undefined) patch.academic_status = changes.status;
    const { error } = await getAdminClient().from("instructors").update(patch).eq("id", id);
    if (error) fail(error);
  },
  async listInstructors() {
    const { data, error } = await getAdminClient().from("instructors").select(INSTRUCTOR_SELECT);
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
  async getSection(id) {
    const { data, error } = await getAdminClient()
      .from("course_sections")
      .select("id, course_id, term_id, section_code")
      .eq("id", id)
      .maybeSingle();
    if (error) fail(error);
    return data
      ? {
          id: data.id,
          courseId: data.course_id,
          termId: data.term_id,
          sectionCode: data.section_code ?? null,
        }
      : null;
  },
  async getCourse(id) {
    const { data, error } = await getAdminClient()
      .from("courses")
      .select("id, course_code, title, department_id")
      .eq("id", id)
      .maybeSingle();
    if (error) fail(error);
    return data
      ? {
          id: data.id,
          code: data.course_code ?? null,
          title: data.title,
          departmentId: data.department_id ?? null,
        }
      : null;
  },
  async getTerm(id) {
    const { data, error } = await getAdminClient()
      .from("academic_terms")
      .select("id, name, start_date, end_date")
      .eq("id", id)
      .maybeSingle();
    if (error) fail(error);
    return data
      ? { id: data.id, name: data.name, startDate: data.start_date, endDate: data.end_date }
      : null;
  },
  async getCurrentTerm(todayAden) {
    const { data, error } = await getAdminClient()
      .from("academic_terms")
      .select("id, name, start_date, end_date")
      .order("start_date", { ascending: false });
    if (error) fail(error);
    const terms = (data ?? []) as Array<{
      id: string;
      name: string;
      start_date: string;
      end_date: string;
    }>;
    const containing = terms.find((t) => t.start_date <= todayAden && todayAden <= t.end_date);
    const picked = containing ?? terms.find((t) => t.start_date <= todayAden);
    return picked
      ? { id: picked.id, name: picked.name, startDate: picked.start_date, endDate: picked.end_date }
      : null;
  },
  async createAssignment(input) {
    const id = crypto.randomUUID();
    const { error } = await getAdminClient().from("instructor_assignments").insert({
      id,
      instructor_id: input.instructorId,
      section_id: input.sectionId,
      assignment_type: input.assignmentType,
      status: "active",
    });
    if (error) fail(error);
    return {
      id,
      instructorId: input.instructorId,
      sectionId: input.sectionId,
      assignmentType: input.assignmentType,
      status: "active",
    };
  },
  async getAssignment(id) {
    const { data, error } = await getAdminClient()
      .from("instructor_assignments")
      .select("id, instructor_id, section_id, assignment_type, status")
      .eq("id", id)
      .maybeSingle();
    if (error) fail(error);
    return data ? mapAssignment(data) : null;
  },
  async setAssignmentStatus(id, status) {
    const { error } = await getAdminClient()
      .from("instructor_assignments")
      .update({ status })
      .eq("id", id);
    if (error) fail(error);
  },
  async listAssignmentsByInstructor(instructorId) {
    const { data, error } = await getAdminClient()
      .from("instructor_assignments")
      .select("id, instructor_id, section_id, assignment_type, status")
      .eq("instructor_id", instructorId);
    if (error) fail(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map(mapAssignment);
  },
  async listAssignmentsBySection(sectionId) {
    const { data, error } = await getAdminClient()
      .from("instructor_assignments")
      .select("id, instructor_id, section_id, assignment_type, status")
      .eq("section_id", sectionId);
    if (error) fail(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map(mapAssignment);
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
};

function mapInstructor(row: Record<string, unknown>): InstructorRow {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    employeeNumber: String(row.employee_number),
    specialization: (row.specialization as string | null) ?? null,
    academicDegree: (row.academic_degree as string | null) ?? null,
    status: String(row.academic_status),
  };
}

function mapAssignment(row: Record<string, unknown>): AssignmentRow {
  return {
    id: String(row.id),
    instructorId: String(row.instructor_id),
    sectionId: String(row.section_id),
    assignmentType: (row.assignment_type as string | null) ?? null,
    status: String(row.status ?? "active"),
  };
}

/** خدمة الدكاترة الجاهزة للخدمات المستهلكة (مستودع Supabase). */
export const instructorService: InstructorService = createInstructorService(
  supabaseInstructorRepository,
);

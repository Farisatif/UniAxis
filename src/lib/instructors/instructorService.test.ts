import { describe, expect, it } from "vitest";
import {
  createInstructorService,
  type AssignmentRow,
  type AuditChangeInput,
  type InstructorRepository,
  type InstructorRow,
  type UserRow,
} from "./instructorService";

interface AuditEntry {
  id: string;
  actorId: string | null;
  action: string;
  occurredAt: string;
  changes: AuditChangeInput[];
}

/**
 * اختبارات خدمة الدكاترة — مربوطة بمعايير قبول المهمة وحسمات المدير
 * (21 ديسمبر 2026): منع التكرار، حفظ التاريخ عند النقل، إسناد
 * المقررات بفصل وشعبة مع إلغاء ونقل بسجل لا يُمحى، رفض إسناد
 * الموقوف ومنتهي الخدمة وخارج القسم بلا اعتماد موثق، تنبيه الإجازة
 * والانتداب، وقوائم الإسناد. المستودع ذاكرة داخلية — لا قاعدة حقيقية.
 */

const NOW = new Date("2026-12-21T07:00:00.000Z"); // الاثنين 10:00 بتوقيت عدن

function makeRepo(): InstructorRepository & {
  audits: AuditEntry[];
  assignments: Map<string, AssignmentRow>;
} {
  const users = new Map<string, UserRow>();
  const instructors = new Map<string, InstructorRow>();
  const userDepartments = new Map<string, string[]>();
  const assignments = new Map<string, AssignmentRow>();
  const audits: AuditEntry[] = [];
  let seq = 0;
  const nextId = (prefix: string) => `${prefix}-${++seq}`;

  const departments = new Map([
    ["dept-it", { id: "dept-it", code: "IT", name: "تقنية المعلومات" }],
    ["dept-is", { id: "dept-is", code: "IS", name: "نظم المعلومات" }],
  ]);
  const sections = new Map([
    ["sec-1", { id: "sec-1", courseId: "course-1", termId: "term-1", sectionCode: "01" }],
    ["sec-2", { id: "sec-2", courseId: "course-1", termId: "term-1", sectionCode: "02" }],
    ["sec-is", { id: "sec-is", courseId: "course-2", termId: "term-1", sectionCode: "01" }],
    ["sec-old", { id: "sec-old", courseId: "course-1", termId: "term-0", sectionCode: "01" }],
  ]);
  const courses = new Map([
    ["course-1", { id: "course-1", code: "CS101", title: "برمجة 1", departmentId: "dept-it" }],
    [
      "course-2",
      { id: "course-2", code: "IS101", title: "نظم معلومات إدارية", departmentId: "dept-is" },
    ],
  ]);
  const terms = new Map([
    [
      "term-1",
      { id: "term-1", name: "الفصل الأول 2026", startDate: "2026-09-01", endDate: "2027-01-31" },
    ],
    [
      "term-0",
      { id: "term-0", name: "الفصل الثاني 2025", startDate: "2026-02-01", endDate: "2026-06-30" },
    ],
  ]);

  return {
    audits,
    assignments,
    async findUserByEmail(email) {
      return [...users.values()].find((u) => u.email === email) ?? null;
    },
    async getUser(id) {
      return users.get(id) ?? null;
    },
    async createUser(input) {
      const user: UserRow = {
        id: nextId("user"),
        fullName: input.fullName,
        email: input.email,
        status: "pending",
      };
      users.set(user.id, user);
      return user;
    },
    async updateUser(id, changes) {
      const user = users.get(id);
      if (user) Object.assign(user, changes);
    },
    async findInstructorByEmployeeNumber(employeeNumber) {
      return [...instructors.values()].find((i) => i.employeeNumber === employeeNumber) ?? null;
    },
    async findInstructorByUserId(userId) {
      return [...instructors.values()].find((i) => i.userId === userId) ?? null;
    },
    async getInstructor(id) {
      return instructors.get(id) ?? null;
    },
    async createInstructor(input) {
      const row: InstructorRow = {
        id: nextId("instructor"),
        userId: input.userId,
        employeeNumber: input.employeeNumber,
        specialization: input.specialization,
        academicDegree: input.academicDegree,
        status: input.status,
      };
      instructors.set(row.id, row);
      return row;
    },
    async updateInstructor(id, changes) {
      const row = instructors.get(id);
      if (!row) return;
      if (changes.specialization !== undefined) row.specialization = changes.specialization;
      if (changes.academicDegree !== undefined) row.academicDegree = changes.academicDegree;
      if (changes.status !== undefined) row.status = changes.status;
    },
    async listInstructors() {
      return [...instructors.values()];
    },
    async getDepartment(id) {
      return departments.get(id) ?? null;
    },
    async getUserDepartmentIds(userId) {
      return userDepartments.get(userId) ?? [];
    },
    async setUserDepartment(userId, departmentId) {
      userDepartments.set(userId, [departmentId]);
    },
    async listUserIdsByDepartment(departmentId) {
      return [...userDepartments.entries()]
        .filter(([, ids]) => ids.includes(departmentId))
        .map(([userId]) => userId);
    },
    async getSection(id) {
      return sections.get(id) ?? null;
    },
    async getCourse(id) {
      return courses.get(id) ?? null;
    },
    async getTerm(id) {
      return terms.get(id) ?? null;
    },
    async getCurrentTerm(todayAden) {
      return (
        [...terms.values()].find((t) => t.startDate <= todayAden && todayAden <= t.endDate) ?? null
      );
    },
    async createAssignment(input) {
      const row: AssignmentRow = {
        id: nextId("assignment"),
        instructorId: input.instructorId,
        sectionId: input.sectionId,
        assignmentType: input.assignmentType,
        status: "active",
      };
      assignments.set(row.id, row);
      return row;
    },
    async getAssignment(id) {
      return assignments.get(id) ?? null;
    },
    async setAssignmentStatus(id, status) {
      const row = assignments.get(id);
      if (row) row.status = status;
    },
    async listAssignmentsByInstructor(instructorId) {
      return [...assignments.values()].filter((a) => a.instructorId === instructorId);
    },
    async listAssignmentsBySection(sectionId) {
      return [...assignments.values()].filter((a) => a.sectionId === sectionId);
    },
    async writeAudit(input) {
      audits.push({
        id: nextId("audit"),
        actorId: input.actorId,
        action: input.action,
        occurredAt: NOW.toISOString(),
        changes: input.changes,
      });
    },
  };
}

function makeService() {
  const repo = makeRepo();
  const service = createInstructorService(repo, { now: () => NOW });
  return { repo, service };
}

const ACTOR = "admin-1";
const BASE_INPUT = {
  fullName: "د. سالم الحداد",
  employeeNumber: "EMP-100",
  email: "salem@uniaxis.edu.ye",
  specialization: "قواعد البيانات",
  academicDegree: "دكتوراه",
  departmentId: "dept-it",
};

describe("خدمة الدكاترة — إنشاء الملف ومنع التكرار", () => {
  it("إنشاء دكتور: ملف كامل بتخصصه ودرجته وقسمه وحالته على رأس العمل", async () => {
    const { repo, service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    expect(profile.employeeNumber).toBe("EMP-100");
    expect(profile.academicDegree).toBe("دكتوراه");
    expect(profile.status).toBe("active");
    expect(profile.department?.id).toBe("dept-it");
    expect(repo.audits.some((a) => a.action === "instructor.created" && a.actorId === ACTOR)).toBe(
      true,
    );
  });

  it("رقم وظيفي مكرر يُرفض", async () => {
    const { service } = makeService();
    await service.createInstructor(BASE_INPUT, ACTOR);
    await expect(
      service.createInstructor({ ...BASE_INPUT, email: "other@uniaxis.edu.ye" }, ACTOR),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("ملف ثانٍ لنفس الحساب (نفس البريد) يُرفض", async () => {
    const { service } = makeService();
    await service.createInstructor(BASE_INPUT, ACTOR);
    await expect(
      service.createInstructor({ ...BASE_INPUT, employeeNumber: "EMP-200" }, ACTOR),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("الرقم الوظيفي ثابت: محاولة تغييره تُرفض", async () => {
    const { service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    await expect(
      service.updateInstructor(profile.id, { employeeNumber: "EMP-999" }, ACTOR),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("تعديل جوهري ينعكس فورًا ويُسجَّل بقيمتيه القديمة والجديدة", async () => {
    const { repo, service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    await service.updateInstructor(profile.id, { academicDegree: "أستاذ مشارك" }, ACTOR);
    const fetched = await service.getInstructorById(profile.id);
    expect(fetched.academicDegree).toBe("أستاذ مشارك");
    const entry = repo.audits.find((a) => a.action === "instructor.updated");
    expect(entry?.changes).toContainEqual({
      fieldName: "academic_degree",
      oldValue: "دكتوراه",
      newValue: "أستاذ مشارك",
    });
  });
});

describe("خدمة الدكاترة — البحث والقسم والحالة", () => {
  it("بحث بالاسم والرقم والتخصص والحالة والقسم مع نطاق مقيد", async () => {
    const { service } = makeService();
    const salem = await service.createInstructor(BASE_INPUT, ACTOR);
    await service.createInstructor(
      {
        ...BASE_INPUT,
        fullName: "د. منى الشريف",
        employeeNumber: "EMP-101",
        email: "mona@uniaxis.edu.ye",
        specialization: "الشبكات",
        departmentId: "dept-is",
      },
      ACTOR,
    );
    await service.setInstructorStatus(salem.id, "leave", "إجازة سنوية", ACTOR);
    expect(await service.searchInstructors({ name: "سالم" })).toHaveLength(1);
    expect(await service.searchInstructors({ employeeNumber: "emp-101" })).toHaveLength(1);
    expect(await service.searchInstructors({ specialization: "شبكات" })).toHaveLength(1);
    expect(await service.searchInstructors({ status: "leave" })).toHaveLength(1);
    expect(await service.searchInstructors({ departmentId: "dept-is" })).toHaveLength(1);
    expect(await service.searchInstructors({ scopeDepartmentId: "dept-it" })).toHaveLength(1);
  });

  it("تغيير الحالة بلا سبب يُرفض، وإنهاء الخدمة inactive بسبب مسجل", async () => {
    const { repo, service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    await expect(
      service.setInstructorStatus(profile.id, "inactive", "  ", ACTOR),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const ended = await service.setInstructorStatus(
      profile.id,
      "inactive",
      "انتهاء التعاقد",
      ACTOR,
    );
    expect(ended.status).toBe("inactive");
    const entry = repo.audits.find((a) => a.action === "instructor.status_changed");
    expect(entry?.changes).toContainEqual({
      fieldName: "reason",
      oldValue: null,
      newValue: "انتهاء التعاقد",
    });
  });

  it("قوائم الإسناد تستبعد منتهي الخدمة والتقارير تعرضهم", async () => {
    const { service } = makeService();
    const staying = await service.createInstructor(BASE_INPUT, ACTOR);
    const leaving = await service.createInstructor(
      {
        ...BASE_INPUT,
        fullName: "د. خالد عمر",
        employeeNumber: "EMP-102",
        email: "khaled@uniaxis.edu.ye",
      },
      ACTOR,
    );
    await service.setInstructorStatus(leaving.id, "inactive", "تقاعد", ACTOR);
    const forAssignment = await service.listDepartmentInstructors("dept-it", {
      forAssignment: true,
    });
    expect(forAssignment.map((p) => p.id)).toEqual([staying.id]);
    expect(await service.listDepartmentInstructors("dept-it")).toHaveLength(2);
  });
});

describe("خدمة الدكاترة — إسناد المقررات", () => {
  it("إسناد شعبة: يظهر لدى الدكتور ولدى الشعبة معًا", async () => {
    const { service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    const assigned = await service.assignSection(profile.id, "sec-1", ACTOR);
    expect(assigned.courseCode).toBe("CS101");
    expect(assigned.isCurrentTerm).toBe(true);
    const courses = await service.listInstructorCourses(profile.id);
    expect(courses).toHaveLength(1);
    const sectionDoctors = await service.listSectionInstructors("sec-1");
    expect(sectionDoctors.map((p) => p.id)).toEqual([profile.id]);
  });

  it("إسناد مكرر لنفس الشعبة يُرفض", async () => {
    const { service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    await service.assignSection(profile.id, "sec-1", ACTOR);
    await expect(service.assignSection(profile.id, "sec-1", ACTOR)).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("موقوف ومنتهي الخدمة: الإسناد مرفوض؛ إجازة ومنتدب: تنبيه بلا رفض", async () => {
    const { service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);

    await service.setInstructorStatus(profile.id, "suspended", "تحقيق إداري", ACTOR);
    await expect(service.assignSection(profile.id, "sec-1", ACTOR)).rejects.toMatchObject({
      code: "CONFLICT",
    });

    await service.setInstructorStatus(profile.id, "inactive", "انتهاء التعاقد", ACTOR);
    const inactive = await service.checkAssignmentEligibility(profile.id, { sectionId: "sec-1" });
    expect(inactive.eligible).toBe(false);
    expect(inactive.alerts[0].code).toBe("INACTIVE");

    await service.setInstructorStatus(profile.id, "leave", "إجازة مرضية", ACTOR);
    const onLeave = await service.checkAssignmentEligibility(profile.id, { sectionId: "sec-1" });
    expect(onLeave.eligible).toBe(true);
    expect(onLeave.alerts.some((a) => a.code === "ON_LEAVE")).toBe(true);

    await service.setInstructorStatus(profile.id, "seconded", "انتداب خارجي", ACTOR);
    const seconded = await service.checkAssignmentEligibility(profile.id, { sectionId: "sec-1" });
    expect(seconded.eligible).toBe(true);
    expect(seconded.alerts.some((a) => a.code === "SECONDED")).toBe(true);
  });

  it("إسناد خارج القسم: مرفوض بلا اعتماد موثق ومسموح باعتماد مسجل", async () => {
    const { repo, service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    await expect(service.assignSection(profile.id, "sec-is", ACTOR)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    const assigned = await service.assignSection(profile.id, "sec-is", ACTOR, {
      crossDepartmentApproval: { approvedBy: "رئيس قسم نظم المعلومات", reference: "قرار 12" },
    });
    expect(assigned.courseCode).toBe("IS101");
    const entry = repo.audits.find((a) => a.action === "instructor.assigned");
    expect(entry?.changes.some((c) => c.fieldName === "cross_department_approval")).toBe(true);
  });

  it("إلغاء إسناد: يبقى في السجل التاريخي ولا يُمحى", async () => {
    const { repo, service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    const assigned = await service.assignSection(profile.id, "sec-1", ACTOR);
    await service.cancelAssignment(assigned.assignmentId, "تعديل الجدول", ACTOR);
    const courses = await service.listInstructorCourses(profile.id);
    expect(courses).toHaveLength(1);
    expect(courses[0].status).toBe("cancelled");
    expect(await service.listSectionInstructors("sec-1")).toHaveLength(0);
    expect(repo.audits.some((a) => a.action === "instructor.assignment_cancelled")).toBe(true);
  });

  it("نقل إسناد: القديم ملغي في السجل والجديد نشط", async () => {
    const { service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    const assigned = await service.assignSection(profile.id, "sec-1", ACTOR);
    const moved = await service.transferAssignment(
      assigned.assignmentId,
      "sec-2",
      "موازنة الشعب",
      ACTOR,
    );
    expect(moved.sectionId).toBe("sec-2");
    expect(moved.status).toBe("active");
    const courses = await service.listInstructorCourses(profile.id);
    expect(courses).toHaveLength(2);
    expect(courses.filter((c) => c.status === "cancelled")).toHaveLength(1);
  });

  it("مقررات الدكتور مرتبة بالفصل: الحالي قبل السابق", async () => {
    const { service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    await service.assignSection(profile.id, "sec-old", ACTOR);
    await service.assignSection(profile.id, "sec-1", ACTOR);
    const courses = await service.listInstructorCourses(profile.id);
    expect(courses.map((c) => c.termId)).toEqual(["term-1", "term-0"]);
    expect(courses[0].isCurrentTerm).toBe(true);
    expect(courses[1].isCurrentTerm).toBe(false);
  });

  it("نقل الدكتور لقسم آخر يحفظ إسناداته التاريخية", async () => {
    const { service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    await service.assignSection(profile.id, "sec-1", ACTOR);
    await service.transferDepartment(profile.id, "dept-is", "إعادة توزيع", ACTOR);
    const courses = await service.listInstructorCourses(profile.id);
    expect(courses).toHaveLength(1);
    expect(courses[0].status).toBe("active");
    const fetched = await service.getInstructorById(profile.id);
    expect(fetched.department?.id).toBe("dept-is");
  });
});

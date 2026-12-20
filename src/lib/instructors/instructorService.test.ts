import { describe, expect, it } from "vitest";
import {
  createInstructorService,
  type AuditEntry,
  type InstructorRepository,
  type InstructorRow,
  type UserRow,
} from "./instructorService";

/**
 * اختبارات خدمة الدكاترة — مربوطة بسيناريوهات القبول في المهمة (§3.5)
 * ومعايير قبولها (§5): رفض المكرر، حفظ التاريخ عند النقل، منع إسناد
 * الموقوف ومنتهي الخدمة، تنبيه تجاوز العبء، قوائم الإسناد، وانعكاس
 * التعديل فورًا. المستودع ذاكرة داخلية — لا قاعدة حقيقية.
 */

const NOW = new Date("2026-12-21T07:00:00.000Z"); // الاثنين 10:00 بتوقيت عدن

function makeRepo(): InstructorRepository & {
  users: Map<string, UserRow>;
  instructors: Map<string, InstructorRow>;
  audits: AuditEntry[];
  seedTeaching: (instructorId: string) => void;
} {
  const users = new Map<string, UserRow>();
  const instructors = new Map<string, InstructorRow>();
  const userDepartments = new Map<string, string[]>();
  const audits: AuditEntry[] = [];
  let seq = 0;
  const nextId = (prefix: string) => `${prefix}-${++seq}`;

  const departments = new Map([
    ["dept-it", { id: "dept-it", code: "IT", name: "تقنية المعلومات" }],
    ["dept-is", { id: "dept-is", code: "IS", name: "نظم المعلومات" }],
  ]);
  const sections = [
    { id: "sec-1", courseId: "course-1", termId: "term-1", sectionCode: "01" },
    { id: "sec-2", courseId: "course-1", termId: "term-1", sectionCode: "02" },
    { id: "sec-old", courseId: "course-1", termId: "term-0", sectionCode: "01" },
  ];
  const courses = [{ id: "course-1", code: "CS101", name: "برمجة 1" }];
  const assignments = new Map<string, Array<{ sectionId: string }>>();
  const enrollments = [
    { sectionId: "sec-1", status: "enrolled" },
    { sectionId: "sec-1", status: "enrolled" },
    { sectionId: "sec-1", status: "enrolled" },
    { sectionId: "sec-1", status: "withdrawn" },
    { sectionId: "sec-2", status: "enrolled" },
  ];
  const lectures = new Map<string, Array<{ startsAt: string; endsAt: string; sectionId: string }>>();
  const settings = new Map<string, unknown>([["department:dept-it:instructors.max_weekly_hours", 4]]);

  return {
    users,
    instructors,
    audits,
    async findUserByEmail(email) {
      return [...users.values()].find((u) => u.email === email) ?? null;
    },
    async getUser(id) {
      return users.get(id) ?? null;
    },
    async createUser(input) {
      const user: UserRow = { id: nextId("user"), fullName: input.fullName, email: input.email, status: "pending" };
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
        status: input.status,
      };
      instructors.set(row.id, row);
      return row;
    },
    async updateInstructor(id, changes) {
      const row = instructors.get(id);
      if (!row) return;
      if (changes.specialization !== undefined) row.specialization = changes.specialization;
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
    async getCurrentTerm(todayAden) {
      return todayAden >= "2026-09-01" && todayAden <= "2027-01-31" ? { id: "term-1" } : null;
    },
    async listAssignments(instructorId) {
      return assignments.get(instructorId) ?? [];
    },
    async listSections(ids) {
      return sections.filter((s) => ids.includes(s.id));
    },
    async listCourses(ids) {
      return courses.filter((c) => ids.includes(c.id));
    },
    async countEnrolledStudents(sectionIds) {
      const counts = new Map<string, number>();
      for (const e of enrollments) {
        if (sectionIds.includes(e.sectionId) && e.status === "enrolled") {
          counts.set(e.sectionId, (counts.get(e.sectionId) ?? 0) + 1);
        }
      }
      return counts;
    },
    async listLectures(instructorId, fromIso, toIso) {
      return (lectures.get(instructorId) ?? []).filter(
        (l) => l.startsAt >= fromIso && l.startsAt < toIso,
      );
    },
    async getSetting(key, scopeType, scopeId) {
      return settings.get(`${scopeType}:${scopeId ?? ""}:${key}`) ?? null;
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
    async listAudit(entityId, actions) {
      void entityId;
      return audits.filter((a) => actions.includes(a.action));
    },
    seedTeaching(instructorId: string) {
      assignments.set(instructorId, [
        { sectionId: "sec-1" },
        { sectionId: "sec-2" },
        { sectionId: "sec-old" },
      ]);
      lectures.set(instructorId, [
        // الاثنين 08:00–10:00 عدن (2 ساعة) والأربعاء 10:00–13:00 عدن (3 ساعات) = 5 ساعات أسبوعيًا
        { startsAt: "2026-12-21T05:00:00.000Z", endsAt: "2026-12-21T07:00:00.000Z", sectionId: "sec-1" },
        { startsAt: "2026-12-23T07:00:00.000Z", endsAt: "2026-12-23T10:00:00.000Z", sectionId: "sec-2" },
        // محاضرة فصل سابق (خارج الفصل الحالي) لا تدخل في عبء الفصل الحالي
        { startsAt: "2026-12-22T05:00:00.000Z", endsAt: "2026-12-22T09:00:00.000Z", sectionId: "sec-old" },
      ]);
    },
  } as InstructorRepository & {
    users: Map<string, UserRow>;
    instructors: Map<string, InstructorRow>;
    audits: AuditEntry[];
    seedTeaching: (instructorId: string) => void;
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
  departmentId: "dept-it",
};

describe("خدمة الدكاترة — إنشاء الملف ومنع التكرار", () => {
  it("إنشاء دكتور: ملف كامل بقسمه وحالته فعّال وسجل إنشاء", async () => {
    const { repo, service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    expect(profile.employeeNumber).toBe("EMP-100");
    expect(profile.status).toBe("active");
    expect(profile.department?.id).toBe("dept-it");
    expect(profile.specialization).toBe("قواعد البيانات");
    expect(repo.audits.some((a) => a.action === "instructor.created" && a.actorId === ACTOR)).toBe(true);
  });

  it("رقم وظيفي مكرر يُرفض (سيناريو القبول)", async () => {
    const { service } = makeService();
    await service.createInstructor(BASE_INPUT, ACTOR);
    await expect(
      service.createInstructor({ ...BASE_INPUT, email: "other@uniaxis.edu.ye" }, ACTOR),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("بريد رسمي مكرر يُرفض", async () => {
    const { service } = makeService();
    await service.createInstructor(BASE_INPUT, ACTOR);
    await expect(
      service.createInstructor({ ...BASE_INPUT, employeeNumber: "EMP-200" }, ACTOR),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("قسم غير موجود يُرفض تحققًا", async () => {
    const { service } = makeService();
    await expect(
      service.createInstructor({ ...BASE_INPUT, departmentId: "dept-x" }, ACTOR),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });
});

describe("خدمة الدكاترة — التعديل والبحث", () => {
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
    const updated = await service.updateInstructor(
      profile.id,
      { specialization: "الذكاء الاصطناعي" },
      ACTOR,
    );
    expect(updated.specialization).toBe("الذكاء الاصطناعي");
    const fetched = await service.getInstructorById(profile.id);
    expect(fetched.specialization).toBe("الذكاء الاصطناعي");
    const entry = repo.audits.find((a) => a.action === "instructor.updated");
    expect(entry?.changes).toContainEqual({
      fieldName: "specialization",
      oldValue: "قواعد البيانات",
      newValue: "الذكاء الاصطناعي",
    });
  });

  it("بحث بالاسم والرقم والتخصص والقسم", async () => {
    const { service } = makeService();
    await service.createInstructor(BASE_INPUT, ACTOR);
    await service.createInstructor(
      { ...BASE_INPUT, fullName: "د. منى الشريف", employeeNumber: "EMP-101", email: "mona@uniaxis.edu.ye", specialization: "الشبكات", departmentId: "dept-is" },
      ACTOR,
    );
    expect(await service.searchInstructors({ name: "سالم" })).toHaveLength(1);
    expect(await service.searchInstructors({ employeeNumber: "emp-101" })).toHaveLength(1);
    expect(await service.searchInstructors({ specialization: "شبكات" })).toHaveLength(1);
    expect(await service.searchInstructors({ departmentId: "dept-it" })).toHaveLength(1);
    expect(await service.searchInstructors({})).toHaveLength(2);
  });
});

describe("خدمة الدكاترة — النقل والحالة", () => {
  it("نقل لقسم آخر يحفظ العبء التاريخي ويُسجَّل بسببه ومنفّذه", async () => {
    const { repo, service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    repo.seedTeaching(profile.id);
    const before = await service.getTeachingLoad(profile.id);
    expect(before.courses).toHaveLength(1);
    const moved = await service.transferDepartment(profile.id, "dept-is", "إعادة توزيع الأعباء", ACTOR);
    expect(moved.department?.id).toBe("dept-is");
    const after = await service.getTeachingLoad(profile.id);
    expect(after.courses).toEqual(before.courses);
    const entry = repo.audits.find((a) => a.action === "instructor.department_transferred");
    expect(entry?.actorId).toBe(ACTOR);
    expect(entry?.changes).toContainEqual({ fieldName: "reason", oldValue: null, newValue: "إعادة توزيع الأعباء" });
  });

  it("تغيير الحالة بلا سبب يُرفض، وبسبب يُسجَّل", async () => {
    const { repo, service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    await expect(service.setInstructorStatus(profile.id, "leave", "  ", ACTOR)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const onLeave = await service.setInstructorStatus(profile.id, "leave", "إجازة سنوية", ACTOR);
    expect(onLeave.status).toBe("leave");
    expect(repo.audits.some((a) => a.action === "instructor.status_changed")).toBe(true);
  });
});

describe("خدمة الدكاترة — العبء والأهلية والتنبيهات", () => {
  it("العبء: مقررات الفصل الحالي وشعبها وطلابها وساعات الأسبوع", async () => {
    const { repo, service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    repo.seedTeaching(profile.id);
    const load = await service.getTeachingLoad(profile.id);
    expect(load.termId).toBe("term-1");
    expect(load.courses).toHaveLength(1);
    expect(load.courses[0].sections).toHaveLength(2);
    expect(load.courses[0].students).toBe(4);
    expect(load.weeklyHours).toBe(5);
    expect(load.maxWeeklyHours).toBe(4);
    expect(load.alerts.some((a) => a.code === "LOAD_EXCEEDED")).toBe(true);
  });

  it("موقوف ومنتهي الخدمة: أهلية مرفوضة؛ إجازة: تنبيه بلا رفض", async () => {
    const { service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);

    await service.setInstructorStatus(profile.id, "suspended", "تحقيق إداري", ACTOR);
    const suspended = await service.checkAssignmentEligibility(profile.id);
    expect(suspended.eligible).toBe(false);
    expect(suspended.alerts[0].code).toBe("SUSPENDED");

    await service.setInstructorStatus(profile.id, "terminated", "انتهاء التعاقد", ACTOR);
    const terminated = await service.checkAssignmentEligibility(profile.id);
    expect(terminated.eligible).toBe(false);
    expect(terminated.alerts[0].code).toBe("TERMINATED");

    await service.setInstructorStatus(profile.id, "leave", "إجازة مرضية", ACTOR);
    const onLeave = await service.checkAssignmentEligibility(profile.id);
    expect(onLeave.eligible).toBe(true);
    expect(onLeave.alerts.some((a) => a.code === "ON_LEAVE")).toBe(true);
  });

  it("قوائم الإسناد تستبعد منتهي الخدمة والتقارير تعرضهم", async () => {
    const { service } = makeService();
    const staying = await service.createInstructor(BASE_INPUT, ACTOR);
    const leaving = await service.createInstructor(
      { ...BASE_INPUT, fullName: "د. خالد عمر", employeeNumber: "EMP-102", email: "khaled@uniaxis.edu.ye" },
      ACTOR,
    );
    await service.setInstructorStatus(leaving.id, "terminated", "تقاعد", ACTOR);
    const forAssignment = await service.listDepartmentInstructors("dept-it", { forAssignment: true });
    expect(forAssignment.map((p) => p.id)).toEqual([staying.id]);
    const archive = await service.listDepartmentInstructors("dept-it");
    expect(archive).toHaveLength(2);
  });
});

describe("خدمة الدكاترة — العبء المزروع والأنشطة", () => {
  it("إسناد إضافي يتجاوز الحد يُظهر تنبيه LOAD_WOULD_EXCEED دون رفض", async () => {
    const { repo, service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    repo.seedTeaching(profile.id);
    const eligibility = await service.checkAssignmentEligibility(profile.id, 1);
    expect(eligibility.eligible).toBe(true);
    expect(eligibility.alerts.some((a) => a.code === "LOAD_EXCEEDED")).toBe(true);
  });

  it("تسجيل نشاط إشرافي وعرضه في الملف", async () => {
    const { service } = makeService();
    const profile = await service.createInstructor(BASE_INPUT, ACTOR);
    await service.recordActivity(
      profile.id,
      { type: "research_supervision", title: "إشراف على مشروع تخرج", details: "فريقان" },
      ACTOR,
    );
    const activities = await service.listActivities(profile.id);
    expect(activities).toHaveLength(1);
    expect(activities[0].type).toBe("research_supervision");
    expect(activities[0].title).toBe("إشراف على مشروع تخرج");
    expect(activities[0].recordedBy).toBe(ACTOR);
  });
});

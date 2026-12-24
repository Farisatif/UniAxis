import { describe, expect, it } from "vitest";
import {
  createCourseService,
  type AuditEntry,
  type CourseRepository,
  type CourseRow,
} from "./courseService";

/**
 * اختبارات خدمات المقررات — مربوطة بسيناريوهات القبول في المهمة
 * (§3.5) ومعايير قبولها (§5). المستودع ذاكرة داخلية — لا قاعدة حقيقية.
 */

function makeRepo(): CourseRepository & {
  audits: AuditEntry[];
  courses: Map<string, CourseRow>;
  sections: Map<string, { courseId: string; sectionCode: string; termId: string; status: string }>;
  prerequisites: Map<string, string[]>;
  serviceDepts: Map<string, { departmentId: string; approvalRef: string | null }[]>;
} {
  const departments = new Map([
    ["dept-it", { id: "dept-it", code: "IT", name: "تقنية المعلومات", status: "active" }],
    ["dept-is", { id: "dept-is", code: "IS", name: "نظم المعلومات", status: "active" }],
    ["dept-old", { id: "dept-old", code: "OLD", name: "قسم معطّل", status: "inactive" }],
  ]);
  const courses = new Map<string, CourseRow>();
  const sections = new Map<
    string,
    { courseId: string; sectionCode: string; termId: string; status: string }
  >();
  const prerequisites = new Map<string, string[]>();
  const serviceDepts = new Map<string, { departmentId: string; approvalRef: string | null }[]>();
  const audits: AuditEntry[] = [];
  let seq = 0;

  return {
    audits,
    courses,
    sections,
    prerequisites,
    serviceDepts,
    async getDepartment(id) {
      return departments.get(id) ?? null;
    },
    async getCourse(id) {
      return courses.get(id) ?? null;
    },
    async getCourseByCode(code) {
      for (const c of courses.values()) {
        if (c.courseCode === code) return c;
      }
      return null;
    },
    async listCourses() {
      return [...courses.values()];
    },
    async insertCourse(row) {
      const id = `course-${++seq}`;
      courses.set(id, { ...row, id });
      return id;
    },
    async updateCourse(id, patch) {
      const course = courses.get(id);
      if (course) courses.set(id, { ...course, ...patch });
    },
    async deleteCourse(id) {
      courses.delete(id);
    },
    async listSectionsByCourse(courseId) {
      return [...sections.values()]
        .filter((s) => s.courseId === courseId)
        .map((s, i) => ({
          sectionId: `sec-${i}`,
          sectionCode: s.sectionCode,
          termId: s.termId,
          status: s.status,
        }));
    },
    async listSectionCourseIdsByTerm(termId) {
      return [...sections.values()].filter((s) => s.termId === termId).map((s) => s.courseId);
    },
    async getPrerequisites(courseId) {
      return prerequisites.get(courseId) ?? [];
    },
    async setPrerequisites(courseId, ids) {
      prerequisites.set(courseId, [...ids]);
    },
    async getServiceDepartments(courseId) {
      return serviceDepts.get(courseId) ?? [];
    },
    async addServiceDepartment(courseId, departmentId, approvalRef) {
      const list = serviceDepts.get(courseId) ?? [];
      list.push({ departmentId, approvalRef });
      serviceDepts.set(courseId, list);
    },
    async removeServiceDepartment(courseId, departmentId) {
      serviceDepts.set(
        courseId,
        (serviceDepts.get(courseId) ?? []).filter((s) => s.departmentId !== departmentId),
      );
    },
    async writeAudit(input) {
      audits.push({
        id: `audit-${++seq}`,
        actorId: input.actorId,
        action: input.action,
        occurredAt: new Date().toISOString(),
        changes: input.changes,
      });
    },
  };
}

function makeService() {
  const repo = makeRepo();
  const service = createCourseService(repo);
  return { repo, service };
}

const ACTOR = "admin-1";
const BASE = {
  courseCode: "CS101",
  title: "برمجة 1",
  titleEn: "Programming 1",
  creditHours: 3,
  courseType: "theory" as const,
  departmentId: "dept-it",
  academicLevel: 1,
  actorId: ACTOR,
};

describe("خدمات المقررات — الإنشاء والتفرد", () => {
  it("إنشاء مقرر بقسمه ومستواه وظهوره في قوائم قسمه", async () => {
    const { service } = makeService();
    const course = await service.createCourse(BASE);
    expect(course.courseCode).toBe("CS101");
    expect(course.status).toBe("active");
    const list = await service.listDepartmentCourses("dept-it");
    expect(list).toHaveLength(1);
    expect(list[0].courseCode).toBe("CS101");
    expect(await service.listDepartmentCourses("dept-is")).toHaveLength(0);
  });

  it("رفض رمز مكرر برسالة واضحة (409)", async () => {
    const { service } = makeService();
    await service.createCourse(BASE);
    await expect(service.createCourse({ ...BASE, title: "نسخة" })).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("رفض إنشاء مقرر بقسم غير موجود أو معطّل", async () => {
    const { service } = makeService();
    await expect(service.createCourse({ ...BASE, departmentId: "dept-x" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(service.createCourse({ ...BASE, departmentId: "dept-old" })).rejects.toMatchObject(
      {
        code: "VALIDATION_FAILED",
      },
    );
  });

  it("رفض ساعات أو مستوى أو نوع غير صالح", async () => {
    const { service } = makeService();
    await expect(service.createCourse({ ...BASE, creditHours: 0 })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await expect(service.createCourse({ ...BASE, academicLevel: 0 })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await expect(
      service.createCourse({ ...BASE, courseType: "unknown" as never }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });
});

describe("خدمات المقررات — التعديل والنقل والحالة", () => {
  it("تعديل بيانات المقرر يُسجَّل بقيمتيه ومنفّذه", async () => {
    const { repo, service } = makeService();
    const course = await service.createCourse(BASE);
    const updated = await service.updateCourse(
      course.id,
      { creditHours: 4, title: "برمجة 1 (محدّث)" },
      ACTOR,
    );
    expect(updated.creditHours).toBe(4);
    const entry = repo.audits.find((a) => a.action === "course.updated");
    expect(entry?.actorId).toBe(ACTOR);
    expect(entry?.changes).toContainEqual({
      fieldName: "credit_hours",
      oldValue: "3",
      newValue: "4",
    });
  });

  it("نقل مقرر بين الأقسام يحافظ على شعبه ويُسجَّل بالقسمين", async () => {
    const { repo, service } = makeService();
    const course = await service.createCourse(BASE);
    repo.sections.set("s1", {
      courseId: course.id,
      sectionCode: "SEC1",
      termId: "t1",
      status: "active",
    });
    const moved = await service.transferDepartment(course.id, "dept-is", ACTOR, "إعادة هيكلة");
    expect(moved.departmentId).toBe("dept-is");
    expect(await service.listAffectedSectionsOnStatusChange(course.id)).toHaveLength(1);
    const entry = repo.audits.find((a) => a.action === "course.department_transferred");
    expect(entry?.changes).toContainEqual({
      fieldName: "department_id",
      oldValue: "dept-it",
      newValue: "dept-is",
    });
  });

  it("تعطيل مقرر يمنع فتح شعب جديدة له", async () => {
    const { service } = makeService();
    const course = await service.createCourse(BASE);
    expect(await service.canOpenSection(course.id)).toBe(true);
    await service.setCourseStatus(course.id, "suspended", ACTOR, "إيقاف مؤقت");
    expect(await service.canOpenSection(course.id)).toBe(false);
    await service.setCourseStatus(course.id, "cancelled", ACTOR, "ألغي من الخطة");
    expect(await service.canOpenSection(course.id)).toBe(false);
  });

  it("تغيير الحالة بلا سبب يُرفض للموقوف والملغي", async () => {
    const { service } = makeService();
    const course = await service.createCourse(BASE);
    await expect(service.setCourseStatus(course.id, "suspended", ACTOR)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("أثر تغيير الحالة يعرض الشعب القائمة بحالاتها", async () => {
    const { repo, service } = makeService();
    const course = await service.createCourse(BASE);
    repo.sections.set("s1", {
      courseId: course.id,
      sectionCode: "SEC1",
      termId: "t1",
      status: "active",
    });
    repo.sections.set("s2", {
      courseId: course.id,
      sectionCode: "SEC2",
      termId: "t1",
      status: "closed",
    });
    const affected = await service.listAffectedSectionsOnStatusChange(course.id);
    expect(affected).toHaveLength(2);
    expect(affected.map((s) => s.sectionCode).sort()).toEqual(["SEC1", "SEC2"]);
  });
});

describe("خدمات المقررات — الحذف والمتطلبات ومقررات الخدمة", () => {
  it("منع حذف مقرر مرتبط بشعب، والسماح بحذف غير المرتبط", async () => {
    const { service } = makeService();
    const linked = await service.createCourse(BASE);
    const free = await service.createCourse({ ...BASE, courseCode: "CS102", title: "برمجة 2" });
    const { repo } = { repo: null as never };
    void repo;
    await service.deleteCourse(free.id, ACTOR);
    expect(await service.getCourseById(free.id).catch((e: { code?: string }) => e.code)).toBe(
      "NOT_FOUND",
    );
  });

  it("حذف مقرر مرتبط بشعب يُرفض 409", async () => {
    const { repo, service } = makeService();
    const course = await service.createCourse(BASE);
    repo.sections.set("s1", {
      courseId: course.id,
      sectionCode: "SEC1",
      termId: "t1",
      status: "active",
    });
    await expect(service.deleteCourse(course.id, ACTOR)).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("المتطلبات السابقة: تعيين وعرض، ورفض الذاتي والدورة", async () => {
    const { service } = makeService();
    const intro = await service.createCourse(BASE);
    const advanced = await service.createCourse({
      ...BASE,
      courseCode: "CS201",
      title: "برمجة 2",
      academicLevel: 2,
    });
    const details = await service.setPrerequisites(advanced.id, [intro.id], ACTOR);
    expect(details.prerequisites).toHaveLength(1);
    expect(details.prerequisites[0].courseCode).toBe("CS101");
    await expect(service.setPrerequisites(advanced.id, [advanced.id], ACTOR)).rejects.toMatchObject(
      {
        code: "VALIDATION_FAILED",
      },
    );
    await expect(service.setPrerequisites(intro.id, [advanced.id], ACTOR)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("مقرر الخدمة: إضافة باعتماد موثق، ورفض القسم المالك وغياب الاعتماد", async () => {
    const { service } = makeService();
    const course = await service.createCourse(BASE);
    const details = await service.addServiceDepartment(
      course.id,
      "dept-is",
      "قرار مجلس 12/2026",
      ACTOR,
    );
    expect(details.serviceDepartments).toHaveLength(1);
    expect(details.serviceDepartments[0].name).toBe("نظم المعلومات");
    await expect(
      service.addServiceDepartment(course.id, "dept-it", "قرار", ACTOR),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await expect(
      service.addServiceDepartment(course.id, "dept-is", "  ", ACTOR),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });
});

describe("خدمات المقررات — البحث والقوائم", () => {
  it("بحث بالرمز أو الاسم وتصفية بالقسم والمستوى والحالة مع ترقيم صفحات", async () => {
    const { service } = makeService();
    await service.createCourse(BASE);
    await service.createCourse({
      ...BASE,
      courseCode: "CS201",
      title: "قواعد بيانات",
      academicLevel: 2,
    });
    const is201 = await service.createCourse({
      ...BASE,
      courseCode: "IS101",
      title: "نظم معلومات",
      departmentId: "dept-is",
    });
    await service.setCourseStatus(is201.id, "suspended", ACTOR, "إيقاف مؤقت");
    const byCode = await service.searchCourses({ query: "cs2" });
    expect(byCode.total).toBe(1);
    expect(byCode.items[0].courseCode).toBe("CS201");
    const byName = await service.searchCourses({ query: "قواعد" });
    expect(byName.total).toBe(1);
    const filtered = await service.searchCourses({ departmentId: "dept-it", academicLevel: 2 });
    expect(filtered.total).toBe(1);
    const suspended = await service.searchCourses({ status: "suspended" });
    expect(suspended.total).toBe(1);
    const page = await service.searchCourses({ page: 1, pageSize: 2 });
    expect(page.items).toHaveLength(2);
    expect(page.total).toBe(3);
  });

  it("قائمة مقررات قسم مرتبة بالمستوى ثم الرمز", async () => {
    const { service } = makeService();
    await service.createCourse({
      ...BASE,
      courseCode: "CS201",
      title: "قواعد بيانات",
      academicLevel: 2,
    });
    await service.createCourse(BASE);
    const list = await service.listDepartmentCourses("dept-it");
    expect(list.map((c) => c.courseCode)).toEqual(["CS101", "CS201"]);
  });

  it("قوائم مقررات فصل معين لخدمة الشعب", async () => {
    const { repo, service } = makeService();
    const course = await service.createCourse(BASE);
    await service.createCourse({
      ...BASE,
      courseCode: "CS201",
      title: "قواعد بيانات",
      academicLevel: 2,
    });
    repo.sections.set("s1", {
      courseId: course.id,
      sectionCode: "SEC1",
      termId: "term-1",
      status: "active",
    });
    const termCourses = await service.listTermCourses("term-1");
    expect(termCourses).toHaveLength(1);
    expect(termCourses[0].courseCode).toBe("CS101");
    expect(await service.listTermCourses("term-2")).toHaveLength(0);
  });
});

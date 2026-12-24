import { describe, expect, it } from "vitest";
import {
  createUserDepartmentService,
  type AuditEntry,
  type AuditChangeInput,
  type UserDepartmentRepository,
  type UserRow,
} from "./userDepartmentService";

/**
 * اختبارات ربط المستخدم بالأقسام — مربوطة بسيناريوهات القبول في المهمة
 * (§3.4) ومعايير قبولها (§5): ظهور الطالب في قوائم قسمه فقط، اختفاؤه
 * من القسم الأول بعد النقل، رفض ربط دور قسمي بقسمين، واستعلام
 * مستخدمي القسم مطابق للمتوقع. المستودع ذاكرة داخلية — لا قاعدة حقيقية.
 */

function makeRepo(): UserDepartmentRepository & {
  audits: AuditEntry[];
  roles: Map<string, string[]>;
  links: Map<string, { departmentId: string; membershipStatus: string }[]>;
  levels: Map<string, string>;
} {
  const users = new Map<string, UserRow>([
    [
      "user-student",
      {
        id: "user-student",
        fullName: "أحمد الطالب",
        email: "ahmed@uniaxis.edu.ye",
        status: "active",
      },
    ],
    [
      "user-doctor",
      { id: "user-doctor", fullName: "د. سالم", email: "salem@uniaxis.edu.ye", status: "active" },
    ],
    [
      "user-admin",
      {
        id: "user-admin",
        fullName: "مدير النظام",
        email: "admin@uniaxis.edu.ye",
        status: "active",
      },
    ],
    [
      "user-head",
      { id: "user-head", fullName: "رئيس القسم", email: "head@uniaxis.edu.ye", status: "active" },
    ],
  ]);
  const roles = new Map<string, string[]>([
    ["user-student", ["student"]],
    ["user-doctor", ["doctor"]],
    ["user-admin", ["admin"]],
    ["user-head", ["head"]],
  ]);
  const links = new Map<string, { departmentId: string; membershipStatus: string }[]>();
  const levels = new Map<string, string>();
  const audits: AuditEntry[] = [];
  let seq = 0;

  const departments = new Map([
    ["dept-it", { id: "dept-it", code: "IT", name: "تقنية المعلومات", status: "active" }],
    ["dept-is", { id: "dept-is", code: "IS", name: "نظم المعلومات", status: "active" }],
    ["dept-old", { id: "dept-old", code: "OLD", name: "قسم مندمج", status: "inactive" }],
  ]);

  return {
    audits,
    roles,
    links,
    levels,
    async userExists(userId) {
      return users.has(userId);
    },
    async getUser(userId) {
      return users.get(userId) ?? null;
    },
    async listUsers() {
      return [...users.values()];
    },
    async getDepartment(id) {
      return departments.get(id) ?? null;
    },
    async getUserRoles(userId) {
      return roles.get(userId) ?? [];
    },
    async getLinks(userId) {
      return (links.get(userId) ?? []).map((l) => ({
        userId,
        departmentId: l.departmentId,
        membershipStatus: l.membershipStatus,
      }));
    },
    async listLinksByDepartment(departmentId) {
      const rows: { userId: string; departmentId: string; membershipStatus: string }[] = [];
      for (const [userId, list] of links.entries()) {
        for (const l of list) {
          if (l.departmentId === departmentId) {
            rows.push({ userId, departmentId, membershipStatus: l.membershipStatus });
          }
        }
      }
      return rows;
    },
    async insertLink(userId, departmentId, status) {
      const list = links.get(userId) ?? [];
      list.push({ departmentId, membershipStatus: status });
      links.set(userId, list);
    },
    async deleteLinks(userId) {
      links.set(userId, []);
    },
    async updateLinkStatus(userId, departmentId, status) {
      const list = links.get(userId) ?? [];
      const link = list.find((l) => l.departmentId === departmentId);
      if (link) link.membershipStatus = status;
    },
    async getStudentLevel(userId) {
      return levels.get(userId) ?? null;
    },
    async setStudentLevel(userId, level) {
      levels.set(userId, level);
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
    async listAudit(entityId, actions) {
      void entityId;
      return audits.filter((a) => actions.includes(a.action));
    },
  };
}

function makeService() {
  const repo = makeRepo();
  const service = createUserDepartmentService(repo);
  return { repo, service };
}

const ACTOR = "admin-1";

describe("ربط المستخدم بالأقسام — الربط عند الإنشاء", () => {
  it("ربط طالب بقسمه ومستواه: يظهر في قوائم قسمه فقط", async () => {
    const { service } = makeService();
    const link = await service.linkUser("user-student", "dept-it", ACTOR, {
      studentLevel: "المستوى الثاني",
    });
    expect(link.department.id).toBe("dept-it");
    expect(link.membershipStatus).toBe("active");
    const itUsers = await service.listDepartmentUsers("dept-it");
    expect(itUsers.byRole.student).toHaveLength(1);
    expect(itUsers.byRole.student[0].fullName).toBe("أحمد الطالب");
    expect(itUsers.total).toBe(1);
    const isUsers = await service.listDepartmentUsers("dept-is");
    expect(isUsers.total).toBe(0);
  });

  it("ربط بقسم معطّل يُرفض", async () => {
    const { service } = makeService();
    await expect(service.linkUser("user-student", "dept-old", ACTOR)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("ربط مستخدم غير موجود أو قسم غير موجود يُرفض 404", async () => {
    const { service } = makeService();
    await expect(service.linkUser("user-x", "dept-it", ACTOR)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(service.linkUser("user-student", "dept-x", ACTOR)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("ربط دور قسمي بقسم ثانٍ متناقض يُرفض", async () => {
    const { service } = makeService();
    await service.linkUser("user-head", "dept-it", ACTOR);
    await expect(service.linkUser("user-head", "dept-is", ACTOR)).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("ربط نفس القسم مرتين عملية واحدة (idempotent)", async () => {
    const { repo, service } = makeService();
    await service.linkUser("user-student", "dept-it", ACTOR);
    const again = await service.linkUser("user-student", "dept-it", ACTOR);
    expect(again.department.id).toBe("dept-it");
    expect(repo.links.get("user-student")).toHaveLength(1);
  });
});

describe("ربط المستخدم بالأقسام — النقل والمستوى", () => {
  it("نقل طالب: يختفي من قوائم القسم الأول ويظهر في الثاني فورًا مع السجل", async () => {
    const { repo, service } = makeService();
    await service.linkUser("user-student", "dept-it", ACTOR);
    const moved = await service.transferUser("user-student", "dept-is", ACTOR, {
      reason: "تغيير التخصص",
    });
    expect(moved.department.id).toBe("dept-is");
    expect(await service.listDepartmentUsers("dept-it")).toMatchObject({ total: 0 });
    expect(await service.listDepartmentUsers("dept-is")).toMatchObject({ total: 1 });
    const history = await service.listTransferHistory("user-student");
    expect(history).toHaveLength(1);
    expect(history[0].fromDepartmentId).toBe("dept-it");
    expect(history[0].toDepartmentId).toBe("dept-is");
    expect(history[0].reason).toBe("تغيير التخصص");
    expect(history[0].actorId).toBe(ACTOR);
    expect(repo.audits.some((a) => a.action === "user_department.transferred")).toBe(true);
  });

  it("نقل إلى القسم نفسه عملية واحدة", async () => {
    const { repo, service } = makeService();
    await service.linkUser("user-student", "dept-it", ACTOR);
    await service.transferUser("user-student", "dept-it", ACTOR);
    expect(repo.audits.filter((a) => a.action === "user_department.transferred")).toHaveLength(0);
  });

  it("تحديث مستوى الطالب الدراسي يُسجَّل بقيمتيه", async () => {
    const { repo, service } = makeService();
    await service.linkUser("user-student", "dept-it", ACTOR, { studentLevel: "المستوى الأول" });
    const level = await service.setStudentLevel("user-student", "المستوى الثاني", ACTOR);
    expect(level).toBe("المستوى الثاني");
    const entry = repo.audits.find((a) => a.action === "user_department.student_level_updated");
    expect(entry?.changes).toContainEqual({
      fieldName: "academic_level",
      oldValue: "المستوى الأول",
      newValue: "المستوى الثاني",
    } as AuditChangeInput);
  });

  it("إيقاف عضوية مؤقتًا يخفي المستخدم من قوائم القسم", async () => {
    const { service } = makeService();
    await service.linkUser("user-student", "dept-it", ACTOR);
    await service.setMembershipStatus("user-student", "dept-it", "suspended", "إيقاف مؤقت", ACTOR);
    expect(await service.listDepartmentUsers("dept-it")).toMatchObject({ total: 0 });
    expect(await service.checkDepartmentAccess("user-student", "dept-it")).toBe(false);
  });
});

describe("ربط المستخدم بالأقسام — العزل وسلامة الربط", () => {
  it("فحص الوصول: ربط نشط يسمح، وقسم آخر يمنع، ومدير النظام يتجاوز", async () => {
    const { service } = makeService();
    await service.linkUser("user-student", "dept-it", ACTOR);
    expect(await service.checkDepartmentAccess("user-student", "dept-it")).toBe(true);
    expect(await service.checkDepartmentAccess("user-student", "dept-is")).toBe(false);
    expect(await service.checkDepartmentAccess("user-admin", "dept-it")).toBe(true);
  });

  it("استعلام مستخدمي القسم مصنفًا حسب الدور ومطابقًا للمتوقع", async () => {
    const { service } = makeService();
    await service.linkUser("user-student", "dept-it", ACTOR);
    await service.linkUser("user-doctor", "dept-it", ACTOR);
    await service.linkUser("user-head", "dept-it", ACTOR);
    const result = await service.listDepartmentUsers("dept-it");
    expect(result.total).toBe(3);
    expect(Object.keys(result.byRole).sort()).toEqual(["doctor", "head", "student"]);
    expect(result.byRole.doctor[0].email).toBe("salem@uniaxis.edu.ye");
  });

  it("سلامة الربط: عامل بلا ربط يظهر في التقرير، والعام بلا ربط لا يظهر", async () => {
    const { service } = makeService();
    const report = await service.validateLinkIntegrity();
    expect(report.unlinkedWorkingUsers.map((u) => u.userId).sort()).toEqual([
      "user-doctor",
      "user-head",
      "user-student",
    ]);
    expect(report.unlinkedWorkingUsers.some((u) => u.userId === "user-admin")).toBe(false);
    expect(report.conflictingLinks).toHaveLength(0);
  });

  it("سلامة الربط: رابط نشط لقسم معطّل يظهر في التقرير", async () => {
    const { repo, service } = makeService();
    await service.linkUser("user-student", "dept-it", ACTOR);
    repo.links.get("user-student")![0].departmentId = "dept-old";
    const report = await service.validateLinkIntegrity();
    expect(report.inactiveDepartmentLinks).toEqual([
      { userId: "user-student", departmentId: "dept-old" },
    ]);
  });

  it("سلامة الربط: رابطا قسمين نشطين لدور قسمي يُكشفان كتعارض", async () => {
    const { repo, service } = makeService();
    await service.linkUser("user-student", "dept-it", ACTOR);
    await repo.insertLink("user-student", "dept-is", "active");
    const report = await service.validateLinkIntegrity();
    expect(report.conflictingLinks).toEqual([
      { userId: "user-student", departmentIds: ["dept-it", "dept-is"] },
    ]);
  });
});

describe("ربط المستخدم بالأقسام — أقسام المستخدم", () => {
  it("أقسام المستخدم تعيد الربط النشط مع بيانات القسم", async () => {
    const { service } = makeService();
    await service.linkUser("user-doctor", "dept-is", ACTOR);
    const departments = await service.getUserDepartments("user-doctor");
    expect(departments).toHaveLength(1);
    expect(departments[0].department.name).toBe("نظم المعلومات");
  });
});

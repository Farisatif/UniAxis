import { describe, expect, it } from "vitest";
import {
  createStudentService,
  type StudentProfile,
  type StudentRepository,
} from "./studentService";

function makeRepo(): StudentRepository & {
  students: StudentProfile[];
  memberships: Map<string, string>;
  audits: Array<{ action: string; reason: string | null }>;
} {
  const students: StudentProfile[] = [];
  const memberships = new Map<string, string>();
  const audits: Array<{ action: string; reason: string | null }> = [];
  const users = new Map([
    ["u1", { id: "u1", status: "active" }],
    ["u2", { id: "u2", status: "active" }],
    ["u3", { id: "u3", status: "disabled" }],
  ]);
  const names = new Map([
    ["u1", "أحمد علي"],
    ["u2", "سارة محمد"],
  ]);
  return {
    students,
    memberships,
    audits,
    async getUser(id) {
      return users.get(id) ?? null;
    },
    async getDepartment(id) {
      return id === "d1" || id === "d2" ? { id } : null;
    },
    async getStudentById(id) {
      return students.find((s) => s.id === id) ?? null;
    },
    async getStudentByUserId(userId) {
      return students.find((s) => s.userId === userId) ?? null;
    },
    async getStudentByNumber(n) {
      return students.find((s) => s.studentNumber === n) ?? null;
    },
    async insertStudent(student) {
      students.push({ ...student });
    },
    async updateStudent(id, patch) {
      const student = students.find((s) => s.id === id);
      if (student) Object.assign(student, patch);
    },
    async listStudents() {
      return [...students];
    },
    async getUserName(userId) {
      return { fullName: names.get(userId) ?? null, email: null };
    },
    async getActiveDepartmentId(userId) {
      return memberships.get(userId) ?? null;
    },
    async getDepartmentRef(id) {
      return { id, code: id.toUpperCase(), name: `قسم ${id}` };
    },
    async ensureMembership(userId, departmentId) {
      if (!memberships.has(userId)) memberships.set(userId, departmentId);
    },
    async listEnrollments() {
      return [];
    },
    async listSectionStudentIds() {
      return students.map((s) => s.id);
    },
    async listCourseStudentIds() {
      return students.map((s) => s.id);
    },
    async writeAudit(entry) {
      audits.push({ action: entry.action, reason: entry.reason });
    },
  };
}

const base = { departmentId: "d1", academicLevel: 1, actorId: "admin" };

describe("studentService", () => {
  it("creates a profile linked to the account and department", async () => {
    const repo = makeRepo();
    const svc = createStudentService(repo);
    const student = await svc.createStudentProfile({
      ...base,
      userId: "u1",
      studentNumber: "2026001",
    });
    expect(student.academicStatus).toBe("active");
    expect(repo.memberships.get("u1")).toBe("d1");
    expect(repo.audits[0].action).toBe("student.profile_created");
  });

  it("rejects a duplicate student number", async () => {
    const repo = makeRepo();
    const svc = createStudentService(repo);
    await svc.createStudentProfile({ ...base, userId: "u1", studentNumber: "2026001" });
    await expect(
      svc.createStudentProfile({ ...base, userId: "u2", studentNumber: "2026001" }),
    ).rejects.toThrow();
  });

  it("rejects a second profile for the same account", async () => {
    const repo = makeRepo();
    const svc = createStudentService(repo);
    await svc.createStudentProfile({ ...base, userId: "u1", studentNumber: "2026001" });
    await expect(
      svc.createStudentProfile({ ...base, userId: "u1", studentNumber: "2026002" }),
    ).rejects.toThrow();
  });

  it("rejects a disabled account and an unknown department", async () => {
    const svc = createStudentService(makeRepo());
    await expect(
      svc.createStudentProfile({ ...base, userId: "u3", studentNumber: "2026003" }),
    ).rejects.toThrow();
    await expect(
      svc.createStudentProfile({
        ...base,
        userId: "u1",
        studentNumber: "2026004",
        departmentId: "nope",
      }),
    ).rejects.toThrow();
  });

  it("updates level and study type with audit", async () => {
    const repo = makeRepo();
    const svc = createStudentService(repo);
    const student = await svc.createStudentProfile({
      ...base,
      userId: "u1",
      studentNumber: "2026001",
    });
    const updated = await svc.updateStudentProfile(
      student.id,
      { academicLevel: 2, studyType: "parallel" },
      "admin",
    );
    expect(updated.academicLevel).toBe(2);
    expect(updated.studyType).toBe("parallel");
    expect(repo.audits.at(-1)?.action).toBe("student.profile_updated");
  });

  it("withdrawn student cannot enroll; reason is mandatory", async () => {
    const repo = makeRepo();
    const svc = createStudentService(repo);
    const student = await svc.createStudentProfile({
      ...base,
      userId: "u1",
      studentNumber: "2026001",
    });
    await expect(svc.setStudentStatus(student.id, "withdrawn", "admin")).rejects.toThrow();
    await svc.setStudentStatus(student.id, "withdrawn", "admin", "ظروف عائلية");
    const check = await svc.canEnroll(student.id);
    expect(check.allowed).toBe(false);
    expect(check.status).toBe("withdrawn");
    expect(repo.audits.at(-1)).toEqual({ action: "student.status_changed", reason: "ظروف عائلية" });
  });

  it("only active students can enroll", async () => {
    const svc = createStudentService(makeRepo());
    const student = await svc.createStudentProfile({
      ...base,
      userId: "u1",
      studentNumber: "2026001",
    });
    expect((await svc.canEnroll(student.id)).allowed).toBe(true);
    for (const status of ["suspended", "graduated", "expelled"] as const) {
      await svc.setStudentStatus(student.id, status, "admin", "سبب");
      expect((await svc.canEnroll(student.id)).allowed).toBe(false);
    }
  });

  it("searches by number and name with pagination", async () => {
    const svc = createStudentService(makeRepo());
    await svc.createStudentProfile({ ...base, userId: "u1", studentNumber: "2026001" });
    await svc.createStudentProfile({ ...base, userId: "u2", studentNumber: "2026002" });
    const byNumber = await svc.searchStudents({ query: "2026002" });
    expect(byNumber.total).toBe(1);
    const byName = await svc.searchStudents({ query: "سارة" });
    expect(byName.total).toBe(1);
    const page = await svc.searchStudents({ page: 2, pageSize: 1 });
    expect(page.total).toBe(2);
    expect(page.totalPages).toBe(2);
    expect(page.items[0].studentNumber).toBe("2026002");
  });

  it("filters by department, level and status", async () => {
    const svc = createStudentService(makeRepo());
    await svc.createStudentProfile({ ...base, userId: "u1", studentNumber: "2026001" });
    const second = await svc.createStudentProfile({
      ...base,
      userId: "u2",
      studentNumber: "2026002",
      departmentId: "d2",
      academicLevel: 3,
    });
    await svc.setStudentStatus(second.id, "suspended", "admin", "سبب");
    expect((await svc.searchStudents({ departmentId: "d2" })).total).toBe(1);
    expect((await svc.searchStudents({ academicLevel: 3 })).total).toBe(1);
    expect((await svc.searchStudents({ status: "suspended" })).total).toBe(1);
  });

  it("department isolation hides other departments' students", async () => {
    const svc = createStudentService(makeRepo());
    const first = await svc.createStudentProfile({
      ...base,
      userId: "u1",
      studentNumber: "2026001",
    });
    await svc.createStudentProfile({
      ...base,
      userId: "u2",
      studentNumber: "2026002",
      departmentId: "d2",
    });
    const scoped = await svc.searchStudents({ allowedDepartmentIds: ["d1"] });
    expect(scoped.total).toBe(1);
    expect(scoped.items[0].id).toBe(first.id);
    await expect(svc.getStudent(first.id, ["d2"])).rejects.toThrow();
    const details = await svc.getStudent(first.id, ["d1"]);
    expect(details.fullName).toBe("أحمد علي");
    expect(details.department?.id).toBe("d1");
  });

  it("section and course lists are sorted by number on request", async () => {
    const svc = createStudentService(makeRepo());
    await svc.createStudentProfile({ ...base, userId: "u2", studentNumber: "2026002" });
    await svc.createStudentProfile({ ...base, userId: "u1", studentNumber: "2026001" });
    const section = await svc.listSectionStudents("sec1", "number");
    expect(section.map((s) => s.studentNumber)).toEqual(["2026001", "2026002"]);
    const course = await svc.listCourseStudents("c1", "number");
    expect(course.map((s) => s.studentNumber)).toEqual(["2026001", "2026002"]);
  });
});

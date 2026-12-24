import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  assignUserToDepartment,
  listDepartmentUsersByRole,
  transferUserDepartment,
} from "./user-department.service";

const state = {
  users: [] as Array<Record<string, unknown>>,
  roles: [
    { id: "r-student", name: "student" },
    { id: "r-doctor", name: "doctor" },
    { id: "r-admin", name: "admin" },
  ] as Array<Record<string, unknown>>,
  userRoles: [] as Array<Record<string, unknown>>,
  departments: [
    { id: "d-cs", name: "علوم الحاسوب" },
    { id: "d-it", name: "تقنية المعلومات" },
  ] as Array<Record<string, unknown>>,
  userDepartments: [] as Array<Record<string, unknown>>,
  students: [] as Array<Record<string, unknown>>,
  auditLogs: [] as Array<Record<string, unknown>>,
  // محاكاة فشل كتابة سجل التدقيق لاختبار التراجع الذري.
  failAudit: false,
};

function getTable(table: string): Array<Record<string, unknown>> {
  if (table === "users") return state.users;
  if (table === "roles") return state.roles;
  if (table === "user_roles") return state.userRoles;
  if (table === "academic_departments") return state.departments;
  if (table === "user_departments") return state.userDepartments;
  if (table === "students") return state.students;
  if (table === "audit_logs") return state.auditLogs;
  return [];
}

function makeBuilder(table: string) {
  let filters: Array<[string, unknown]> = [];
  let pendingUpdate: Record<string, unknown> | null = null;
  let pendingDelete = false;
  let isInsert = false;
  let inserted: Array<Record<string, unknown>> = [];

  const applyFilters = () =>
    getTable(table).filter((row) => filters.every(([k, v]) => row[k] === v));

  const builder = {
    select() {
      return builder;
    },
    eq(col: string, val: unknown) {
      filters.push([col, val]);
      return builder;
    },
    range() {
      return Promise.resolve({ data: applyFilters(), error: null });
    },
    maybeSingle() {
      const matched = applyFilters();
      return Promise.resolve({ data: matched[0] ?? null, error: null });
    },
    insert(row: Record<string, unknown>) {
      isInsert = true;
      // تُحفظ الصفوف عند الاستقرار لا عند الاستدعاء: إدراج فاشل
      // (مثل فشل سجل التدقيق) لا يبقى في الجدول.
      inserted = [row];
      return builder;
    },
    update(patch: Record<string, unknown>) {
      pendingUpdate = patch;
      return builder;
    },
    delete() {
      pendingDelete = true;
      return builder;
    },
    then(
      resolve: (v: { data: Array<Record<string, unknown>> | null; error: Error | null }) => void,
    ) {
      if (table === "audit_logs" && state.failAudit) {
        return resolve({ data: null, error: new Error("audit write failed") });
      }
      if (pendingDelete) {
        const rows = getTable(table);
        const matched = applyFilters();
        for (const row of matched) {
          const index = rows.indexOf(row);
          if (index >= 0) rows.splice(index, 1);
        }
        return resolve({ data: matched, error: null });
      }
      if (pendingUpdate) {
        const matched = applyFilters();
        for (const row of matched) {
          Object.assign(row, pendingUpdate);
        }
        return resolve({ data: matched, error: null });
      }
      if (isInsert) {
        getTable(table).push(...inserted);
      }
      return resolve({ data: isInsert ? inserted : applyFilters(), error: null });
    },
  };

  return builder;
}

vi.mock("@/lib/supabase/admin", () => ({
  getAdminClient: () => ({ from: (t: string) => makeBuilder(t) }),
}));

describe("user-department.service", () => {
  beforeEach(() => {
    state.users = [
      { id: "u-stu", full_name: "أحمد الطالب", email: "stu@uniaxis.edu" },
      { id: "u-doc", full_name: "د. خالد", email: "doc@uniaxis.edu" },
    ];
    state.userRoles = [
      { user_id: "u-stu", role_id: "r-student" },
      { user_id: "u-doc", role_id: "r-doctor" },
    ];
    state.userDepartments = [];
    state.students = [{ user_id: "u-stu", academic_level: 1 }];
    state.auditLogs = [];
    state.failAudit = false;
  });

  it("assigns a student and lists them only under their department grouped by role", async () => {
    await assignUserToDepartment({
      actorId: "admin-1",
      userId: "u-stu",
      departmentId: "d-cs",
      academicLevel: 2,
    });
    await assignUserToDepartment({
      actorId: "admin-1",
      userId: "u-doc",
      departmentId: "d-cs",
    });

    const cs = await listDepartmentUsersByRole({ departmentId: "d-cs" });
    const it = await listDepartmentUsersByRole({ departmentId: "d-it" });

    expect(cs.totalUsers).toBe(2);
    expect(cs.byRole.student).toHaveLength(1);
    expect(cs.byRole.doctor).toHaveLength(1);
    expect(it.totalUsers).toBe(0);
    // عمود المستوى الصحيح هو academic_level (الترحيل 12) لا current_level.
    expect(state.students[0].academic_level).toBe(2);
    expect("current_level" in state.students[0]).toBe(false);
  });

  it("transfers a student to another department, updates level, and logs audit", async () => {
    await assignUserToDepartment({ actorId: "admin-1", userId: "u-stu", departmentId: "d-cs" });
    await transferUserDepartment({
      actorId: "admin-1",
      userId: "u-stu",
      fromDepartmentId: "d-cs",
      toDepartmentId: "d-it",
      reason: "تحويل تخصص",
      newAcademicLevel: 3,
    });

    const cs = await listDepartmentUsersByRole({ departmentId: "d-cs" });
    const it = await listDepartmentUsersByRole({ departmentId: "d-it" });

    expect(cs.totalUsers).toBe(0);
    expect(it.totalUsers).toBe(1);
    expect(state.students[0].academic_level).toBe(3);
    expect(state.auditLogs.some((l) => l.action === "USER_DEPARTMENT_TRANSFERRED")).toBe(true);
  });

  it("rejects transferring a user who is not an active member of the source department", async () => {
    await expect(
      transferUserDepartment({
        actorId: "admin-1",
        userId: "u-stu",
        fromDepartmentId: "d-cs",
        toDepartmentId: "d-it",
        reason: "تحويل تخصص",
      }),
    ).rejects.toThrow();
    // لا عضوية جديدة أُنشئت ولا سجل تدقيق كُتب.
    expect(state.userDepartments).toHaveLength(0);
    expect(state.auditLogs).toHaveLength(0);
  });

  it("rolls back the assignment and level when the audit write fails", async () => {
    state.failAudit = true;
    await expect(
      assignUserToDepartment({
        actorId: "admin-1",
        userId: "u-stu",
        departmentId: "d-cs",
        academicLevel: 2,
      }),
    ).rejects.toThrow();
    expect(state.userDepartments).toHaveLength(0);
    expect(state.students[0].academic_level).toBe(1);
    expect(state.auditLogs).toHaveLength(0);
  });

  it("rolls back the transfer and level when the audit write fails", async () => {
    await assignUserToDepartment({ actorId: "admin-1", userId: "u-stu", departmentId: "d-cs" });
    state.failAudit = true;
    await expect(
      transferUserDepartment({
        actorId: "admin-1",
        userId: "u-stu",
        fromDepartmentId: "d-cs",
        toDepartmentId: "d-it",
        reason: "تحويل تخصص",
        newAcademicLevel: 3,
      }),
    ).rejects.toThrow();
    // عضوية القسم السابق عادت نشطة، والجديدة حُذفت، والمستوى عاد.
    const cs = await listDepartmentUsersByRole({ departmentId: "d-cs" });
    const it = await listDepartmentUsersByRole({ departmentId: "d-it" });
    expect(cs.totalUsers).toBe(1);
    expect(it.totalUsers).toBe(0);
    expect(state.students[0].academic_level).toBe(1);
    expect(state.auditLogs.some((l) => l.action === "USER_DEPARTMENT_TRANSFERRED")).toBe(false);
  });

  it("rejects assigning an exclusive department role to two conflicting departments", async () => {
    await assignUserToDepartment({ actorId: "admin-1", userId: "u-stu", departmentId: "d-cs" });
    await expect(
      assignUserToDepartment({ actorId: "admin-1", userId: "u-stu", departmentId: "d-it" }),
    ).rejects.toThrow();
  });
});

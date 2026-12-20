import { beforeEach, describe, expect, it, vi } from "vitest";
import { importDoctorsFromCsv } from "./doctor-import.service";

const state = {
  users: [] as Array<Record<string, unknown>>,
  roles: [{ id: "role-doc", name: "doctor" }],
  userRoles: [] as Array<Record<string, unknown>>,
  userDepartments: [] as Array<Record<string, unknown>>,
  departments: [{ id: "dept-cs", name: "علوم الحاسوب" }],
  facultyProfiles: [] as Array<Record<string, unknown>>,
  auditLogs: [] as Array<Record<string, unknown>>,
};

function makeBuilder(table: string) {
  const getTable = (): Array<Record<string, unknown>> => {
    if (table === "users") return state.users;
    if (table === "roles") return state.roles;
    if (table === "user_roles") return state.userRoles;
    if (table === "user_departments") return state.userDepartments;
    if (table === "academic_departments") return state.departments;
    if (table === "faculty_profiles") return state.facultyProfiles;
    if (table === "audit_logs") return state.auditLogs;
    return [];
  };
  let rows: Array<Record<string, unknown>> = [];
  let isInsert = false;
  const builder = {
    select() {
      return builder;
    },
    insert(row: Record<string, unknown>) {
      isInsert = true;
      getTable().push(row);
      rows = [row];
      return builder;
    },
    then(resolve: (v: { data: Array<Record<string, unknown>>; error: null }) => void) {
      return resolve({ data: isInsert ? rows : getTable(), error: null });
    },
  };
  return builder;
}

vi.mock("@/lib/supabase/admin", () => ({
  getAdminClient: () => ({ from: (t: string) => makeBuilder(t) }),
}));

describe("doctor-import.service", () => {
  beforeEach(() => {
    state.users = [];
    state.userRoles = [];
    state.userDepartments = [];
    state.facultyProfiles = [];
    state.auditLogs = [];
  });

  it("imports valid doctors with Arabic text and skips invalid or duplicate rows", async () => {
    const csv = [
      "employee_number,full_name,department,academic_degree,specialization,email,phone",
      "DOC-1,د. أحمد علي,علوم الحاسوب,أستاذ مشارك,الذكاء الاصطناعي,ahmed@uniaxis.edu,777111222",
      "DOC-2,د. سارة حسن,قسم غير موجود,أستاذ مساعد,الشبكات,sara@uniaxis.edu,777333444",
      "DOC-1,د. مكرر,علوم الحاسوب,مدرس,البرمجيات,dup@uniaxis.edu,777555666",
      "DOC-3,د. خالد,علوم الحاسوب,درجة خاطئة,القواعد,khaled@uniaxis.edu,777888999",
    ].join("\n");

    const report = await importDoctorsFromCsv({ actorId: "admin-1", csvContent: csv });
    expect(report.status).toBe("partial");
    expect(report.totalRows).toBe(4);
    expect(report.importedCount).toBe(1);
    expect(report.rejectedCount).toBe(3);
    expect(state.userRoles).toHaveLength(1);
    expect(state.userDepartments).toHaveLength(1);
    expect(state.facultyProfiles).toHaveLength(1);
    expect(report.errors.map((e) => e.category)).toEqual([
      "DEPARTMENT_NOT_FOUND",
      "DUPLICATE_EMPLOYEE_NUMBER",
      "INVALID_DEGREE",
    ]);
    expect(report.errorsCsv).toContain("DEPARTMENT_NOT_FOUND");
  });
});


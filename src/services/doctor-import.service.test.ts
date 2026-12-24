import { beforeEach, describe, expect, it, vi } from "vitest";
import { importDoctorsFromCsv } from "./doctor-import.service";

const state = {
  users: [] as Array<Record<string, unknown>>,
  roles: [{ id: "role-doc", name: "doctor" }] as Array<Record<string, unknown>>,
  userRoles: [] as Array<Record<string, unknown>>,
  userDepartments: [] as Array<Record<string, unknown>>,
  departments: [{ id: "dept-cs", name: "علوم الحاسوب" }] as Array<Record<string, unknown>>,
  instructors: [] as Array<Record<string, unknown>>,
  auditLogs: [] as Array<Record<string, unknown>>,
  failOnTable: null as string | null,
};

function getTable(table: string): Array<Record<string, unknown>> {
  if (table === "users") return state.users;
  if (table === "roles") return state.roles;
  if (table === "user_roles") return state.userRoles;
  if (table === "user_departments") return state.userDepartments;
  if (table === "academic_departments") return state.departments;
  if (table === "instructors") return state.instructors;
  if (table === "audit_logs") return state.auditLogs;
  return [];
}

function setTable(table: string, next: Array<Record<string, unknown>>) {
  if (table === "users") state.users = next;
  if (table === "roles") state.roles = next;
  if (table === "user_roles") state.userRoles = next;
  if (table === "user_departments") state.userDepartments = next;
  if (table === "academic_departments") state.departments = next;
  if (table === "instructors") state.instructors = next;
  if (table === "audit_logs") state.auditLogs = next;
}

function makeBuilder(table: string) {
  let rows: Array<Record<string, unknown>> = [];
  let isWrite = false;
  let error: { message: string } | null = null;

  const builder = {
    select() {
      return builder;
    },
    range() {
      return Promise.resolve({ data: getTable(table), error: null });
    },
    insert(row: Record<string, unknown>) {
      isWrite = true;
      if (state.failOnTable === table) {
        error = { message: `insert failed on ${table}` };
        return builder;
      }
      getTable(table).push(row);
      rows = [row];
      return builder;
    },
    delete() {
      isWrite = true;
      return {
        eq(col: string, val: unknown) {
          setTable(
            table,
            getTable(table).filter((r) => r[col] !== val),
          );
          return Promise.resolve({ data: [], error: null });
        },
      };
    },
    then(
      resolve: (v: {
        data: Array<Record<string, unknown>>;
        error: { message: string } | null;
      }) => void,
    ) {
      return resolve({ data: isWrite ? rows : getTable(table), error });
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
    state.roles = [{ id: "role-doc", name: "doctor" }];
    state.userRoles = [];
    state.userDepartments = [];
    state.instructors = [];
    state.auditLogs = [];
    state.failOnTable = null;
  });

  it("imports valid doctors into instructors and skips invalid or DB-duplicate employee numbers", async () => {
    state.instructors.push({
      id: "ins-existing",
      user_id: "u-existing",
      employee_number: "DOC-EXISTING",
      academic_status: "active",
    });

    const csv = [
      "employee_number,full_name,department,academic_degree,specialization,email,phone",
      "DOC-1,د. أحمد علي,علوم الحاسوب,أستاذ مشارك,الذكاء الاصطناعي,ahmed@uniaxis.edu,777111222",
      "DOC-EXISTING,د. موجود مسبقا,علوم الحاسوب,مدرس,الشبكات,exist@uniaxis.edu,777222333",
      "DOC-2,د. سارة حسن,قسم غير موجود,أستاذ مساعد,الشبكات,sara@uniaxis.edu,777333444",
      "DOC-1,د. مكرر,علوم الحاسوب,مدرس,البرمجيات,dup@uniaxis.edu,777555666",
      "DOC-3,د. خالد,علوم الحاسوب,درجة خاطئة,القواعد,khaled@uniaxis.edu,777888999",
    ].join("\n");

    const report = await importDoctorsFromCsv({ actorId: "admin-1", csvContent: csv });
    expect(report.status).toBe("partial");
    expect(report.totalRows).toBe(5);
    expect(report.importedCount).toBe(1);
    expect(report.rejectedCount).toBe(4);
    expect(state.userRoles).toHaveLength(1);
    expect(state.userDepartments).toHaveLength(1);
    expect(state.instructors).toHaveLength(2);
    expect(report.errors.map((e) => e.category)).toEqual([
      "DUPLICATE_EMPLOYEE_NUMBER",
      "DEPARTMENT_NOT_FOUND",
      "DUPLICATE_EMPLOYEE_NUMBER",
      "INVALID_DEGREE",
    ]);
  });

  it("rolls back created user when a subsequent step fails", async () => {
    state.failOnTable = "instructors";
    const csv = [
      "employee_number,full_name,department,academic_degree,specialization,email,phone",
      "DOC-9,د. فشل الإدراج,علوم الحاسوب,أستاذ مساعد,أمن المعلومات,fail@uniaxis.edu,777999000",
    ].join("\n");

    const report = await importDoctorsFromCsv({ actorId: "admin-1", csvContent: csv });
    expect(report.status).toBe("failed");
    expect(report.importedCount).toBe(0);
    expect(report.rejectedCount).toBe(1);
    expect(report.errors[0].category).toBe("DATABASE_ERROR");
    expect(state.users).toHaveLength(0);
    expect(state.userRoles).toHaveLength(0);
    expect(state.userDepartments).toHaveLength(0);
  });

  it("throws explicit error when doctor role is missing", async () => {
    state.roles = [{ id: "role-student", name: "student" }];
    const csv = [
      "employee_number,full_name,department,academic_degree,specialization,email,phone",
      "DOC-1,د. أحمد علي,علوم الحاسوب,أستاذ مشارك,الذكاء الاصطناعي,ahmed@uniaxis.edu,777111222",
    ].join("\n");

    await expect(importDoctorsFromCsv({ actorId: "admin-1", csvContent: csv })).rejects.toThrow();
  });
});

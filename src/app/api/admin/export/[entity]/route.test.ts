import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as exportRoute } from "./route";
import { GET as templateRoute } from "../templates/[entity]/route";
import { signAuthToken } from "@/lib/auth/sessionStore";

/**
 * اختبارات مسارَي التصدير والقوالب: رمز حقيقي موقّع بسرّ اختبار
 * وعميل admin في الذاكرة فوق جداول ممثلة — بوابة الدور ونطاق القسم
 * والتسجيل في audit_logs والرفض بلا صلاحية تمر كلها بالكود نفسه،
 * بلا قاعدة حقيقية.
 */
vi.mock("@/lib/supabase/admin", () => ({ getAdminClient: vi.fn() }));

import { getAdminClient } from "@/lib/supabase/admin";

const mockedGetAdminClient = vi.mocked(getAdminClient);

type Row = Record<string, unknown>;

function makeMockClient(db: Record<string, Row[]>): SupabaseClient {
  const client = {
    from(table: string) {
      db[table] ??= [];
      let rows = db[table];
      const builder = {
        select() {
          return builder;
        },
        eq(column: string, value: unknown) {
          rows = rows.filter((row) => row[column] === value);
          return builder;
        },
        in(column: string, values: unknown[]) {
          rows = rows.filter((row) => values.includes(row[column]));
          return builder;
        },
        range(from: number, to: number) {
          return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
        },
        insert(payload: Row | Row[]) {
          const items = Array.isArray(payload) ? payload : [payload];
          for (const item of items) db[table].push({ ...item });
          return Promise.resolve({ data: null, error: null });
        },
        then(resolve: (value: { data: Row[]; error: null }) => void) {
          resolve({ data: rows, error: null });
        },
      };
      return builder;
    },
  };
  return client as unknown as SupabaseClient;
}

function seedDb(): Record<string, Row[]> {
  return {
    roles: [
      { id: "role-admin", name: "admin" },
      { id: "role-supervisor", name: "supervisor" },
      { id: "role-student", name: "student" },
    ],
    user_roles: [
      { user_id: "admin-1", role_id: "role-admin" },
      { user_id: "sup-1", role_id: "role-supervisor" },
      { user_id: "student-1", role_id: "role-student" },
    ],
    user_departments: [{ user_id: "sup-1", department_id: "dept-it" }],
    academic_departments: [
      { id: "dept-it", code: "IT", name: "تقنية المعلومات" },
      { id: "dept-cs", code: "CS", name: "علوم الحاسوب" },
    ],
    users: [
      { id: "u-1", full_name: "طالب أول", email: "s1@uniaxis.edu", phone: "770000001" },
      { id: "u-2", full_name: "طالب ثانٍ", email: "s2@uniaxis.edu", phone: "770000002" },
    ],
    students: [
      {
        id: "st-1",
        user_id: "u-1",
        student_number: "20260001",
        academic_status: "active",
        academic_level: 1,
      },
      {
        id: "st-2",
        user_id: "u-2",
        student_number: "20260002",
        academic_status: "active",
        academic_level: 2,
      },
    ],
    instructors: [],
    courses: [
      {
        id: "c-1",
        department_id: "dept-it",
        course_code: "IT101",
        title: "مقدمة تقنية المعلومات",
        title_en: "Intro to IT",
        credit_hours: 3,
        course_type: "theory",
        academic_level: 1,
        status: "active",
      },
    ],
    audit_logs: [],
  };
}

// عضوية قسم الطالب الثاني في علوم الحاسوب والأول في تقنية المعلومات.
function seedWithStudentDepartments(): Record<string, Row[]> {
  const db = seedDb();
  db.user_departments.push(
    { user_id: "u-1", department_id: "dept-it" },
    { user_id: "u-2", department_id: "dept-cs" },
  );
  return db;
}

function tokenFor(userId: string): string {
  return signAuthToken({ userId, sessionId: `sess-${userId}` }).token;
}

function request(path: string, userId?: string): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    headers: userId ? { authorization: `Bearer ${tokenFor(userId)}` } : {},
  });
}

function context(entity: string) {
  return { params: Promise.resolve({ entity }) };
}

beforeEach(() => {
  process.env.AUTH_SECRET = "export-route-test-secret";
});

afterEach(() => {
  delete process.env.AUTH_SECRET;
  vi.clearAllMocks();
});

describe("GET /api/admin/export/[entity]", () => {
  it("بلا رمز يُرفض 401 ولا يُسجَّل شيء", async () => {
    const db = seedWithStudentDepartments();
    mockedGetAdminClient.mockReturnValue(makeMockClient(db));
    const response = await exportRoute(request("/api/admin/export/students"), context("students"));
    expect(response.status).toBe(401);
    expect(db.audit_logs).toHaveLength(0);
  });

  it("دور الطالب يُرفض 403 قبل أي بيانات", async () => {
    const db = seedWithStudentDepartments();
    mockedGetAdminClient.mockReturnValue(makeMockClient(db));
    const response = await exportRoute(
      request("/api/admin/export/students", "student-1"),
      context("students"),
    );
    expect(response.status).toBe(403);
    expect(db.audit_logs).toHaveLength(0);
  });

  it("المدير يصدّر الكل ويُسجَّل التصدير في audit_logs", async () => {
    const db = seedWithStudentDepartments();
    mockedGetAdminClient.mockReturnValue(makeMockClient(db));
    const response = await exportRoute(
      request("/api/admin/export/students?format=csv", "admin-1"),
      context("students"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("x-export-row-count")).toBe("2");
    const body = await response.text();
    expect(body).toContain("20260001");
    expect(body).toContain("20260002");
    expect(db.audit_logs).toHaveLength(1);
    expect(db.audit_logs[0]).toMatchObject({
      actor_id: "admin-1",
      action: "students.exported.csv",
      entity_type: "students",
      result: "success",
    });
  });

  it("المشرف يصدّر قسمه فقط", async () => {
    const db = seedWithStudentDepartments();
    mockedGetAdminClient.mockReturnValue(makeMockClient(db));
    const response = await exportRoute(
      request("/api/admin/export/students", "sup-1"),
      context("students"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("x-export-row-count")).toBe("1");
    const body = await response.text();
    expect(body).toContain("20260001");
    expect(body).not.toContain("20260002");
  });

  it("المشرف يطلب قسمًا خارج نطاقه فيُرفض 403", async () => {
    const db = seedWithStudentDepartments();
    mockedGetAdminClient.mockReturnValue(makeMockClient(db));
    const response = await exportRoute(
      request("/api/admin/export/students?department_id=dept-cs", "sup-1"),
      context("students"),
    );
    expect(response.status).toBe(403);
    expect(db.audit_logs).toHaveLength(0);
  });

  it("كيان غير معروف 404 وصيغة غير معتمدة 422", async () => {
    const db = seedWithStudentDepartments();
    mockedGetAdminClient.mockReturnValue(makeMockClient(db));
    const unknown = await exportRoute(
      request("/api/admin/export/grades", "admin-1"),
      context("grades"),
    );
    expect(unknown.status).toBe(404);
    const badFormat = await exportRoute(
      request("/api/admin/export/courses?format=pdf", "admin-1"),
      context("courses"),
    );
    expect(badFormat.status).toBe(422);
    expect(db.audit_logs).toHaveLength(0);
  });

  it("تصدير المقررات XLSX يعيد ملفًا بثنائيته وترويسة تنزيل", async () => {
    const db = seedWithStudentDepartments();
    mockedGetAdminClient.mockReturnValue(makeMockClient(db));
    const response = await exportRoute(
      request("/api/admin/export/courses?format=xlsx", "admin-1"),
      context("courses"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("spreadsheetml");
    expect(response.headers.get("content-disposition")).toContain("courses-export-");
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes.subarray(0, 2).toString()).toBe("PK");
    expect(db.audit_logs[0]).toMatchObject({ action: "courses.exported.xlsx" });
  });
});

describe("GET /api/admin/export/templates/[entity]", () => {
  it("قالب المقررات يُنزَّل بترويساته وصف المثال", async () => {
    const db = seedWithStudentDepartments();
    mockedGetAdminClient.mockReturnValue(makeMockClient(db));
    const response = await templateRoute(
      request("/api/admin/export/templates/courses", "sup-1"),
      context("courses"),
    );
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain("course_code,title,title_en,department,credit_hours");
    expect(body).toContain("(مثال)");
  });

  it("القالب مقيد بالدور نفسه: الطالب يُرفض 403", async () => {
    const db = seedWithStudentDepartments();
    mockedGetAdminClient.mockReturnValue(makeMockClient(db));
    const response = await templateRoute(
      request("/api/admin/export/templates/students", "student-1"),
      context("students"),
    );
    expect(response.status).toBe(403);
  });
});

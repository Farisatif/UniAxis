import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listDoctors, POST as createDoctor } from "./route";
import { GET as getDoctor, PATCH as patchDoctor } from "./[id]/route";
import { POST as postStatus } from "./[id]/status/route";
import { signAuthToken } from "@/lib/auth/sessionStore";

/**
 * اختبارات مسارات /api/doctors: رمز حقيقي موقّع بسرّ اختبار وعميل
 * admin في الذاكرة — بوابة الدور ونطاق القسم والفلاتر والإضافة
 * والتعديل والملف المصغر والإيقاف/التفعيل تمرّ كلها بخدمة الدكاترة
 * المعتمدة نفسها فوق الجداول الممثلة، بلا قاعدة حقيقية.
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
      const filters: Array<[string, unknown]> = [];
      let pendingUpdate: Row | null = null;
      let pendingDelete = false;
      const matches = (row: Row) => filters.every(([col, val]) => row[col] === val);
      const builder = {
        select() {
          return builder;
        },
        eq(column: string, value: unknown) {
          filters.push([column, value]);
          rows = rows.filter((row) => row[column] === value);
          return builder;
        },
        in(column: string, values: unknown[]) {
          rows = rows.filter((row) => values.includes(row[column]));
          return builder;
        },
        order(column: string, options?: { ascending?: boolean }) {
          const sign = options?.ascending === false ? -1 : 1;
          rows = [...rows].sort(
            (a, b) => sign * String(a[column] ?? "").localeCompare(String(b[column] ?? "")),
          );
          return builder;
        },
        maybeSingle() {
          return Promise.resolve({ data: rows[0] ?? null, error: null });
        },
        insert(payload: Row | Row[]) {
          const items = Array.isArray(payload) ? payload : [payload];
          for (const item of items) db[table].push({ ...item });
          return Promise.resolve({ data: null, error: null });
        },
        update(patch: Row) {
          pendingUpdate = patch;
          return builder;
        },
        delete() {
          pendingDelete = true;
          return builder;
        },
        then(resolve: (value: { data: Row[]; error: null }) => void) {
          if (pendingUpdate) {
            for (const row of db[table]) {
              if (matches(row)) Object.assign(row, pendingUpdate);
            }
          }
          if (pendingDelete) {
            db[table] = db[table].filter((row) => !matches(row));
          }
          resolve({ data: rows, error: null });
        },
      };
      return builder;
    },
  };
  return client as unknown as SupabaseClient;
}

function isoDaysFromToday(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

function seedDb(): Record<string, Row[]> {
  return {
    roles: [
      { id: "role-admin", name: "admin" },
      { id: "role-head", name: "head" },
      { id: "role-student", name: "student" },
    ],
    user_roles: [{ user_id: "actor-1", role_id: "role-head" }],
    academic_departments: [
      { id: "dept-cs", code: "CS", name: "علوم الحاسب" },
      { id: "dept-math", code: "MATH", name: "الرياضيات" },
    ],
    user_departments: [
      { user_id: "actor-1", department_id: "dept-cs", membership_status: "active" },
      { user_id: "doc-user-1", department_id: "dept-cs", membership_status: "active" },
      { user_id: "doc-user-2", department_id: "dept-cs", membership_status: "active" },
      { user_id: "doc-user-3", department_id: "dept-math", membership_status: "active" },
    ],
    users: [
      { id: "doc-user-1", full_name: "أحمد الحداد", email: "ahmad@uni.edu", status: "active" },
      { id: "doc-user-2", full_name: "سارة النجار", email: "sara@uni.edu", status: "pending" },
      { id: "doc-user-3", full_name: "خالد الرياضي", email: "khaled@uni.edu", status: "active" },
    ],
    instructors: [
      {
        id: "inst-1",
        user_id: "doc-user-1",
        employee_number: "EMP-1",
        specialization: "شبكات",
        academic_degree: "أستاذ مشارك",
        academic_status: "active",
      },
      {
        id: "inst-2",
        user_id: "doc-user-2",
        employee_number: "EMP-2",
        specialization: "ذكاء اصطناعي",
        academic_degree: "دكتوراه",
        academic_status: "suspended",
      },
      {
        id: "inst-3",
        user_id: "doc-user-3",
        employee_number: "EMP-3",
        specialization: "جبر",
        academic_degree: "أستاذ",
        academic_status: "active",
      },
    ],
    academic_terms: [
      {
        id: "term-current",
        name: "الفصل الحالي",
        start_date: isoDaysFromToday(-30),
        end_date: isoDaysFromToday(60),
      },
      {
        id: "term-old",
        name: "فصل سابق",
        start_date: isoDaysFromToday(-200),
        end_date: isoDaysFromToday(-120),
      },
    ],
    courses: [
      { id: "course-1", course_code: "CS101", title: "شبكات الحاسب", department_id: "dept-cs" },
    ],
    course_sections: [
      { id: "sec-1", course_id: "course-1", term_id: "term-current", section_code: "A" },
      { id: "sec-old", course_id: "course-1", term_id: "term-old", section_code: "A" },
    ],
    instructor_assignments: [
      {
        id: "asg-1",
        instructor_id: "inst-1",
        section_id: "sec-1",
        assignment_type: "primary",
        status: "active",
      },
      {
        id: "asg-old",
        instructor_id: "inst-1",
        section_id: "sec-old",
        assignment_type: "primary",
        status: "active",
      },
    ],
    student_enrollments: [
      { id: "enr-1", student_id: "stu-1", section_id: "sec-1", status: "active" },
      { id: "enr-2", student_id: "stu-2", section_id: "sec-1", status: "active" },
      { id: "enr-3", student_id: "stu-3", section_id: "sec-1", status: "withdrawn" },
    ],
    audit_logs: [],
    audit_changes: [],
  };
}

let db: Record<string, Row[]>;

function setActor(roleId: string, departmentIds: string[] = ["dept-cs"]): string {
  db.user_roles = [{ user_id: "actor-1", role_id: roleId }];
  db.user_departments = [
    ...departmentIds.map((departmentId) => ({
      user_id: "actor-1",
      department_id: departmentId,
      membership_status: "active",
    })),
    ...db.user_departments.filter((row) => row.user_id !== "actor-1"),
  ];
  return signAuthToken({ userId: "actor-1", sessionId: `sess-${roleId}` }).token;
}

function request(
  path: string,
  token?: string,
  init: { method?: string; body?: unknown } = {},
): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method: init.method ?? "GET",
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  process.env.AUTH_SECRET = "doctors-screen-test-secret";
  db = seedDb();
  mockedGetAdminClient.mockReturnValue(makeMockClient(db));
});

afterEach(() => {
  delete process.env.AUTH_SECRET;
  vi.clearAllMocks();
});

describe("GET /api/doctors — بوابة ونطاق وفلاتر", () => {
  it("يرفض بلا رمز 401 ودور طالب 403", async () => {
    expect((await listDoctors(request("/api/doctors"))).status).toBe(401);
    const student = setActor("role-student");
    expect((await listDoctors(request("/api/doctors", student))).status).toBe(403);
  });

  it("رئيس القسم يرى قسمه فقط وأقسام/درجات نطاقه", async () => {
    const head = setActor("role-head");
    const response = await listDoctors(request("/api/doctors", head));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.doctors.map((d: Row) => d.id).sort()).toEqual(["inst-1", "inst-2"]);
    expect(body.departments.map((d: Row) => d.id)).toEqual(["dept-cs"]);
    expect(body.degrees).toEqual(["أستاذ مشارك", "دكتوراه"]);
    expect(body.scope).toEqual({ isAdmin: false, departmentIds: ["dept-cs"] });
  });

  it("المدير يرى كل الأقسام، وفلتر قسم خارج نطاق الرئيس لا يتجاوز النطاق", async () => {
    const admin = setActor("role-admin", []);
    const adminBody = await (await listDoctors(request("/api/doctors", admin))).json();
    expect(adminBody.total).toBe(3);
    expect(adminBody.departments).toHaveLength(2);

    const head = setActor("role-head");
    const headBody = await (
      await listDoctors(request("/api/doctors?departmentId=dept-math", head))
    ).json();
    expect(headBody.doctors).toEqual([]);
  });

  it("بحث بالاسم وتصفية درجة وحالة وفرز اسم تنازلي", async () => {
    const admin = setActor("role-admin", []);
    const search = await (await listDoctors(request("/api/doctors?search=أحمد", admin))).json();
    expect(search.doctors.map((d: Row) => d.id)).toEqual(["inst-1"]);

    const degree = await (await listDoctors(request("/api/doctors?degree=دكتوراه", admin))).json();
    expect(degree.doctors.map((d: Row) => d.id)).toEqual(["inst-2"]);

    const status = await (
      await listDoctors(request("/api/doctors?status=suspended", admin))
    ).json();
    expect(status.doctors.map((d: Row) => d.id)).toEqual(["inst-2"]);

    const sorted = await (
      await listDoctors(request("/api/doctors?sort=name&dir=desc", admin))
    ).json();
    const names = sorted.doctors.map((d: Row) => d.fullName);
    expect(names).toEqual([...names].sort((a, b) => b.localeCompare(a, "ar")));
  });
});

describe("POST /api/doctors — إضافة تظهر في الفلاتر", () => {
  const newDoctor = {
    fullName: "ليلى المنصور",
    employeeNumber: "EMP-9",
    email: "layla@uni.edu",
    specialization: "أمن معلومات",
    academicDegree: "ماجستير",
    departmentId: "dept-cs",
  };

  it("إضافة داخل النطاق 201 ثم تظهر في القائمة وفلتر درجتها وخيارات الدرجات", async () => {
    const head = setActor("role-head");
    const created = await createDoctor(
      request("/api/doctors", head, { method: "POST", body: newDoctor }),
    );
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.doctor.fullName).toBe("ليلى المنصور");
    expect(createdBody.doctor.department.id).toBe("dept-cs");

    const list = await (await listDoctors(request("/api/doctors", head))).json();
    expect(list.doctors.some((d: Row) => d.id === createdBody.doctor.id)).toBe(true);
    expect(list.degrees).toContain("ماجستير");

    const filtered = await (await listDoctors(request("/api/doctors?degree=ماجستير", head))).json();
    expect(filtered.doctors.map((d: Row) => d.id)).toEqual([createdBody.doctor.id]);
  });

  it("إضافة خارج نطاق القسم 403، وحقول ناقصة/بريد خاطئ 422 بأخطاء حقول", async () => {
    const head = setActor("role-head");
    const outside = await createDoctor(
      request("/api/doctors", head, {
        method: "POST",
        body: { ...newDoctor, departmentId: "dept-math" },
      }),
    );
    expect(outside.status).toBe(403);

    const invalid = await createDoctor(
      request("/api/doctors", head, {
        method: "POST",
        body: { fullName: "ليلى", email: "bad" },
      }),
    );
    expect(invalid.status).toBe(422);
    const invalidBody = await invalid.json();
    expect(invalidBody.details.map((d: Row) => d.field)).toContain("employeeNumber");
    expect(invalidBody.details.map((d: Row) => d.field)).toContain("email");
  });

  it("رقم وظيفي مكرر 409 بخطأ حقل employeeNumber", async () => {
    const head = setActor("role-head");
    const duplicate = await createDoctor(
      request("/api/doctors", head, {
        method: "POST",
        body: { ...newDoctor, employeeNumber: "EMP-1" },
      }),
    );
    expect(duplicate.status).toBe(409);
    const body = await duplicate.json();
    expect(body.details[0].field).toBe("employeeNumber");
  });
});

describe("PATCH /api/doctors/[id] — تعديل ينعكس ونقل موثق", () => {
  const editBody = {
    fullName: "أحمد الحداد",
    employeeNumber: "EMP-1",
    email: "ahmad@uni.edu",
    specialization: "شبكات متقدمة",
    academicDegree: "أستاذ مشارك",
    departmentId: "dept-math",
    transferReason: "إعادة توزيع أعضاء هيئة التدريس",
  };

  it("تعديل القسم ينعكس في القائمة وفلتر القسم الجديد", async () => {
    const admin = setActor("role-admin", []);
    const patched = await patchDoctor(
      request("/api/doctors/inst-1", admin, { method: "PATCH", body: editBody }),
      ctx("inst-1"),
    );
    expect(patched.status).toBe(200);
    const patchedBody = await patched.json();
    expect(patchedBody.doctor.department.id).toBe("dept-math");
    expect(patchedBody.doctor.specialization).toBe("شبكات متقدمة");

    const mathList = await (
      await listDoctors(request("/api/doctors?departmentId=dept-math", admin))
    ).json();
    expect(mathList.doctors.map((d: Row) => d.id).sort()).toEqual(["inst-1", "inst-3"]);
  });

  it("نقل بلا سبب 422 transferReason، وتغيير الرقم الوظيفي 422 employeeNumber", async () => {
    const admin = setActor("role-admin", []);
    const noReason = await patchDoctor(
      request("/api/doctors/inst-1", admin, {
        method: "PATCH",
        body: { ...editBody, transferReason: "" },
      }),
      ctx("inst-1"),
    );
    expect(noReason.status).toBe(422);
    expect((await noReason.json()).details[0].field).toBe("transferReason");

    const renumber = await patchDoctor(
      request("/api/doctors/inst-1", admin, {
        method: "PATCH",
        body: { ...editBody, departmentId: "dept-cs", employeeNumber: "EMP-100" },
      }),
      ctx("inst-1"),
    );
    expect(renumber.status).toBe(422);
    expect((await renumber.json()).details[0].field).toBe("employeeNumber");
  });

  it("رئيس قسم يعدّل دكتورًا خارج قسمه 404، وينقله خارج نطاقه 403", async () => {
    const head = setActor("role-head");
    const outside = await patchDoctor(
      request("/api/doctors/inst-3", head, {
        method: "PATCH",
        body: { ...editBody, employeeNumber: "EMP-3", departmentId: "dept-math" },
      }),
      ctx("inst-3"),
    );
    expect(outside.status).toBe(404);

    const moveOut = await patchDoctor(
      request("/api/doctors/inst-1", head, { method: "PATCH", body: editBody }),
      ctx("inst-1"),
    );
    expect(moveOut.status).toBe(403);
  });
});

describe("GET /api/doctors/[id] — ملف مصغر", () => {
  it("مقررات الفصل الحالي وعدد الطلاب وحالة الدخول والروابط", async () => {
    const head = setActor("role-head");
    const response = await getDoctor(request("/api/doctors/inst-1", head), ctx("inst-1"));
    expect(response.status).toBe(200);
    const { doctor } = await response.json();
    expect(doctor.currentCourses).toHaveLength(1);
    expect(doctor.currentCourses[0].courseTitle).toBe("شبكات الحاسب");
    expect(doctor.currentCourses[0].studentsCount).toBe(2);
    expect(doctor.totalStudents).toBe(2);
    expect(doctor.loginStatus).toBe("active");
    expect(doctor.links.schedule).toContain("instructorId=inst-1");
    expect(doctor.links.lectures).toContain("instructorId=inst-1");
    expect(doctor.links.userManagement).toBeNull();
  });

  it("رابط إدارة المستخدمين للمدير فقط، وخارج النطاق 404", async () => {
    const admin = setActor("role-admin", []);
    const { doctor } = await (
      await getDoctor(request("/api/doctors/inst-1", admin), ctx("inst-1"))
    ).json();
    expect(doctor.links.userManagement).toBe("/admin/users?userId=doc-user-1");

    const head = setActor("role-head");
    expect((await getDoctor(request("/api/doctors/inst-3", head), ctx("inst-3"))).status).toBe(404);
  });
});

describe("POST /api/doctors/[id]/status — إيقاف/تفعيل بلا حذف", () => {
  it("إيقاف بسبب ينعكس في فلتر الحالة ثم تفعيل يعيده", async () => {
    const head = setActor("role-head");
    const suspended = await postStatus(
      request("/api/doctors/inst-1/status", head, {
        method: "POST",
        body: { status: "suspended", reason: "إجازة بدون راتب — قرار إداري" },
      }),
      ctx("inst-1"),
    );
    expect(suspended.status).toBe(200);
    expect((await suspended.json()).doctor.status).toBe("suspended");

    const filtered = await (
      await listDoctors(request("/api/doctors?status=suspended", head))
    ).json();
    expect(filtered.doctors.map((d: Row) => d.id).sort()).toEqual(["inst-1", "inst-2"]);

    const activated = await postStatus(
      request("/api/doctors/inst-1/status", head, {
        method: "POST",
        body: { status: "active", reason: "انتهى سبب الإيقاف" },
      }),
      ctx("inst-1"),
    );
    expect((await activated.json()).doctor.status).toBe("active");
  });

  it("بلا سبب 422، وحالة inactive من الشاشة 422، وخارج النطاق 404", async () => {
    const head = setActor("role-head");
    const noReason = await postStatus(
      request("/api/doctors/inst-1/status", head, {
        method: "POST",
        body: { status: "suspended" },
      }),
      ctx("inst-1"),
    );
    expect(noReason.status).toBe(422);
    expect((await noReason.json()).details[0].field).toBe("reason");

    const inactive = await postStatus(
      request("/api/doctors/inst-1/status", head, {
        method: "POST",
        body: { status: "inactive", reason: "حذف مقنّع" },
      }),
      ctx("inst-1"),
    );
    expect(inactive.status).toBe(422);

    const outside = await postStatus(
      request("/api/doctors/inst-3/status", head, {
        method: "POST",
        body: { status: "suspended", reason: "خارج النطاق" },
      }),
      ctx("inst-3"),
    );
    expect(outside.status).toBe(404);
  });
});

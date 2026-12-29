import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { scopeFromActor } from "./departmentIsolation";
import { createResourceHandlers } from "./resourceHandlers";
import { InMemoryResourceRepository } from "./resourceRepository";
import { RESOURCE_SPECS, specByPath } from "./resources";

/**
 * اختبارات مهمة «إنشاء API Endpoints»: دورة CRUD كاملة لكل مورد أساسي
 * فوق مستودع ذاكرة، ورفض المدخل الناقص، والمعرف غير الموجود، وشكل
 * الردود الموحد في النجاح والخطأ (معايير قبول المهمة حرفيًا).
 * التخويل هنا مدير نظام (نطاق عالمي) للاختبار؛ بوابة المصادقة الحية وعزل
 * الأقسام يُختبران في authorize.test.ts وdepartmentIsolation.test.ts.
 */
const allowAll = async () => scopeFromActor("test-admin", ["admin"], []);

function req(method: string, body?: unknown): NextRequest {
  return new NextRequest("http://localhost/api/test", {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

const VALID_INPUT: Record<string, Record<string, unknown>> = {
  departments: { code: "IT", name: "تقنية المعلومات", status: "active" },
  courses: {
    department_id: "dept-1",
    course_code: "IT101",
    title: "مقدمة في تقنية المعلومات",
    credit_hours: 3,
    status: "active",
  },
  sections: { course_id: "course-1", term_id: "term-1", section_code: "105", status: "active" },
  schedules: {
    section_id: "section-1",
    instructor_id: "doctor-1",
    room_id: "room-1",
    starts_at: "2026-12-29T08:00:00.000Z",
    ends_at: "2026-12-29T09:30:00.000Z",
    status: "scheduled",
  },
  rooms: {
    department_id: "dept-1",
    code: "A101",
    name: "قاعة 101",
    capacity: 40,
    status: "active",
  },
  students: { user_id: "user-1", student_number: "2024001", academic_status: "active" },
  users: { full_name: "طالب تجريبي", email: "student@example.edu", status: "active" },
};

describe.each(RESOURCE_SPECS.map((s) => s.path))("مورد %s", (path) => {
  const spec = specByPath(path);

  it("دورة كاملة: إنشاء ← قراءة قائمة وعنصر ← تعديل ← حذف ← 404", async () => {
    const handlers = createResourceHandlers(spec, new InMemoryResourceRepository(spec), allowAll);

    const created = await handlers.collection.POST(req("POST", VALID_INPUT[path]));
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.success).toBe(true);
    expect(createdBody.code).toBe("CREATED");
    expect(createdBody.data.id).toBeTruthy();
    expect(createdBody.meta.requestId).toBeTruthy();
    const id = createdBody.data.id as string;

    const list = await handlers.collection.GET(req("GET"));
    expect(list.status).toBe(200);
    const listBody = await list.json();
    expect(listBody.success).toBe(true);
    expect(listBody.data).toHaveLength(1);
    expect(listBody.meta.total).toBe(1);

    const one = await handlers.item.GET(req("GET"), ctx(id));
    expect(one.status).toBe(200);
    expect((await one.json()).data.id).toBe(id);

    const patched = await handlers.item.PATCH(
      req("PATCH", { [spec.fields[0].name]: VALID_INPUT[path][spec.fields[0].name] }),
      ctx(id),
    );
    expect(patched.status).toBe(200);

    const removed = await handlers.item.DELETE(req("DELETE"), ctx(id));
    expect(removed.status).toBe(204);
    expect(await removed.text()).toBe("");

    const gone = await handlers.item.GET(req("GET"), ctx(id));
    expect(gone.status).toBe(404);
    const goneBody = await gone.json();
    expect(goneBody.success).toBe(false);
    expect(goneBody.error.code).toBe("NOT_FOUND");
    expect(goneBody.error.httpStatus).toBe(404);
    expect(goneBody.requestId).toBeTruthy();
  });

  it("يرفض الطلب الناقص بـ422 وتفاصيل لكل حقل مطلوب", async () => {
    const handlers = createResourceHandlers(spec, new InMemoryResourceRepository(spec), allowAll);
    const res = await handlers.collection.POST(req("POST", {}));
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("VALIDATION_FAILED");
    const required = spec.fields.filter((f) => f.required).map((f) => f.name);
    expect(body.error.details.map((d: { field: string }) => d.field).sort()).toEqual(
      required.sort(),
    );
    for (const detail of body.error.details) {
      expect(detail.message).toContain("مطلوب");
    }
  });

  it("المعرف غير الموجود في التعديل والحذف يعيد 404", async () => {
    const handlers = createResourceHandlers(spec, new InMemoryResourceRepository(spec), allowAll);
    const put = await handlers.item.PUT(req("PUT", VALID_INPUT[path]), ctx("missing-id"));
    expect(put.status).toBe(404);
    const del = await handlers.item.DELETE(req("DELETE"), ctx("missing-id"));
    expect(del.status).toBe(404);
  });
});

describe("التحقق من المدخلات", () => {
  it("يرفض قيمة enum غير مسموحة وساعات خارج النطاق وبريدًا فاسدًا", async () => {
    const courses = createResourceHandlers(
      specByPath("courses"),
      new InMemoryResourceRepository(specByPath("courses")),
      allowAll,
    );
    const bad = await courses.collection.POST(
      req("POST", { ...VALID_INPUT.courses, credit_hours: 9, status: "open" }),
    );
    expect(bad.status).toBe(422);
    const fields = (await bad.json()).error.details.map((d: { field: string }) => d.field);
    expect(fields.sort()).toEqual(["credit_hours", "status"]);

    const users = createResourceHandlers(
      specByPath("users"),
      new InMemoryResourceRepository(specByPath("users")),
      allowAll,
    );
    const badEmail = await users.collection.POST(
      req("POST", { full_name: "س", email: "not-an-email" }),
    );
    expect(badEmail.status).toBe(422);
  });

  it("يسقط الحقول الخارجية ومنها password_hash", async () => {
    const spec = specByPath("users");
    const handlers = createResourceHandlers(spec, new InMemoryResourceRepository(spec), allowAll);
    const res = await handlers.collection.POST(
      req("POST", { ...VALID_INPUT.users, password_hash: "secret", is_admin: true }),
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.data.password_hash).toBeUndefined();
    expect(body.data.is_admin).toBeUndefined();
  });

  it("جسم غير JSON يعيد 400 بالغلاف الموحد", async () => {
    const spec = specByPath("departments");
    const handlers = createResourceHandlers(spec, new InMemoryResourceRepository(spec), allowAll);
    const res = await handlers.collection.POST(
      new NextRequest("http://localhost/api/departments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{broken",
      }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("BAD_REQUEST");
  });
});

describe("بوابة المصادقة الافتراضية", () => {
  it("بلا رمز دخول يعيد 401 UNAUTHENTICATED", async () => {
    const spec = specByPath("students");
    const handlers = createResourceHandlers(spec, new InMemoryResourceRepository(spec));
    const res = await handlers.collection.GET(req("GET"));
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("UNAUTHENTICATED");
  });
});

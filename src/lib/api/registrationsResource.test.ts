import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { scopeFromActor } from "./departmentIsolation";
import { createDepartmentResolver, createReferenceDepartmentResolver } from "./recordDepartments";
import { createResourceHandlers } from "./resourceHandlers";
import { InMemoryResourceRepository } from "./resourceRepository";
import { specByPath } from "./resources";

/**
 * اختبارات مورد التسجيلات (قضية GitHub #32) فوق معالجات الموارد
 * القائمة: بحث/تصفية بمعلمات الاستعلام، رفض حالة خارج
 * enrollment_status، واشتقاق قسم التسجيل من شعبة مقرره لعزل
 * الأقسام — كله فوق ذاكرة/عميل وهمي، لا قاعدة حقيقية.
 */

const allowAll = async () => scopeFromActor("test-admin", ["admin"], []);
const spec = specByPath("registrations");

function req(method: string, url: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("مورد التسجيلات — بحث وتصفية وحالة", () => {
  it("يصفّي القائمة بالحالة والطالب ويبحث نصيًا", async () => {
    const handlers = createResourceHandlers(spec, new InMemoryResourceRepository(spec), allowAll);
    await handlers.collection.POST(
      req("POST", "http://localhost/api/registrations", {
        student_id: "student-1",
        section_id: "section-1",
        status: "enrolled",
        enrolled_at: "2026-12-27T10:00:00.000Z",
      }),
    );
    await handlers.collection.POST(
      req("POST", "http://localhost/api/registrations", {
        student_id: "student-2",
        section_id: "section-1",
        status: "withdrawn",
        enrolled_at: "2026-12-27T11:00:00.000Z",
      }),
    );

    const byStatus = await handlers.collection.GET(
      req("GET", "http://localhost/api/registrations?status=withdrawn"),
    );
    const byStatusBody = await byStatus.json();
    expect(byStatusBody.data).toHaveLength(1);
    expect(byStatusBody.data[0].student_id).toBe("student-2");

    const byStudent = await handlers.collection.GET(
      req("GET", "http://localhost/api/registrations?student_id=student-1"),
    );
    expect((await byStudent.json()).data).toHaveLength(1);

    const byQuery = await handlers.collection.GET(
      req("GET", "http://localhost/api/registrations?q=student-2"),
    );
    expect((await byQuery.json()).meta.total).toBe(1);
  });

  it("يرفض حالة تسجيل خارج قيم enrollment_status المعرفة", async () => {
    const handlers = createResourceHandlers(spec, new InMemoryResourceRepository(spec), allowAll);
    const res = await handlers.collection.POST(
      req("POST", "http://localhost/api/registrations", {
        student_id: "student-1",
        section_id: "section-1",
        status: "open",
      }),
    );
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.details[0].field).toBe("status");
  });
});

describe("اشتقاق قسم التسجيل — من شعبة مقرره", () => {
  function fakeClient(tables: Record<string, Array<Record<string, unknown>>>) {
    return {
      from: (table: string) => ({
        select: () => ({
          in: async (column: string, values: unknown[]) => ({
            data: (tables[table] ?? []).filter((row) => values.includes(row[column])),
            error: null,
          }),
        }),
      }),
    } as never;
  }

  it("التسجيل ومرجع جسمه يُشتقان عبر الشعبة ثم المقرر", async () => {
    const client = fakeClient({
      course_sections: [{ id: "section-b", course_id: "course-b" }],
      courses: [{ id: "course-b", department_id: "dept-b" }],
    });
    const resolve = createDepartmentResolver(() => client);
    const rows = await resolve(spec, [
      { id: "reg-b", student_id: "student-1", section_id: "section-b" },
      { id: "reg-x", student_id: "student-1", section_id: "section-missing" },
    ]);
    expect(rows.get("reg-b")?.departmentIds).toEqual(["dept-b"]);
    expect(rows.get("reg-x")?.departmentIds).toEqual([null]);

    const reference = createReferenceDepartmentResolver(() => client);
    expect(await reference(spec, { section_id: "section-b" })).toEqual({
      departmentIds: ["dept-b"],
    });
    expect(await reference(spec, { student_id: "student-1" })).toBeNull();
  });
});

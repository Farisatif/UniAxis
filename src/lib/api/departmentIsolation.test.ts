import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { evaluateOperation, type Authorize } from "./authorize";
import { forbidden } from "@/lib/errors/app-error";
import {
  createIsolationGuard,
  createRepeatTracker,
  decideRecordAccess,
  scopeFromActor,
  type IsolationDenialEvent,
  type IsolationOperation,
} from "./departmentIsolation";
import { createIsolationAuditSink } from "./departmentIsolationAudit";
import { createDepartmentResolver, createReferenceDepartmentResolver } from "./recordDepartments";
import { createResourceHandlers } from "./resourceHandlers";
import { InMemoryResourceRepository } from "./resourceRepository";
import { specByPath } from "./resources";

/**
 * المصفوفة السلبية لمهمة «منع الوصول بين الأقسام» (26 ديسمبر 2026):
 * قسمان × جلب/تعديل/حذف/اعتماد/تصدير، رفض موحد لا يؤكد الوجود،
 * عملية جماعية تُرفض كلها، مرفق يرث قسم أبيه، وتسجيل تدقيقي مع
 * تنبيه مدير النظام عند التكرار. المنح/الصلاحية نفسها مختبرة في
 * authorize.test.ts (PR #63)؛ هنا طبقة عزل السجل وحدها فوقها.
 */
const DEPT_A = "dept-it";
const DEPT_B = "dept-cs";
const actorA = scopeFromActor("sup-a", ["supervisor"], [DEPT_A]);
const actorB = scopeFromActor("sup-b", ["supervisor"], [DEPT_B]);
const admin = scopeFromActor("admin-1", ["admin"], []);
const noDept = scopeFromActor("sup-none", ["supervisor"], []);

function collectingGuard() {
  const events: IsolationDenialEvent[] = [];
  const guard = createIsolationGuard({
    audit: (event) => {
      events.push(event);
    },
  });
  return { guard, events };
}

const OPERATIONS: IsolationOperation[] = ["read", "edit", "delete", "approve", "export"];

describe("مصفوفة سلبية — قسمان × جلب/تعديل/حذف/اعتماد/تصدير", () => {
  it.each(OPERATIONS)("%s: قسمه يمر وقسم آخر يُرفض في الاتجاهين", async (operation) => {
    const { guard, events } = collectingGuard();
    const recordA = { resource: "courses", recordId: "c-a", departmentIds: [DEPT_A] };
    const recordB = { resource: "courses", recordId: "c-b", departmentIds: [DEPT_B] };
    expect((await guard.check(actorA, operation, recordA)).allowed).toBe(true);
    expect((await guard.check(actorB, operation, recordB)).allowed).toBe(true);
    expect(await guard.check(actorA, operation, recordB)).toEqual({
      allowed: false,
      reason: "other_department",
    });
    expect(await guard.check(actorB, operation, recordA)).toEqual({
      allowed: false,
      reason: "other_department",
    });
    // كل محاولة عابرة مسجلة تدقيقيًا بعمليتها وسببها.
    expect(events).toHaveLength(2);
    expect(events.every((e) => e.operation === operation && e.reason === "other_department")).toBe(
      true,
    );
  });

  it("مدير النظام عالمي، وبلا قسم أو قسم مجهول رفض مغلق", () => {
    const recordB = { departmentIds: [DEPT_B] };
    expect(decideRecordAccess(admin, recordB).allowed).toBe(true);
    expect(decideRecordAccess(admin, { departmentIds: [] }).allowed).toBe(true);
    expect(decideRecordAccess(noDept, recordB)).toEqual({
      allowed: false,
      reason: "no_department",
    });
    expect(decideRecordAccess(actorA, { departmentIds: [null] })).toEqual({
      allowed: false,
      reason: "unknown_department",
    });
    expect(decideRecordAccess(actorA, { departmentIds: [] }).allowed).toBe(false);
  });

  it("عضوية شخص في قسمين: تقاطع واحد يكفي (any) وكل المراجع تلزم (all)", () => {
    const person = { departmentIds: [DEPT_A, DEPT_B], mode: "any" as const };
    expect(decideRecordAccess(actorA, person).allowed).toBe(true);
    const booking = { departmentIds: [DEPT_A, DEPT_B] };
    expect(decideRecordAccess(actorA, booking).allowed).toBe(false);
  });

  it("عملية جماعية فيها عنصر عابر تُرفض كلها برفض موحد وحدث تدقيق واحد", async () => {
    const { guard, events } = collectingGuard();
    await expect(
      guard.assertBulkVisible(
        actorA,
        "export",
        [
          { resource: "students", recordId: "s-a", departmentIds: [DEPT_A] },
          { resource: "students", recordId: "s-b", departmentIds: [DEPT_B] },
        ],
        "الطالب",
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND", httpStatus: 404 });
    expect(events).toHaveLength(1);
    expect(events[0].deniedCount).toBe(1);
    // كلها داخل النطاق تمر.
    await expect(
      guard.assertBulkVisible(
        actorA,
        "approve",
        [{ resource: "students", recordId: "s-a", departmentIds: [DEPT_A] }],
        "الطالب",
      ),
    ).resolves.toBeUndefined();
  });

  it("المرفق يرث قسم سجله الأب في الجلب والتصدير", async () => {
    const { guard, events } = collectingGuard();
    const parentB = { resource: "absence_excuses", recordId: "x-b", departmentIds: [DEPT_B] };
    await expect(guard.assertAttachmentVisible(actorA, "read", parentB)).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "المرفق المطلوب غير موجود.",
    });
    await expect(guard.assertAttachmentVisible(actorB, "export", parentB)).resolves.toBeUndefined();
    expect(events).toHaveLength(1);
    expect(events[0].resource).toBe("absence_excuses/attachments");
  });

  it("تنبيه مدير النظام عند بلوغ عتبة التكرار مرة واحدة", async () => {
    const events: IsolationDenialEvent[] = [];
    const guard = createIsolationGuard({
      audit: (event) => {
        events.push(event);
      },
      tracker: createRepeatTracker({ threshold: 3, windowMs: 60_000 }),
    });
    const recordB = { resource: "courses", recordId: "c-b", departmentIds: [DEPT_B] };
    for (let i = 0; i < 4; i++) await guard.check(actorA, "read", recordB);
    expect(events.map((e) => e.repeatCount)).toEqual([1, 2, 3, 4]);
    expect(events.map((e) => e.alertAdmin)).toEqual([false, false, true, false]);
  });
});

/** عميل Supabase وهمي يسجل الإدخالات ويرد صفوفًا ثابتة للاستعلامات. */
function fakeClient(tables: Record<string, Record<string, unknown>[]>) {
  const inserts: { table: string; rows: unknown }[] = [];
  const client = {
    from(table: string) {
      return {
        insert: async (rows: unknown) => {
          inserts.push({ table, rows });
          return { error: null };
        },
        select: () => ({
          eq: async (column: string, value: unknown) => ({
            data: (tables[table] ?? []).filter((row) => row[column] === value),
            error: null,
          }),
          in: async (column: string, values: unknown[]) => ({
            data: (tables[table] ?? []).filter((row) => values.includes(row[column])),
            error: null,
          }),
        }),
      };
    },
  };
  return { client: client as never, inserts };
}

describe("مصرف التدقيق الحي — audit_logs وتنبيه المدير", () => {
  it("كل رفض في audit_logs، والتنبيه إشعار لكل مدير نظام", async () => {
    const { client, inserts } = fakeClient({
      roles: [{ id: "role-admin", name: "admin" }],
      user_roles: [{ user_id: "admin-uuid", role_id: "role-admin" }],
    });
    const sink = createIsolationAuditSink(() => client);
    const base: IsolationDenialEvent = {
      at: "2026-12-26T12:00:00.000Z",
      userId: "sup-a",
      roleNames: ["supervisor"],
      actorDepartmentIds: [DEPT_A],
      operation: "read",
      resource: "courses",
      recordId: "c-b",
      targetDepartmentIds: [DEPT_B],
      reason: "other_department",
      repeatCount: 1,
      alertAdmin: false,
    };
    await sink(base);
    expect(inserts).toHaveLength(1);
    expect(inserts[0].table).toBe("audit_logs");
    expect(inserts[0].rows).toMatchObject({
      action: "cross_department_read_denied",
      entity_type: "courses",
      result: "failure",
    });
    await sink({ ...base, repeatCount: 3, alertAdmin: true });
    const notification = inserts.find((i) => i.table === "notifications");
    expect(notification?.rows).toMatchObject([
      { recipient_id: "admin-uuid", type: "cross_department_access_alert" },
    ]);
  });
});

describe("اشتقاق قسم السجل — شعبة عبر مقررها وشخص عبر عضويته", () => {
  it("sections/students/users تُشتق كما في SQL العزل", async () => {
    const { client } = fakeClient({
      courses: [{ id: "course-b", department_id: DEPT_B }],
      user_departments: [
        { user_id: "user-ab", department_id: DEPT_A },
        { user_id: "user-ab", department_id: DEPT_B },
      ],
    });
    const resolve = createDepartmentResolver(() => client);
    const sections = await resolve(specByPath("sections"), [
      { id: "sec-b", course_id: "course-b" },
      { id: "sec-x", course_id: "course-missing" },
    ]);
    expect(sections.get("sec-b")?.departmentIds).toEqual([DEPT_B]);
    expect(sections.get("sec-x")?.departmentIds).toEqual([null]);
    const students = await resolve(specByPath("students"), [
      { id: "st-ab", user_id: "user-ab" },
      { id: "st-none", user_id: null },
    ]);
    expect(students.get("st-ab")).toEqual({ departmentIds: [DEPT_A, DEPT_B], mode: "any" });
    expect(students.get("st-none")?.departmentIds).toEqual([]);

    // القاعة قسمها department_id مباشرة كالمقرر (مهمة «القاعات والمعامل»).
    const rooms = await resolve(specByPath("rooms"), [
      { id: "room-b", department_id: DEPT_B },
      { id: "room-none", department_id: null },
    ]);
    expect(rooms.get("room-b")?.departmentIds).toEqual([DEPT_B]);
    expect(rooms.get("room-none")?.departmentIds).toEqual([null]);

    const reference = createReferenceDepartmentResolver(() => client);
    expect(await reference(specByPath("sections"), { course_id: "course-b" })).toEqual({
      departmentIds: [DEPT_B],
    });
    expect(await reference(specByPath("sections"), { section_code: "1" })).toBeNull();
  });
});

function req(method: string, body?: unknown): NextRequest {
  return new NextRequest("http://localhost/api/test", {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
/** مخوِّل نطاق فقط: الصلاحية مختبرة وحدها، هنا العزل وحده. */
const asActor =
  (scope: typeof actorA): Authorize =>
  async () =>
    scope;

describe("مسارات الموارد — عزل فعلي في القائمة والجلب والتعديل والحذف", () => {
  async function seededCourses() {
    const spec = specByPath("courses");
    const repository = new InMemoryResourceRepository(spec);
    const courseA = await repository.insert({
      department_id: DEPT_A,
      course_code: "IT101",
      title: "مقرر قسمي",
      credit_hours: 3,
    });
    const courseB = await repository.insert({
      department_id: DEPT_B,
      course_code: "CS101",
      title: "مقرر قسم آخر",
      credit_hours: 3,
    });
    const { guard, events } = collectingGuard();
    const handlers = createResourceHandlers(spec, repository, asActor(actorA), {
      isolationGuard: guard,
    });
    return { repository, courseA, courseB, handlers, events };
  }

  it("القائمة قسمي فقط وعددها لا يشمل قسمًا آخر", async () => {
    const { handlers, courseA } = await seededCourses();
    const res = await handlers.collection.GET(req("GET"));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.map((row: { id: string }) => row.id)).toEqual([courseA.id]);
    expect(body.meta.total).toBe(1);
  });

  it("جلب قسم آخر يرد حرفيًا كغير الموجود", async () => {
    const { handlers, courseB, events } = await seededCourses();
    const cross = await handlers.item.GET(req("GET"), ctx(courseB.id));
    const missing = await handlers.item.GET(req("GET"), ctx("no-such-id"));
    expect(cross.status).toBe(404);
    expect(missing.status).toBe(404);
    const crossBody = await cross.json();
    const missingBody = await missing.json();
    expect(crossBody.error).toEqual(missingBody.error);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ operation: "read", recordId: courseB.id });
  });

  it("تعديل وحذف قسم آخر: 404 موحد والصف باقٍ؛ قسمي يمر", async () => {
    const { handlers, repository, courseA, courseB } = await seededCourses();
    const patch = await handlers.item.PATCH(req("PATCH", { title: "معدّل" }), ctx(courseB.id));
    expect(patch.status).toBe(404);
    expect((await repository.getById(courseB.id))?.title).toBe("مقرر قسم آخر");
    const del = await handlers.item.DELETE(req("DELETE"), ctx(courseB.id));
    expect(del.status).toBe(404);
    expect(await repository.getById(courseB.id)).not.toBeNull();

    const ownPatch = await handlers.item.PATCH(req("PATCH", { title: "معدّل" }), ctx(courseA.id));
    expect(ownPatch.status).toBe(200);
    const ownDelete = await handlers.item.DELETE(req("DELETE"), ctx(courseA.id));
    expect(ownDelete.status).toBe(204);
  });

  it("إنشاء شعبة لمقرر قسم آخر كمرجع غير موجود، ولا يُكتب شيء", async () => {
    const spec = specByPath("sections");
    const repository = new InMemoryResourceRepository(spec);
    const { client } = fakeClient({
      courses: [{ id: "course-b", department_id: DEPT_B }],
    });
    const { guard, events } = collectingGuard();
    const handlers = createResourceHandlers(spec, repository, asActor(actorA), {
      isolationGuard: guard,
      resolveDepartments: createDepartmentResolver(() => client),
      resolveReference: createReferenceDepartmentResolver(() => client),
    });
    const cross = await handlers.collection.POST(
      req("POST", { course_id: "course-b", section_code: "105" }),
    );
    const missing = await handlers.collection.POST(
      req("POST", { course_id: "course-missing", section_code: "105" }),
    );
    expect(cross.status).toBe(422);
    expect(missing.status).toBe(422);
    expect((await cross.json()).error).toEqual((await missing.json()).error);
    expect(await repository.list()).toHaveLength(0);
    expect(events).toHaveLength(2);
  });

  it("مدير النظام يرى القسمين معًا", async () => {
    const spec = specByPath("courses");
    const repository = new InMemoryResourceRepository(spec);
    await repository.insert({
      department_id: DEPT_A,
      course_code: "IT101",
      title: "أ",
      credit_hours: 3,
    });
    await repository.insert({
      department_id: DEPT_B,
      course_code: "CS101",
      title: "ب",
      credit_hours: 3,
    });
    const handlers = createResourceHandlers(spec, repository, asActor(admin));
    const body = await (await handlers.collection.GET(req("GET"))).json();
    expect(body.data).toHaveLength(2);
    expect(body.meta.total).toBe(2);
  });

  it("نقل مقرري إلى قسم آخر مرفوض بحارس العمليات ويبقى في قسمي", async () => {
    const spec = specByPath("courses");
    const repository = new InMemoryResourceRepository(spec);
    const courseA = await repository.insert({
      department_id: DEPT_A,
      course_code: "IT101",
      title: "مقرر قسمي",
      credit_hours: 3,
    });
    // مخوِّل إنتاجي الشكل: نطاق عزل + evaluateOperation بالمنح الحية.
    const supervisor: Authorize = async (_request, action, operation) => {
      if (action === "write" && operation) {
        const verdict = evaluateOperation(
          {
            roleNames: ["supervisor"],
            departmentIds: [DEPT_A],
            grantsByRole: new Map([["supervisor", new Set(["courses:edit"])]]),
          },
          actorA.userId,
          operation,
        );
        if (!verdict.allowed) throw forbidden(verdict.message);
      }
      return actorA;
    };
    const { guard } = collectingGuard();
    const handlers = createResourceHandlers(spec, repository, supervisor, {
      isolationGuard: guard,
    });
    const res = await handlers.item.PATCH(req("PATCH", { department_id: DEPT_B }), ctx(courseA.id));
    expect(res.status).toBe(403);
    expect((await repository.getById(courseA.id))?.department_id).toBe(DEPT_A);
  });

  it("نقل شعبة قسمي إلى مقرر قسم آخر: 422 كمرجع غير موجود والشعبة باقية", async () => {
    const spec = specByPath("sections");
    const repository = new InMemoryResourceRepository(spec);
    const section = await repository.insert({
      course_id: "course-a",
      section_code: "105",
      status: "active",
    });
    const { client } = fakeClient({
      courses: [
        { id: "course-a", department_id: DEPT_A },
        { id: "course-b", department_id: DEPT_B },
      ],
    });
    const { guard, events } = collectingGuard();
    const handlers = createResourceHandlers(spec, repository, asActor(actorA), {
      isolationGuard: guard,
      resolveDepartments: createDepartmentResolver(() => client),
      resolveReference: createReferenceDepartmentResolver(() => client),
    });
    const res = await handlers.item.PATCH(req("PATCH", { course_id: "course-b" }), ctx(section.id));
    expect(res.status).toBe(422);
    expect((await repository.getById(section.id))?.course_id).toBe("course-a");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ operation: "edit", reason: "other_department" });
  });
});

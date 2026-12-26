import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { evaluateOperation, type ActorPermissions, type Authorize } from "./authorize";
import { forbidden } from "@/lib/errors/app-error";
import { createIsolationGuard, scopeFromActor } from "./departmentIsolation";
import { createResourceHandlers } from "./resourceHandlers";
import { InMemoryResourceRepository } from "./resourceRepository";
import { specByPath } from "./resources";

/**
 * إنفاذ حارس العمليات على مسارات الموارد الحية (إرجاع فارس
 * 25 ديسمبر 2026: «إنفاذ الوسيط على المسارات الحية فعليًا»).
 * المنح هنا مرآة مصفوفة supabase/09_permissions_model.sql المزروعة
 * حيًا في قاعدة الفريق؛ في التشغيل تأتي المنح من role_permissions.
 */
function actor(
  role: string,
  grants: string[],
  departmentIds: string[] = ["dept-it"],
): ActorPermissions {
  return {
    roleNames: [role],
    departmentIds,
    grantsByRole: new Map([[role, new Set(grants)]]),
  };
}

const SUPERVISOR = actor("supervisor", [
  "students:create",
  "students:edit",
  "students:delete",
  "courses:create",
  "courses:edit",
  "courses:delete",
  "users:view",
]);
const STUDENT = actor("student", ["courses:view", "voting:create"]);
const HEAD = actor("head", ["courses:approve", "courses:view", "users:view"]);
const ADMIN = actor("admin", ["users:create", "users:edit", "users:delete", "students:view"], []);

describe("evaluateOperation — حارس العمليات فوق المنح الحية", () => {
  it("طالب بلا صلاحية إنشاء طالب يُرفض no_permission", () => {
    const verdict = evaluateOperation(STUDENT, "u1", {
      operation: "create",
      module: "students",
    });
    expect(verdict.allowed).toBe(false);
    expect(verdict.reason).toBe("no_permission");
  });

  it("مشرف مخوّل في قسمه يُقبل إنشاء/تعديل/حذف طالب ومقرر", () => {
    for (const operation of ["create", "edit", "delete"] as const) {
      expect(
        evaluateOperation(SUPERVISOR, "u2", {
          operation,
          module: "students",
        }).allowed,
      ).toBe(true);
      expect(
        evaluateOperation(SUPERVISOR, "u2", {
          operation,
          module: "courses",
          targetDepartmentIds: ["dept-it"],
        }).allowed,
      ).toBe(true);
    }
  });

  it("مشرف على مقرر قسم آخر يُرفض other_department", () => {
    const verdict = evaluateOperation(SUPERVISOR, "u2", {
      operation: "edit",
      module: "courses",
      targetDepartmentIds: ["dept-other"],
    });
    expect(verdict.allowed).toBe(false);
    expect(verdict.reason).toBe("other_department");
  });

  it("مشرف بلا قسم يُرفض no_department رغم المنح", () => {
    const verdict = evaluateOperation(actor("supervisor", ["students:create"], []), "u2", {
      operation: "create",
      module: "students",
    });
    expect(verdict.allowed).toBe(false);
    expect(verdict.reason).toBe("no_department");
  });

  it("رئيس القسم لا ينشئ مقررًا (اعتماد فقط) والمشرف لا ينشئ مستخدمًا", () => {
    expect(evaluateOperation(HEAD, "u3", { operation: "create", module: "courses" }).allowed).toBe(
      false,
    );
    expect(
      evaluateOperation(SUPERVISOR, "u2", {
        operation: "create",
        module: "users",
      }).allowed,
    ).toBe(false);
  });

  it("مدير النظام عالمي: مستخدمون وأقسام بلا قيد قسم", () => {
    expect(evaluateOperation(ADMIN, "u4", { operation: "delete", module: "users" }).allowed).toBe(
      true,
    );
    expect(evaluateOperation(ADMIN, "u4", { operation: "create", module: null }).allowed).toBe(
      true,
    );
    expect(
      evaluateOperation(SUPERVISOR, "u2", {
        operation: "create",
        module: null,
      }).allowed,
    ).toBe(false);
  });

  it("بلا أي دور يُرفض", () => {
    const verdict = evaluateOperation(
      { roleNames: [], departmentIds: [], grantsByRole: new Map() },
      "u5",
      { operation: "create", module: "students" },
    );
    expect(verdict.allowed).toBe(false);
  });
});

/** مخوِّل اختبار يستعمل evaluateOperation نفسه كما في التشغيل الحي. */
const authorizeAs =
  (who: ActorPermissions): Authorize =>
  async (_request, action, operation) => {
    const scope = scopeFromActor("test-user", who.roleNames, who.departmentIds);
    if (action === "read" || !operation) return scope;
    const verdict = evaluateOperation(who, "test-user", operation);
    if (!verdict.allowed) throw forbidden(verdict.message);
    return scope;
  };

function req(method: string, body?: unknown): NextRequest {
  return new NextRequest("http://localhost/api/students", {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/**
 * عزل الأقسام هنا بمشتق ذاكري (طالب الاختبار في dept-it) حتى يبقى
 * هذا الملف مركزًا على إنفاذ الصلاحية؛ اشتقاق القسم الحي ومصفوفة
 * العزل السلبية في departmentIsolation.test.ts. طالب بلا ربط قسم
 * في التشغيل الحي يُحجب عن غير المدير (رفض مغلق، مرآة SQL العزل).
 */
const isolationOptions = {
  isolationGuard: createIsolationGuard({ audit: () => {} }),
  resolveDepartments: async (
    spec: { path: string },
    rows: readonly { id: string; department_id?: unknown }[],
  ) =>
    new Map(
      rows.map((row) => [
        row.id,
        spec.path === "courses"
          ? { departmentIds: [row.department_id as string] }
          : { departmentIds: ["dept-it"], mode: "any" as const },
      ]),
    ),
  resolveReference: async () => null,
};

describe("مسارات الموارد الحية — الرفض قبل التنفيذ", () => {
  it("طالب ينشئ طالبًا: 403 ولا يُكتب شيء في المستودع", async () => {
    const spec = specByPath("students");
    const repository = new InMemoryResourceRepository(spec);
    const handlers = createResourceHandlers(
      spec,
      repository,
      authorizeAs(STUDENT),
      isolationOptions,
    );
    const res = await handlers.collection.POST(
      req("POST", { student_number: "2024001", academic_status: "active" }),
    );
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("FORBIDDEN");
    expect(await repository.list()).toHaveLength(0);
  });

  it("مشرف مخوّل ينشئ ثم يحذف: 201 ثم 204", async () => {
    const spec = specByPath("students");
    const repository = new InMemoryResourceRepository(spec);
    const handlers = createResourceHandlers(
      spec,
      repository,
      authorizeAs(SUPERVISOR),
      isolationOptions,
    );
    const created = await handlers.collection.POST(
      req("POST", { student_number: "2024001", academic_status: "active" }),
    );
    expect(created.status).toBe(201);
    const id = (await created.json()).data.id as string;
    const removed = await handlers.item.DELETE(req("DELETE"), {
      params: Promise.resolve({ id }),
    });
    expect(removed.status).toBe(204);
    expect(await repository.list()).toHaveLength(0);
  });

  it("مشرف يعدّل مقرر قسم آخر عبر المسار: رفض موحد 404 ويبقى الصف كما هو", async () => {
    const spec = specByPath("courses");
    const repository = new InMemoryResourceRepository(spec);
    const seeded = await repository.insert({
      department_id: "dept-other",
      course_code: "IT101",
      title: "مقدمة",
      credit_hours: 3,
    });
    const handlers = createResourceHandlers(
      spec,
      repository,
      authorizeAs(SUPERVISOR),
      isolationOptions,
    );
    const res = await handlers.item.PATCH(req("PATCH", { title: "معدّل" }), {
      params: Promise.resolve({ id: seeded.id }),
    });
    // عزل الأقسام: الرد كما يرد غير الموجود تمامًا، لا 403 يؤكد الوجود.
    expect(res.status).toBe(404);
    expect((await repository.getById(seeded.id))?.title).toBe("مقدمة");
  });
});

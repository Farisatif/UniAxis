import { test } from "node:test";
import assert from "node:assert/strict";
import { createPermissionService } from "./permissionService.mjs";
import {
  createOperationGuard,
  OperationDeniedError,
  DENY_REASONS,
  GUARDED_OPERATIONS,
} from "./operationGuard.mjs";

function makeGuard() {
  return createOperationGuard(createPermissionService());
}
const supervisor = { id: "sup.it", role: "supervisor", departmentId: "it" };
const head = { id: "head.it", role: "head", departmentId: "it" };
const doctor = { id: "dr-1", role: "doctor", departmentId: "it" };
const student = { id: "stu-1", role: "student", departmentId: "it" };
const admin = { id: "admin", role: "admin", departmentId: null };

test("سماح: مشرف ينشئ/يعدّل/يحذف مقررًا في قسمه", () => {
  const guard = makeGuard();
  for (const operation of ["create", "edit", "delete"]) {
    const verdict = guard.check({
      user: supervisor,
      operation,
      module: "courses",
      target: { departmentId: "it" },
    });
    assert.equal(verdict.allowed, true, operation);
  }
  assert.equal(guard.denialLog().length, 0);
});

test("رفض: دور بلا صلاحية (طالب يعدّل مقررًا، دكتور يحذف حضورًا)", () => {
  const guard = makeGuard();
  const a = guard.check({
    user: student,
    operation: "edit",
    module: "courses",
    target: { departmentId: "it", ownerId: "stu-1" },
  });
  assert.equal(a.allowed, false);
  assert.equal(a.reason, DENY_REASONS.NO_PERMISSION);
  const b = guard.check({
    user: doctor,
    operation: "delete",
    module: "attendance",
    target: { departmentId: "it" },
  });
  assert.equal(b.reason, DENY_REASONS.NO_PERMISSION);
});

test("رفض: قسم آخر حتى مع امتلاك الصلاحية", () => {
  const guard = makeGuard();
  const verdict = guard.check({
    user: supervisor,
    operation: "create",
    module: "courses",
    target: { departmentId: "cs" },
  });
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.reason, DENY_REASONS.OTHER_DEPARTMENT);
});

test("سماح عالمي: admin على قاعات أي قسم، ورفض اعتماده الأكاديمي", () => {
  const guard = makeGuard();
  assert.equal(
    guard.check({
      user: admin,
      operation: "create",
      module: "halls",
      target: { departmentId: "cs" },
    }).allowed,
    true,
  );
  // لا صلاحيات أكاديمية تلقائية لمدير النظام (قرار معتمد).
  const approve = guard.check({
    user: admin,
    operation: "approve",
    module: "courses",
    target: { departmentId: "it" },
  });
  assert.equal(approve.allowed, false);
  assert.equal(approve.reason, DENY_REASONS.NO_PERMISSION);
});

test("اعتماد: رئيس القسم فقط، والمشرف مرفوض (فصل التنفيذ عن الاعتماد)", () => {
  const guard = makeGuard();
  assert.equal(
    guard.check({
      user: head,
      operation: "approve",
      module: "requests",
      target: { departmentId: "it" },
    }).allowed,
    true,
  );
  assert.equal(
    guard.check({
      user: supervisor,
      operation: "approve",
      module: "requests",
      target: { departmentId: "it" },
    }).reason,
    DENY_REASONS.NO_PERMISSION,
  );
  assert.equal(
    guard.check({
      user: head,
      operation: "approve",
      module: "requests",
      target: { departmentId: "cs" },
    }).reason,
    DENY_REASONS.OTHER_DEPARTMENT,
  );
});

test("ملكية البيانات: طالب على طلب غيره مرفوض، وعلى طلبه مسموح", () => {
  const guard = makeGuard();
  assert.equal(
    guard.check({
      user: student,
      operation: "create",
      module: "requests",
      target: { departmentId: "it", ownerId: "stu-2" },
    }).reason,
    DENY_REASONS.NOT_OWNER,
  );
  assert.equal(
    guard.check({
      user: student,
      operation: "create",
      module: "requests",
      target: { departmentId: "it", ownerId: "stu-1" },
    }).allowed,
    true,
  );
});

test("حالات حدية: بلا قسم، عملية/وحدة خارج الكتالوج، دور مجهول", () => {
  const guard = makeGuard();
  assert.equal(
    guard.check({
      user: { id: "x", role: "supervisor", departmentId: null },
      operation: "create",
      module: "courses",
      target: { departmentId: "it" },
    }).reason,
    DENY_REASONS.NO_DEPARTMENT,
  );
  assert.equal(
    guard.check({ user: supervisor, operation: "view", module: "courses" }).reason,
    DENY_REASONS.UNKNOWN_OPERATION,
  );
  assert.equal(
    guard.check({ user: supervisor, operation: "create", module: "library" }).reason,
    DENY_REASONS.UNKNOWN_MODULE,
  );
  assert.equal(
    guard.check({ user: { id: "x", role: "ghost" }, operation: "create", module: "courses" })
      .reason,
    DENY_REASONS.NO_PERMISSION,
  );
  assert.deepEqual([...GUARDED_OPERATIONS], ["create", "edit", "delete", "approve"]);
});

test("الوسيط: المرفوض لا يُنفَّذ ويرمي خطأ واضحًا مسجلًا", async () => {
  const guard = makeGuard();
  let executed = false;
  await assert.rejects(
    guard.guard(
      {
        user: student,
        operation: "delete",
        module: "courses",
        target: { departmentId: "it" },
      },
      () => {
        executed = true;
      },
    ),
    (err) => err instanceof OperationDeniedError && err.status === 403,
  );
  assert.equal(executed, false);
  const log = guard.denialLog();
  assert.equal(log.length, 1);
  assert.equal(log[0].userId, "stu-1");
  assert.equal(log[0].reason, DENY_REASONS.NO_PERMISSION);

  const result = await guard.guard(
    { user: supervisor, operation: "create", module: "courses", target: { departmentId: "it" } },
    () => "تم الإنشاء",
  );
  assert.equal(result, "تم الإنشاء");
});

test("wrap: تغليف عملية قائمة بفحص قبل التنفيذ", async () => {
  const guard = makeGuard();
  const createCourse = guard.wrap(
    {
      operation: "create",
      module: "courses",
      targetOf: (input) => ({ departmentId: input.departmentId }),
    },
    async (user, input) => ({ code: input.code, by: user.id }),
  );
  assert.deepEqual(await createCourse(supervisor, { code: "IT301", departmentId: "it" }), {
    code: "IT301",
    by: "sup.it",
  });
  await assert.rejects(createCourse(supervisor, { code: "CS101", departmentId: "cs" }), /رُفضت/);
});

test("سحب صلاحية في النموذج ينعكس فورًا على الوسيط", () => {
  const permissions = createPermissionService();
  const guard = createOperationGuard(permissions);
  const ctx = {
    user: supervisor,
    operation: "delete",
    module: "courses",
    target: { departmentId: "it" },
  };
  assert.equal(guard.check(ctx).allowed, true);
  permissions.revoke("supervisor", "courses", "delete", "head.it");
  assert.equal(guard.check(ctx).allowed, false);
});

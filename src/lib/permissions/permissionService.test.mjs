import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MODULES,
  ACTIONS,
  ROLES,
  DEFAULT_MATRIX,
  createPermissionService,
} from "./permissionService.mjs";

const dept = "dept-it";

// 3.5 مطابقة كل دور للمصفوفة
for (const role of ROLES) {
  test(`مطابقة دور ${role} للمصفوفة كاملة`, () => {
    const svc = createPermissionService();
    const q = svc.queryUser({ role, departmentId: dept });
    for (const moduleName of MODULES) {
      const expected = [...(DEFAULT_MATRIX[role][moduleName] ?? [])].sort(
        (a, b) => ACTIONS.indexOf(a) - ACTIONS.indexOf(b),
      );
      assert.deepEqual(q.permissions[moduleName], expected, `${role}/${moduleName}`);
    }
    const expectedCodes = Object.entries(DEFAULT_MATRIX[role])
      .flatMap(([m, acts]) => acts.map((a) => `${m}:${a}`))
      .sort();
    assert.deepEqual(q.codes, expectedCodes);
  });
}

test("الكتالوج: 12 وحدة × 6 إجراءات والأدوار الخمسة", () => {
  assert.equal(MODULES.length, 12);
  assert.equal(ACTIONS.length, 6);
  assert.deepEqual(ROLES, ["admin", "head", "supervisor", "doctor", "student"]);
});

test("فصل التنفيذ عن الاعتماد: الاعتماد للرئيس فقط", () => {
  const svc = createPermissionService();
  for (const role of ["admin", "supervisor", "doctor", "student"])
    for (const moduleName of MODULES)
      assert.equal(svc.has(role, moduleName, "approve"), false, role);
  assert.equal(svc.has("head", "requests", "approve"), true);
  assert.throws(() => svc.grant("supervisor", "requests", "approve", "admin-1"), /الاعتماد/);
});

test("لا صلاحية خارج الكتالوج", () => {
  const svc = createPermissionService();
  assert.throws(() => svc.grant("doctor", "library", "view", "a"), /الكتالوج/);
  assert.throws(() => svc.grant("doctor", "exams", "publish", "a"), /الكتالوج/);
  assert.throws(() => svc.grant("secretary", "exams", "view", "a"), /دور/);
});

// 3.5 منع التكرار
test("منع التكرار: المنح المكرر لا يضيف ولا يسجل", () => {
  const svc = createPermissionService();
  assert.equal(svc.grant("doctor", "reports", "export", "admin-1"), true);
  assert.equal(svc.grant("doctor", "reports", "export", "admin-1"), false);
  const q = svc.queryUser({ role: "doctor", departmentId: dept });
  assert.equal(q.codes.filter((c) => c === "reports:export").length, 1);
  assert.equal(svc.audit().length, 1);
});

// 3.5 السحب ينعكس فورًا (مع الكاش)
test("السحب ينعكس فورًا رغم الكاش، والمنح كذلك", () => {
  const svc = createPermissionService();
  const before = svc.queryUser({ role: "doctor", departmentId: dept });
  assert.ok(before.permissions.attendance.includes("edit"));
  assert.equal(svc.revoke("doctor", "attendance", "edit", "admin-1"), true);
  const after = svc.queryUser({ role: "doctor", departmentId: dept });
  assert.ok(!after.permissions.attendance.includes("edit"));
  assert.equal(svc.has("doctor", "attendance", "edit"), false);
  assert.equal(svc.grant("doctor", "attendance", "edit", "admin-1"), true);
  assert.ok(
    svc.queryUser({ role: "doctor", departmentId: dept }).permissions.attendance.includes("edit"),
  );
  assert.equal(svc.revoke("doctor", "users", "delete", "admin-1"), false);
});

// 3.5 قيود القسم
test("عزل الأقسام: المشرف/الرئيس/الدكتور داخل قسمهم فقط", () => {
  const svc = createPermissionService();
  for (const role of ["head", "supervisor", "doctor"]) {
    assert.equal(svc.canAccess({ role, departmentId: dept }, "students", "view", dept), true, role);
    assert.equal(
      svc.canAccess({ role, departmentId: dept }, "students", "view", "other"),
      false,
      role,
    );
  }
  assert.equal(svc.canAccess({ role: "admin" }, "users", "delete", "any"), true);
  assert.equal(
    svc.canAccess({ role: "student", departmentId: dept }, "users", "view", dept),
    false,
  );
  assert.throws(() => svc.queryUser({ role: "supervisor" }), /departmentId/);
  const q = svc.queryUser({ role: "supervisor", departmentId: dept });
  assert.equal(q.scope, "department");
  assert.equal(q.departmentId, dept);
  assert.equal(svc.queryUser({ role: "admin" }).scope, "global");
});

// 3.3 سجل التغييرات من/متى/ماذا
test("سجل التغييرات يوثق المنح والسحب", () => {
  const svc = createPermissionService();
  svc.grant("student", "reports", "view", "admin-9");
  svc.revoke("student", "reports", "view", "admin-9");
  const log = svc.audit();
  assert.equal(log.length, 2);
  assert.deepEqual(
    log.map(({ actor, role, module, action, change }) => ({
      actor,
      role,
      module,
      action,
      change,
    })),
    [
      { actor: "admin-9", role: "student", module: "reports", action: "view", change: "grant" },
      { actor: "admin-9", role: "student", module: "reports", action: "view", change: "revoke" },
    ],
  );
  assert.ok(log.every((e) => !Number.isNaN(Date.parse(e.at))));
});

// ── ربط قاعدة البيانات (إصلاح إرجاع فارس) ────────────────────────────────
// قاعدة وهمية تحاكي دلالات SQL في 09_permissions_model.sql بدقة:
// قيد فرادة (role_id,permission_id) يمنع التكرار، ودالتا grant/revoke
// تكتبان permission_change_log عند التغيير الفعلي فقط.
import { createDbPermissionService } from "./permissionService.mjs";

function fakeDb() {
  const links = new Set(); // "role|code" — مفتاح الفرادة
  const log = [];
  for (const role of ROLES)
    for (const [m, acts] of Object.entries(DEFAULT_MATRIX[role]))
      for (const a of acts) links.add(`${role}|${m}:${a}`);
  const query = async (text, params = []) => {
    if (text.includes("FROM public.role_permissions")) {
      const role = params[0];
      const rows = [...links]
        .filter((k) => k.startsWith(`${role}|`))
        .map((k) => ({ code: k.split("|")[1] }))
        .sort((x, y) => x.code.localeCompare(y.code));
      return { rows };
    }
    if (text.includes("grant_permission")) {
      const [role, code, actor] = params;
      const key = `${role}|${code}`;
      if (links.has(key)) return { rows: [{ changed: false }] }; // ON CONFLICT DO NOTHING
      links.add(key);
      log.push({ actor, role, code, change: "grant", at: new Date().toISOString() });
      return { rows: [{ changed: true }] };
    }
    if (text.includes("revoke_permission")) {
      const [role, code, actor] = params;
      if (!links.delete(`${role}|${code}`)) return { rows: [{ changed: false }] };
      log.push({ actor, role, code, change: "revoke", at: new Date().toISOString() });
      return { rows: [{ changed: true }] };
    }
    if (text.includes("permission_change_log")) {
      return { rows: [...log].reverse().slice(0, params[0] ?? 100) };
    }
    throw new Error(`استعلام غير متوقع: ${text}`);
  };
  return { query, links, log };
}

test("قاعدة البيانات: الاستعلام يطابق المصفوفة المخزنة لكل دور", async () => {
  const svc = createDbPermissionService(fakeDb().query);
  for (const role of ROLES) {
    const q = await svc.queryUser({ role, departmentId: dept });
    const expected = Object.entries(DEFAULT_MATRIX[role])
      .flatMap(([m, acts]) => acts.map((a) => `${m}:${a}`))
      .sort();
    assert.deepEqual(q.codes, expected, role);
  }
});

test("قاعدة البيانات: منع التكرار على مستوى القيد", async () => {
  const db = fakeDb();
  const svc = createDbPermissionService(db.query);
  assert.equal(await svc.grant("doctor", "reports", "export", "admin-1"), true);
  assert.equal(await svc.grant("doctor", "reports", "export", "admin-1"), false);
  const q = await svc.queryUser({ role: "doctor", departmentId: dept });
  assert.equal(q.codes.filter((c) => c === "reports:export").length, 1);
  assert.equal(db.log.length, 1); // لا سجل لمنح مكرر
});

test("قاعدة البيانات: السحب الفوري رغم الكاش + سجل تغييرات محفوظ", async () => {
  const db = fakeDb();
  const svc = createDbPermissionService(db.query);
  const before = await svc.queryUser({ role: "doctor", departmentId: dept });
  assert.ok(before.permissions.attendance.includes("edit"));
  assert.equal(await svc.revoke("doctor", "attendance", "edit", "admin-2"), true);
  const after = await svc.queryUser({ role: "doctor", departmentId: dept });
  assert.ok(!after.permissions.attendance.includes("edit"));
  const log = await svc.audit();
  assert.equal(log.length, 1);
  assert.equal(log[0].actor, "admin-2");
  assert.equal(log[0].role, "doctor");
  assert.equal(log[0].code, "attendance:edit");
  assert.equal(log[0].change, "revoke");
  assert.ok(!Number.isNaN(Date.parse(log[0].at)));
});

test("قاعدة البيانات: فصل الاعتماد وخارج الكتالوج مرفوضان قبل القاعدة", async () => {
  const svc = createDbPermissionService(fakeDb().query);
  await assert.rejects(() => svc.grant("supervisor", "requests", "approve", "a"), /الاعتماد/);
  await assert.rejects(() => svc.grant("doctor", "library", "view", "a"), /الكتالوج/);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createDepartmentStore,
  listDepartments,
  createDepartment,
  updateDepartment,
  getDepartmentSummary,
  setDepartmentStatus,
  activeDepartmentOptions,
  eligibleOptions,
} from "./departmentService.mjs";

function seeded() {
  return createDepartmentStore({
    eligible: [
      { id: "p1", name: "د. قيس", roles: ["head"] },
      { id: "p2", name: "م. ياسمين", roles: ["supervisor"] },
      { id: "p3", name: "غير مؤهل", roles: [] },
    ],
    counters: { "dept-1": { sections: 4, students: 120, doctors: 9 } },
    departments: [
      {
        id: "dept-1",
        name: "تقنية المعلومات",
        code: "IT",
        description: "",
        headId: "p1",
        supervisorId: "p2",
        status: "active",
      },
    ],
    seq: 2,
  });
}

test("إنشاء قسم يظهر في القوائم فورًا", () => {
  const s = seeded();
  const d = createDepartment(s, {
    name: "علوم الحاسوب",
    code: "CS",
    headId: "p1",
    supervisorId: "p2",
  });
  assert.equal(d.statusLabel, "نشط");
  assert.ok(listDepartments(s).some((x) => x.id === d.id));
  assert.ok(activeDepartmentOptions(s).some((x) => x.id === d.id));
});

test("رفض رمز مكرر برسالة عربية", () => {
  const s = seeded();
  assert.throws(() => createDepartment(s, { name: "آخر", code: "it" }), /مستخدم مسبقًا/);
});

test("رفض حقول ناقصة", () => {
  const s = seeded();
  assert.throws(() => createDepartment(s, { code: "X" }), /اسم القسم مطلوب/);
  assert.throws(() => createDepartment(s, { name: "X" }), /رمز القسم مطلوب/);
});

test("رفض تعيين غير مؤهل", () => {
  const s = seeded();
  assert.throws(() => createDepartment(s, { name: "أ", code: "A", headId: "p3" }), /غير مؤهل/);
  assert.throws(
    () => createDepartment(s, { name: "أ", code: "A", supervisorId: "p1" }),
    /غير مؤهل/,
  );
});

test("بحث بالاسم أو الرمز", () => {
  const s = seeded();
  assert.equal(listDepartments(s, { query: "تقنية" }).length, 1);
  assert.equal(listDepartments(s, { query: "IT" }).length, 1);
  assert.equal(listDepartments(s, { query: "لا يوجد" }).length, 0);
});

test("تعديل ينعكس فورًا ويمنع رمز قسم آخر", () => {
  const s = seeded();
  const d = createDepartment(s, { name: "شبكات", code: "NET" });
  const u = updateDepartment(s, d.id, { name: "الشبكات والأمن" });
  assert.equal(listDepartments(s, { query: "الأمن" })[0].id, d.id);
  assert.equal(u.name, "الشبكات والأمن");
  assert.throws(() => updateDepartment(s, d.id, { code: "IT" }), /مستخدم مسبقًا/);
});

test("ملخص: تعيينات وعدّادات وروابط بفلاتر", () => {
  const s = seeded();
  const sum = getDepartmentSummary(s, "dept-1");
  assert.equal(sum.headName, "د. قيس");
  assert.equal(sum.supervisorName, "م. ياسمين");
  assert.deepEqual(sum.counts, { sections: 4, students: 120, doctors: 9 });
  for (const k of ["sections", "courses", "students", "doctors"]) {
    assert.match(sum.links[k], /departmentId=dept-1/);
  }
});

test("إيقاف يحتاج تأكيدًا وينعكس على قوائم الاختيار النشطة", () => {
  const s = seeded();
  assert.throws(() => setDepartmentStatus(s, "dept-1", "suspended"), /يحتاج تأكيدًا/);
  const d = setDepartmentStatus(s, "dept-1", "suspended", { confirmed: true });
  assert.equal(d.statusLabel, "موقوف");
  assert.equal(activeDepartmentOptions(s).length, 0);
  // ما زال ظاهرًا في القائمة العامة (لا حذف نهائي)
  assert.equal(listDepartments(s).length, 1);
  setDepartmentStatus(s, "dept-1", "active");
  assert.equal(activeDepartmentOptions(s).length, 1);
});

test("قوائم المؤهلين حسب الدور", () => {
  const s = seeded();
  assert.deepEqual(
    eligibleOptions(s, "head").map((x) => x.id),
    ["p1"],
  );
  assert.deepEqual(
    eligibleOptions(s, "supervisor").map((x) => x.id),
    ["p2"],
  );
});

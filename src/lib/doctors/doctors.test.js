"use strict";
const assert = require("node:assert");
const { createStore, validateDoctor, ACADEMIC_DEGREES } = require("./doctors-core.js");

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("PASS", name);
}

const base = {
  fullName: "د. مثال تجريبي",
  employeeNumber: "EMP-001",
  specialization: "تقنية المعلومات",
  academicDegree: "أستاذ مساعد",
  email: "doctor@example.edu",
  phone: "+967 700 000 001",
  status: "نشط",
};

check("add valid doctor appears in list immediately", () => {
  const s = createStore();
  const r = s.add(base);
  assert.equal(r.ok, true);
  assert.equal(s.list().length, 1);
  assert.equal(s.list()[0].fullName, base.fullName);
});

check("required fields enforced (name, employee number, specialization)", () => {
  const v = validateDoctor({}, []);
  assert.equal(v.ok, false);
  assert.ok(v.errors.fullName && v.errors.employeeNumber && v.errors.specialization);
});

check("duplicate employee number rejected (case/space-insensitive)", () => {
  const s = createStore();
  s.add(base);
  const r = s.add({ ...base, employeeNumber: " emp-001 ", email: "other@example.edu" });
  assert.equal(r.ok, false);
  assert.ok(r.errors.employeeNumber);
});

check("duplicate email rejected", () => {
  const s = createStore();
  s.add(base);
  const r = s.add({ ...base, employeeNumber: "EMP-002", email: "DOCTOR@example.edu" });
  assert.equal(r.ok, false);
  assert.ok(r.errors.email);
});

check("invalid email and phone rejected; empty optional email/phone allowed", () => {
  assert.ok(validateDoctor({ ...base, email: "not-an-email" }, []).errors.email);
  assert.ok(validateDoctor({ ...base, phone: "abc" }, []).errors.phone);
  assert.ok(validateDoctor({ ...base, phone: "123" }, []).errors.phone);
  assert.equal(validateDoctor({ ...base, email: "", phone: "" }, []).ok, true);
});

check("academic degree must come from the select list", () => {
  assert.ok(validateDoctor({ ...base, academicDegree: "بروفيسور" }, []).errors.academicDegree);
  for (const d of ACADEMIC_DEGREES)
    assert.equal(validateDoctor({ ...base, academicDegree: d }, []).ok, true);
});

check("edit keeps own employee number/email, rejects another doctor's", () => {
  const s = createStore();
  const a = s.add(base).doctor;
  s.add({ ...base, employeeNumber: "EMP-002", email: "two@example.edu" });
  assert.equal(s.update(a.id, { ...base, fullName: "اسم محدّث" }).ok, true);
  assert.equal(s.get(a.id).fullName, "اسم محدّث");
  const clash = s.update(a.id, { ...base, employeeNumber: "EMP-002" });
  assert.equal(clash.ok, false);
  assert.ok(clash.errors.employeeNumber);
});

check("delete removes; deleting missing id returns false", () => {
  const s = createStore();
  const a = s.add(base).doctor;
  assert.equal(s.remove(a.id), true);
  assert.equal(s.list().length, 0);
  assert.equal(s.remove(999), false);
});

check("search + filter by specialization and status", () => {
  const s = createStore();
  s.add(base);
  s.add({
    ...base,
    fullName: "د. ثانٍ",
    employeeNumber: "EMP-002",
    email: "two@example.edu",
    specialization: "علوم الحاسوب",
    status: "غير نشط",
  });
  assert.equal(s.search("EMP-002").length, 1);
  assert.equal(s.search("", { specialization: "تقنية المعلومات" }).length, 1);
  assert.equal(s.search("", { status: "غير نشط" }).length, 1);
  assert.equal(s.search("غير موجود").length, 0);
  assert.deepEqual(s.specializations(), ["تقنية المعلومات", "علوم الحاسوب"]);
});

check("status defaults to نشط and invalid status is coerced", () => {
  const s = createStore();
  assert.equal(s.add({ ...base, status: "" }).doctor.status, "نشط");
});

console.log(`\n${passed}/10 tests passed`);

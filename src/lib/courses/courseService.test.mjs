import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createCourseStore,
  listCourses,
  createCourse,
  updateCourse,
  prerequisiteOptions,
  getCourseSummary,
  setCourseStatus,
  CourseValidationError,
} from "./courseService.mjs";

function makeStore() {
  return createCourseStore({
    departments: [
      { id: "it", name: "تقنية المعلومات" },
      { id: "cs", name: "علوم الحاسب" },
    ],
    courses: [
      {
        id: "c1",
        code: "IT101",
        name: "مقدمة الحاسب",
        departmentId: "it",
        creditHours: 3,
        level: 1,
        semester: 1,
        description: "",
        prerequisiteId: null,
        status: "active",
      },
      {
        id: "c2",
        code: "IT201",
        name: "هياكل البيانات",
        departmentId: "it",
        creditHours: 3,
        level: 2,
        semester: 1,
        description: "",
        prerequisiteId: "c1",
        status: "suspended",
      },
    ],
    sections: [
      {
        id: "s1",
        courseId: "c1",
        label: "شعبة أ",
        doctorId: "d1",
        doctorName: "د. أسماء",
        studentCount: 30,
        currentSemester: true,
      },
      {
        id: "s2",
        courseId: "c1",
        label: "شعبة ب",
        doctorId: "d1",
        doctorName: "د. أسماء",
        studentCount: 25,
        currentSemester: true,
      },
      {
        id: "s3",
        courseId: "c1",
        label: "شعبة قديمة",
        doctorId: "d2",
        doctorName: "د. زايد",
        studentCount: 99,
        currentSemester: false,
      },
    ],
  });
}

const valid = {
  name: "قواعد البيانات",
  code: "IT301",
  departmentId: "it",
  creditHours: 3,
  level: 3,
  semester: 1,
  description: "نموذج علائقي وSQL",
  prerequisiteId: "c2",
};

test("إنشاء مقرر صالح يظهر في القائمة بحقول الجدول", () => {
  const store = makeStore();
  const created = createCourse(store, valid, "sup.it");
  assert.equal(created.code, "IT301");
  assert.equal(created.departmentName, "تقنية المعلومات");
  assert.equal(created.statusLabel, "نشط");
  assert.equal(created.prerequisiteCode, "IT201");
  assert.equal(listCourses(store).length, 3);
});

test("رفض رمز مكرر في نفس القسم وقبوله في قسم آخر", () => {
  const store = makeStore();
  assert.throws(
    () => createCourse(store, { ...valid, code: "it101", prerequisiteId: null }),
    (err) => err instanceof CourseValidationError && Boolean(err.fieldErrors.code),
  );
  const other = createCourse(store, {
    ...valid,
    code: "IT101",
    departmentId: "cs",
    prerequisiteId: null,
  });
  assert.equal(other.departmentId, "cs");
});

test("المتطلب السابق من نفس القسم فقط", () => {
  const store = makeStore();
  const csCourse = createCourse(store, {
    ...valid,
    code: "CS101",
    departmentId: "cs",
    prerequisiteId: null,
  });
  assert.throws(
    () => createCourse(store, { ...valid, prerequisiteId: csCourse.id }),
    (err) => Boolean(err.fieldErrors?.prerequisiteId),
  );
  assert.deepEqual(
    prerequisiteOptions(store, "it").map((o) => o.code),
    ["IT101", "IT201"],
  );
  assert.throws(
    () => updateCourse(store, "c1", { ...valid, code: "IT101", prerequisiteId: "c1" }),
    (err) => Boolean(err.fieldErrors?.prerequisiteId),
  );
});

test("أخطاء الحقول: ساعات ومستوى وفصل وقسم", () => {
  const store = makeStore();
  for (const [patch, field] of [
    [{ creditHours: 0 }, "creditHours"],
    [{ creditHours: 2.5 }, "creditHours"],
    [{ creditHours: 9 }, "creditHours"],
    [{ level: 5 }, "level"],
    [{ semester: 3 }, "semester"],
    [{ departmentId: "nope" }, "departmentId"],
    [{ name: "  " }, "name"],
  ]) {
    assert.throws(
      () => createCourse(store, { ...valid, ...patch }),
      (err) => Boolean(err.fieldErrors?.[field]),
      field,
    );
  }
});

test("بحث وفلاتر قسم/مستوى/حالة وفرز رمز/اسم", () => {
  const store = makeStore();
  createCourse(store, valid);
  assert.deepEqual(
    listCourses(store, { query: "هياكل" }).map((c) => c.code),
    ["IT201"],
  );
  assert.deepEqual(
    listCourses(store, { query: "it3" }).map((c) => c.code),
    ["IT301"],
  );
  assert.equal(listCourses(store, { departmentId: "cs" }).length, 0);
  assert.deepEqual(
    listCourses(store, { level: 2 }).map((c) => c.code),
    ["IT201"],
  );
  assert.deepEqual(
    listCourses(store, { status: "suspended" }).map((c) => c.code),
    ["IT201"],
  );
  assert.deepEqual(
    listCourses(store, { sortBy: "code" }).map((c) => c.code),
    ["IT101", "IT201", "IT301"],
  );
  assert.deepEqual(
    listCourses(store, { sortBy: "name" }).map((c) => c.name),
    ["قواعد البيانات", "مقدمة الحاسب", "هياكل البيانات"],
  );
});

test("تعديل مقرر مع بقاء رمزه مقبول ورفض رمز زميله", () => {
  const store = makeStore();
  const updated = updateCourse(store, "c2", {
    name: "هياكل البيانات والخوارزميات",
    code: "IT201",
    departmentId: "it",
    creditHours: 4,
    level: 2,
    semester: 2,
    description: "",
    prerequisiteId: "c1",
  });
  assert.equal(updated.creditHours, 4);
  assert.throws(
    () =>
      updateCourse(store, "c2", {
        name: "x",
        code: "IT101",
        departmentId: "it",
        creditHours: 3,
        level: 2,
        semester: 1,
      }),
    (err) => Boolean(err.fieldErrors?.code),
  );
});

test("ملخص: شعب الفصل الحالي فقط والدكاترة والطلاب وروابط الفلتر", () => {
  const store = makeStore();
  const summary = getCourseSummary(store, "c1");
  assert.equal(summary.currentSemesterSections.length, 2);
  assert.deepEqual(summary.doctors, [{ id: "d1", name: "د. أسماء" }]);
  assert.equal(summary.studentCount, 55);
  assert.equal(summary.sectionsHref, "/sections?courseId=c1");
  assert.match(summary.currentSemesterSections[0].href, /sectionId=s1/);
});

test("تغيير الحالة يحتاج صلاحية وتأكيدًا ولا حذف نهائي", () => {
  const store = makeStore();
  assert.throws(
    () => setCourseStatus(store, "c1", "suspended", { role: "student", confirmed: true }),
    /صلاحية/,
  );
  assert.throws(
    () => setCourseStatus(store, "c1", "suspended", { role: "supervisor", confirmed: false }),
    /تأكيد/,
  );
  const changed = setCourseStatus(store, "c1", "suspended", {
    actor: "sup.it",
    role: "supervisor",
    confirmed: true,
  });
  assert.equal(changed.statusLabel, "موقوف");
  assert.equal(listCourses(store).length, 2); // ما زال موجودًا
  assert.equal(store.auditLog.at(-1).event, "status");
});

// UniAxis — إدارة المقررات الدراسية
// مهمة Zeref «المقررات» — 23 ديسمبر 2026 (حصة عبدالرحمن الوصابي 3,750)
//
// النطاق حرفيًا: قائمة بجدول (الرمز، الاسم، القسم، الساعات،
// المستوى/الفصل، الحالة) + بحث وفلاتر (قسم/مستوى/حالة) + فرز
// رمز/اسم؛ نموذج إنشاء/تعديل (اسم، رمز، قسم، ساعات، وصف، متطلب
// سابق من مقررات القسم فقط) مع تفرّد الرمز داخل القسم وصحة
// الساعات وأخطاء خادم على الحقول؛ ملخص (شعب الفصل الحالي،
// الدكاترة، عدد الطلاب، روابط شعب بالفلتر)؛ تغيير حالة بتأكيد
// وصلاحية.
// حدود المهمة: لا فتح شعب، لا إسناد دكاترة، لا تسجيل طلاب،
// لا حذف نهائي (الحالة فقط: نشط/موقوف).
// التخزين: نموذج قاعدة البيانات في supabase/11_courses_model.sql
// (قيود تفرّد/فحص/متطلب نفس القسم) — لم يُشغَّل حيًا بعد؛ هذه
// الطبقة تطبق القواعد نفسها فوق مخزن قابل للحقن حتى الربط الحي.

export const COURSE_STATUSES = Object.freeze(["active", "suspended"]);
export const STATUS_LABELS = Object.freeze({
  active: "نشط",
  suspended: "موقوف",
});
// الأدوار المخوّلة بتغيير حالة مقرر (تنفيذ إداري، لا اعتماد أكاديمي).
export const STATUS_CHANGE_ROLES = Object.freeze(["admin", "head", "supervisor"]);
export const MIN_CREDIT_HOURS = 1;
export const MAX_CREDIT_HOURS = 6;
export const LEVELS = Object.freeze([1, 2, 3, 4]);
export const SEMESTERS = Object.freeze([1, 2]);

// خطأ تحقق على مستوى الحقول: { fieldErrors: { code: "...", ... } }
// لتعرضه الواجهة تحت الحقل نفسه (أخطاء خادم على الحقول).
export class CourseValidationError extends Error {
  constructor(fieldErrors) {
    super(Object.values(fieldErrors)[0] ?? "بيانات المقرر غير صالحة");
    this.name = "CourseValidationError";
    this.fieldErrors = fieldErrors;
  }
}

let seq = 0;
const nextId = () => `course-${++seq}`;
const clean = (v) => (typeof v === "string" ? v.trim() : v);
const normalizeCode = (v) => clean(v)?.toUpperCase() ?? "";

// مخزن قابل للحقن: مقررات + أقسام + شعب الفصل الحالي (للملخص فقط،
// قراءة لا فتح شعب). الشعب: { id, courseId, doctorId, doctorName,
// studentCount, semesterLabel, currentSemester }
export function createCourseStore({ courses = [], departments = [], sections = [] } = {}) {
  return {
    courses: new Map(courses.map((c) => [c.id, { ...c }])),
    departments: new Map(departments.map((d) => [d.id, { ...d }])),
    sections: sections.map((s) => ({ ...s })),
    auditLog: [],
  };
}

function departmentName(store, departmentId) {
  return store.departments.get(departmentId)?.name ?? departmentId;
}

function publicCourse(store, course) {
  return {
    id: course.id,
    code: course.code,
    name: course.name,
    departmentId: course.departmentId,
    departmentName: departmentName(store, course.departmentId),
    creditHours: course.creditHours,
    level: course.level,
    semester: course.semester,
    description: course.description ?? "",
    prerequisiteId: course.prerequisiteId ?? null,
    prerequisiteCode: course.prerequisiteId
      ? (store.courses.get(course.prerequisiteId)?.code ?? null)
      : null,
    status: course.status,
    statusLabel: STATUS_LABELS[course.status],
  };
}

// قائمة المقررات: بحث (رمز/اسم) + فلاتر قسم/مستوى/حالة + فرز رمز/اسم.
export function listCourses(
  store,
  { query = "", departmentId = null, level = null, status = null, sortBy = "code" } = {},
) {
  const q = clean(query)?.toLowerCase() ?? "";
  const rows = [...store.courses.values()].filter((c) => {
    if (departmentId && c.departmentId !== departmentId) return false;
    if (level !== null && level !== "" && c.level !== Number(level)) return false;
    if (status && c.status !== status) return false;
    if (q && !c.code.toLowerCase().includes(q) && !c.name.toLowerCase().includes(q)) return false;
    return true;
  });
  const key = sortBy === "name" ? "name" : "code";
  rows.sort((a, b) => a[key].localeCompare(b[key], "ar"));
  return rows.map((c) => publicCourse(store, c));
}

// خيارات المتطلب السابق: مقررات القسم نفسه فقط (عدا المقرر نفسه عند التعديل).
export function prerequisiteOptions(store, departmentId, excludeCourseId = null) {
  return [...store.courses.values()]
    .filter((c) => c.departmentId === departmentId && c.id !== excludeCourseId)
    .sort((a, b) => a.code.localeCompare(b.code, "ar"))
    .map((c) => ({ id: c.id, code: c.code, name: c.name, label: `${c.code} — ${c.name}` }));
}

function validateCourse(store, input, excludeCourseId = null) {
  const errors = {};
  const name = clean(input.name) ?? "";
  const code = normalizeCode(input.code);
  const departmentId = clean(input.departmentId) ?? "";
  const creditHours = Number(input.creditHours);
  const level = Number(input.level);
  const semester = Number(input.semester);
  const description = clean(input.description) ?? "";
  const prerequisiteId = clean(input.prerequisiteId) || null;

  if (!name) errors.name = "اسم المقرر مطلوب";
  if (!code) errors.code = "رمز المقرر مطلوب";
  else if (!/^[A-Z0-9][A-Z0-9-]*$/i.test(code))
    errors.code = "رمز المقرر أحرف لاتينية وأرقام وشرطة فقط";
  if (!departmentId) errors.departmentId = "القسم مطلوب";
  else if (!store.departments.has(departmentId)) errors.departmentId = "القسم غير موجود";
  if (
    !Number.isInteger(creditHours) ||
    creditHours < MIN_CREDIT_HOURS ||
    creditHours > MAX_CREDIT_HOURS
  )
    errors.creditHours = `الساعات عدد صحيح بين ${MIN_CREDIT_HOURS} و${MAX_CREDIT_HOURS}`;
  if (!LEVELS.includes(level)) errors.level = "المستوى بين 1 و4";
  if (!SEMESTERS.includes(semester)) errors.semester = "الفصل 1 أو 2";

  // تفرّد الرمز داخل القسم فقط — الرمز نفسه مسموح في قسم آخر.
  if (code && departmentId && !errors.departmentId) {
    const duplicate = [...store.courses.values()].some(
      (c) =>
        c.id !== excludeCourseId &&
        c.departmentId === departmentId &&
        normalizeCode(c.code) === code,
    );
    if (duplicate) errors.code = "رمز المقرر مستخدم أصلًا في هذا القسم";
  }

  // المتطلب السابق من مقررات القسم نفسه فقط، ولا يكون المقرر نفسه.
  if (prerequisiteId) {
    if (prerequisiteId === excludeCourseId)
      errors.prerequisiteId = "لا يكون المقرر متطلبًا سابقًا لنفسه";
    else {
      const prerequisite = store.courses.get(prerequisiteId);
      if (!prerequisite) errors.prerequisiteId = "المتطلب السابق غير موجود";
      else if (prerequisite.departmentId !== departmentId)
        errors.prerequisiteId = "المتطلب السابق يجب أن يكون من مقررات القسم نفسه";
    }
  }

  if (Object.keys(errors).length) throw new CourseValidationError(errors);
  return { name, code, departmentId, creditHours, level, semester, description, prerequisiteId };
}

export function createCourse(store, input, actor = "system") {
  const data = validateCourse(store, input);
  const course = { id: nextId(), ...data, status: "active" };
  store.courses.set(course.id, course);
  store.auditLog.push({
    event: "create",
    courseId: course.id,
    actor,
    at: new Date().toISOString(),
  });
  return publicCourse(store, course);
}

export function updateCourse(store, courseId, input, actor = "system") {
  const existing = store.courses.get(courseId);
  if (!existing) throw new CourseValidationError({ id: "المقرر غير موجود" });
  // تغيير قسم مقرر له متطلب/تابعون قد يكسر قاعدة نفس القسم — يُفحص
  // المتطلب الجديد في التحقق، والتابعون هنا صراحة.
  const data = validateCourse(store, input, courseId);
  if (data.departmentId !== existing.departmentId) {
    const hasDependents = [...store.courses.values()].some((c) => c.prerequisiteId === courseId);
    if (hasDependents)
      throw new CourseValidationError({
        departmentId: "لا يُنقل مقرر إلى قسم آخر وهو متطلب سابق لمقررات أخرى",
      });
  }
  Object.assign(existing, data);
  store.auditLog.push({ event: "update", courseId, actor, at: new Date().toISOString() });
  return publicCourse(store, existing);
}

// ملخص المقرر: شعب الفصل الحالي، الدكاترة، عدد الطلاب،
// وروابط الشعب بفلتر المقرر (قراءة فقط — لا فتح شعب ولا إسناد).
export function getCourseSummary(store, courseId) {
  const course = store.courses.get(courseId);
  if (!course) throw new CourseValidationError({ id: "المقرر غير موجود" });
  const currentSections = store.sections.filter(
    (s) => s.courseId === courseId && s.currentSemester,
  );
  const doctors = [
    ...new Map(
      currentSections
        .filter((s) => s.doctorId)
        .map((s) => [s.doctorId, { id: s.doctorId, name: s.doctorName ?? s.doctorId }]),
    ).values(),
  ];
  return {
    course: publicCourse(store, course),
    currentSemesterSections: currentSections.map((s) => ({
      id: s.id,
      label: s.label ?? s.id,
      doctorName: s.doctorName ?? null,
      studentCount: s.studentCount ?? 0,
      href: `/sections?courseId=${encodeURIComponent(courseId)}&sectionId=${encodeURIComponent(s.id)}`,
    })),
    doctors,
    studentCount: currentSections.reduce((sum, s) => sum + (s.studentCount ?? 0), 0),
    sectionsHref: `/sections?courseId=${encodeURIComponent(courseId)}`,
  };
}

// تغيير الحالة (نشط/موقوف) بتأكيد صريح وصلاحية دور — لا حذف نهائي.
export function setCourseStatus(store, courseId, status, { actor, role, confirmed } = {}) {
  const course = store.courses.get(courseId);
  if (!course) throw new CourseValidationError({ id: "المقرر غير موجود" });
  if (!COURSE_STATUSES.includes(status))
    throw new CourseValidationError({ status: "حالة غير معروفة" });
  if (!STATUS_CHANGE_ROLES.includes(role)) throw new Error("ليست لديك صلاحية تغيير حالة المقرر");
  if (confirmed !== true) throw new Error("تغيير حالة المقرر يحتاج تأكيدًا صريحًا");
  const previous = course.status;
  course.status = status;
  store.auditLog.push({
    event: "status",
    courseId,
    actor: actor ?? "system",
    role,
    from: previous,
    to: status,
    at: new Date().toISOString(),
  });
  return publicCourse(store, course);
}

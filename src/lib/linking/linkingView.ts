/**
 * ربط الطلاب بالمقررات — خدمة نقية (مهمة Zeref «ربط الطلاب
 * بالمقررات»، 2 يناير 2027).
 *
 * أداة إدارية بيد الشؤون الأكاديمية لربط الطلاب جماعيًا بمقررات
 * خطتهم دفعة واحدة مع التحقق من المتطلبات؛ تختلف عن التسجيل
 * الفردي بيد الطالب. كل المنطق هنا نقي وقابل للاختبار ببيانات
 * محقونة: توليد المستحقة من الخطة (مقررات القسم والمستوى
 * المفعّلة)، الأهلية (متطلب سابق مجتاز، حد ساعات، استبعاد
 * الموقوف أكاديميًا)، التوزيع المتوازن على الشعب بسعتها،
 * استيراد (رقم طالب، رمز مقرر) بصفوف خاطئة موثقة دون إيقاف
 * الصحيحة، منع تكرار ربط الطالب بالمقرر في الفصل نفسه،
 * والتراجع عن عملية جماعية كاملة.
 */

export interface LinkingStudent {
  id: string;
  studentNumber: string;
  name: string;
  departmentId: string | null;
  level: number | null;
  academicStatus: string; // active | suspended | withdrawn | graduated
}

export interface LinkingCourse {
  id: string;
  code: string;
  title: string;
  departmentId: string | null;
  level: number | null;
  creditHours: number;
  status: string; // active | suspended | cancelled
  prerequisiteIds: string[];
}

export interface LinkingSection {
  id: string;
  courseId: string;
  termId: string | null;
  code: string;
  capacity: number | null;
  status: string;
}

export interface LinkingEnrollment {
  id: string;
  studentId: string;
  sectionId: string;
  status: string; // enrolled | withdrawn | completed | cancelled
}

export interface LinkingData {
  students: LinkingStudent[];
  courses: LinkingCourse[];
  sections: LinkingSection[];
  enrollments: LinkingEnrollment[];
}

export interface LinkAssignment {
  studentId: string;
  courseId: string;
  sectionId: string;
}

export interface ExcludedLink {
  studentId: string;
  studentNumber: string;
  courseId: string | null;
  courseCode: string | null;
  reason: string;
}

export interface LinkingPlan {
  assignments: LinkAssignment[];
  excluded: ExcludedLink[];
  summary: {
    students: number;
    courses: number;
    sections: number;
    links: number;
    excluded: number;
    sectionLoads: Array<{
      sectionId: string;
      code: string;
      courseCode: string;
      load: number;
      capacity: number | null;
    }>;
  };
}

export const DEFAULT_MAX_CREDIT_HOURS = 21;

const courseOfSection = (data: LinkingData) =>
  new Map(data.sections.map((s) => [s.id, s.courseId]));

/** مقررات اجتازها الطالب (تسجيل مكتمل) — أساس فحص المتطلب السابق. */
export function completedCourseIds(data: LinkingData, studentId: string): Set<string> {
  const bySection = courseOfSection(data);
  const done = new Set<string>();
  for (const e of data.enrollments) {
    if (e.studentId === studentId && e.status === "completed") {
      const courseId = bySection.get(e.sectionId);
      if (courseId) done.add(courseId);
    }
  }
  return done;
}

/** روابط مفعّلة قائمة للطالب في فصل بعينه: courseId ← enrollment. */
export function activeLinksInTerm(
  data: LinkingData,
  studentId: string,
  termId: string | null,
): Map<string, LinkingEnrollment> {
  const sectionById = new Map(data.sections.map((s) => [s.id, s]));
  const links = new Map<string, LinkingEnrollment>();
  for (const e of data.enrollments) {
    if (e.studentId !== studentId || e.status !== "enrolled") continue;
    const section = sectionById.get(e.sectionId);
    if (!section || (section.termId ?? null) !== termId) continue;
    links.set(section.courseId, e);
  }
  return links;
}

export interface EligibilityInput {
  student: LinkingStudent;
  course: LinkingCourse;
  completed: Set<string>;
  currentHours: number;
  maxHours: number;
  overridePrerequisite?: boolean;
}

/** سبب عدم الأهلية أو null إن كان مؤهلًا. الاستثناء يتجاوز المتطلب فقط. */
export function eligibilityReason(input: EligibilityInput): string | null {
  const { student, course } = input;
  if (student.academicStatus === "suspended") return "موقوف أكاديميًا — يُستبعد من الربط الجماعي";
  if (student.academicStatus !== "active")
    return `حالة الطالب الأكاديمية «${student.academicStatus}» لا تسمح بالربط`;
  if (course.status !== "active") return `المقرر ${course.code} غير مفعّل في الخطة`;
  if (!input.overridePrerequisite) {
    const missing = course.prerequisiteIds.filter((id) => !input.completed.has(id));
    if (missing.length > 0) return `لم يجتز المتطلب السابق للمقرر ${course.code}`;
  }
  if (input.currentHours + course.creditHours > input.maxHours)
    return `تجاوز الحد الأقصى للساعات (${input.maxHours}) بإضافة ${course.code}`;
  return null;
}

export interface BatchInput {
  departmentId: string;
  level: number;
  termId: string | null;
  maxHours?: number;
}

/**
 * خطة ربط جماعي لدفعة/مستوى وفصل: المقررات المستحقة من الخطة
 * المعتمدة هي مقررات القسم والمستوى المفعّلة، والتوزيع على شعب
 * الفصل المفعّلة بالأقل تحميلًا أولًا ضمن السعة (توازن)، مع ملخص
 * قبل التنفيذ وقائمة مستبعدين بأسباب.
 */
export function planBatchLinking(data: LinkingData, input: BatchInput): LinkingPlan {
  const maxHours = input.maxHours ?? DEFAULT_MAX_CREDIT_HOURS;
  const courses = data.courses
    .filter(
      (c) =>
        c.departmentId === input.departmentId && c.level === input.level && c.status === "active",
    )
    .sort((a, b) => a.code.localeCompare(b.code));
  const students = data.students
    .filter((s) => s.departmentId === input.departmentId && s.level === input.level)
    .sort((a, b) => a.studentNumber.localeCompare(b.studentNumber));
  const sectionsByCourse = new Map<string, LinkingSection[]>();
  for (const s of data.sections) {
    if ((s.termId ?? null) !== input.termId || s.status === "cancelled") continue;
    const list = sectionsByCourse.get(s.courseId) ?? [];
    list.push(s);
    sectionsByCourse.set(s.courseId, list);
  }
  // التحميل القائم لكل شعبة من روابط مفعّلة.
  const load = new Map<string, number>();
  for (const e of data.enrollments) {
    if (e.status === "enrolled") load.set(e.sectionId, (load.get(e.sectionId) ?? 0) + 1);
  }

  const assignments: LinkAssignment[] = [];
  const excluded: ExcludedLink[] = [];
  const courseById = new Map(data.courses.map((c) => [c.id, c]));

  for (const student of students) {
    const completed = completedCourseIds(data, student.id);
    const existing = activeLinksInTerm(data, student.id, input.termId);
    let hours = [...existing.keys()].reduce(
      (sum, id) => sum + (courseById.get(id)?.creditHours ?? 0),
      0,
    );
    for (const course of courses) {
      if (existing.has(course.id)) {
        excluded.push({
          studentId: student.id,
          studentNumber: student.studentNumber,
          courseId: course.id,
          courseCode: course.code,
          reason: "مرتبط بالمقرر في الفصل نفسه — منع التكرار",
        });
        continue;
      }
      const reason = eligibilityReason({
        student,
        course,
        completed,
        currentHours: hours,
        maxHours,
      });
      if (reason) {
        excluded.push({
          studentId: student.id,
          studentNumber: student.studentNumber,
          courseId: course.id,
          courseCode: course.code,
          reason,
        });
        continue;
      }
      const sections = (sectionsByCourse.get(course.id) ?? [])
        .filter((s) => s.capacity === null || (load.get(s.id) ?? 0) < s.capacity)
        .sort(
          (a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || a.code.localeCompare(b.code),
        );
      const section = sections[0];
      if (!section) {
        excluded.push({
          studentId: student.id,
          studentNumber: student.studentNumber,
          courseId: course.id,
          courseCode: course.code,
          reason: `لا شعبة متاحة بسعة للمقرر ${course.code} في هذا الفصل`,
        });
        continue;
      }
      assignments.push({ studentId: student.id, courseId: course.id, sectionId: section.id });
      load.set(section.id, (load.get(section.id) ?? 0) + 1);
      hours += course.creditHours;
    }
  }

  const usedSections = new Map<string, LinkingSection>();
  for (const a of assignments) {
    const s = data.sections.find((x) => x.id === a.sectionId);
    if (s) usedSections.set(s.id, s);
  }
  return {
    assignments,
    excluded,
    summary: {
      students: students.length,
      courses: courses.length,
      sections: usedSections.size,
      links: assignments.length,
      excluded: excluded.length,
      sectionLoads: [...usedSections.values()]
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((s) => ({
          sectionId: s.id,
          code: s.code,
          courseCode: courseById.get(s.courseId)?.code ?? s.courseId,
          load: load.get(s.id) ?? 0,
          capacity: s.capacity,
        })),
    },
  };
}

export interface ImportRowResult {
  line: number;
  studentNumber: string;
  courseCode: string;
  ok: boolean;
  reason?: string;
  assignment?: LinkAssignment;
}

/**
 * استيراد قائمة (رقم طالب، رمز مقرر) سطرًا سطرًا بفاصلة أو فاصلة
 * منقوطة أو Tab. التحقق قبل الحفظ: صف خاطئ يُوثَّق بسبب ولا يوقف
 * الصحيحة، والمكرر (داخل الملف أو قائم في الفصل) يُرفض.
 */
export function parseImport(
  data: LinkingData,
  text: string,
  termId: string | null,
  maxHours: number = DEFAULT_MAX_CREDIT_HOURS,
): ImportRowResult[] {
  const studentByNumber = new Map(data.students.map((s) => [s.studentNumber, s]));
  const courseByCode = new Map(data.courses.map((c) => [c.code.toUpperCase(), c]));
  const load = new Map<string, number>();
  for (const e of data.enrollments) {
    if (e.status === "enrolled") load.set(e.sectionId, (load.get(e.sectionId) ?? 0) + 1);
  }
  const seen = new Set<string>();
  const hoursByStudent = new Map<string, number>();
  const results: ImportRowResult[] = [];

  const lines = text.split(/\r?\n/);
  lines.forEach((raw, index) => {
    const line = index + 1;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const parts = trimmed.split(/[,;\t]/).map((p) => p.trim());
    const [studentNumber = "", courseCode = ""] = parts;
    const fail = (reason: string) =>
      results.push({ line, studentNumber, courseCode, ok: false, reason });
    if (parts.length < 2 || !studentNumber || !courseCode)
      return fail("صيغة غير صحيحة — المتوقع: رقم الطالب، رمز المقرر");
    const student = studentByNumber.get(studentNumber);
    if (!student) return fail(`رقم طالب غير موجود: ${studentNumber}`);
    const course = courseByCode.get(courseCode.toUpperCase());
    if (!course) return fail(`رمز مقرر غير موجود: ${courseCode}`);
    const key = `${student.id}:${course.id}`;
    if (seen.has(key)) return fail("صف مكرر داخل الملف — منع تكرار الربط في الفصل نفسه");
    if (activeLinksInTerm(data, student.id, termId).has(course.id))
      return fail("مرتبط بالمقرر في الفصل نفسه — منع التكرار");
    const existingHours =
      hoursByStudent.get(student.id) ??
      [...activeLinksInTerm(data, student.id, termId).keys()].reduce(
        (sum, id) => sum + (data.courses.find((c) => c.id === id)?.creditHours ?? 0),
        0,
      );
    const reason = eligibilityReason({
      student,
      course,
      completed: completedCourseIds(data, student.id),
      currentHours: existingHours,
      maxHours,
    });
    if (reason) return fail(reason);
    const section = data.sections
      .filter(
        (s) =>
          s.courseId === course.id &&
          (s.termId ?? null) === termId &&
          s.status !== "cancelled" &&
          (s.capacity === null || (load.get(s.id) ?? 0) < s.capacity),
      )
      .sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0))[0];
    if (!section) return fail(`لا شعبة متاحة بسعة للمقرر ${course.code} في هذا الفصل`);
    seen.add(key);
    load.set(section.id, (load.get(section.id) ?? 0) + 1);
    hoursByStudent.set(student.id, existingHours + course.creditHours);
    results.push({
      line,
      studentNumber,
      courseCode,
      ok: true,
      assignment: { studentId: student.id, courseId: course.id, sectionId: section.id },
    });
  });
  return results;
}

export interface OperationReport {
  operationId: string;
  kind: string;
  departmentId: string | null;
  level: number | null;
  termId: string | null;
  links: number;
  excluded: number;
  status: string;
  createdAt: string;
  actorId: string | null;
}

/** طلاب مستحقون (قسم/مستوى/نشطون) بلا أي ربط مفعّل في الفصل. */
export function unlinkedEligible(
  data: LinkingData,
  departmentId: string,
  level: number,
  termId: string | null,
): LinkingStudent[] {
  return data.students.filter(
    (s) =>
      s.departmentId === departmentId &&
      s.level === level &&
      s.academicStatus === "active" &&
      activeLinksInTerm(data, s.id, termId).size === 0,
  );
}

/**
 * تراجع عن عملية جماعية: الروابط التي أنشأتها العملية وحدها
 * تُلغى (cancelled)؛ ما كان قائمًا قبلها أو عُدّل بعدها لا يُمس.
 * يعيد معرّفات التسجيلات الملغاة فعليًا.
 */
export function rollbackTargets(
  enrollments: LinkingEnrollment[],
  operationEnrollmentIds: string[],
): string[] {
  const ids = new Set(operationEnrollmentIds);
  return enrollments.filter((e) => ids.has(e.id) && e.status === "enrolled").map((e) => e.id);
}

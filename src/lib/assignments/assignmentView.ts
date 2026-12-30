/**
 * تكليف الدكاترة — خدمة نقية (مهمة Zeref «تكليف الدكاترة»، 30 ديسمبر 2026).
 *
 * البنية الحقيقية: instructor_assignments القائم (instructor_id/section_id/
 * assignment_type/status) موسّع بترحيل supabase/24_doctor_assignments.sql
 * بحقول الاعتماد والأسباب والساعات، وinstructors بالتخصص والدرجة
 * (ترحيل 11) مضافًا إليه نوع التعاقد والحد الأقصى، وcourses بساعاتها
 * المعتمدة وتخصصها. لا جداول جديدة.
 *
 * قواعد حاسمة من وصف المهمة:
 * - الشعبة غير المغطاة = بلا تكليف معتمد نشط؛ المقترح بانتظار الاعتماد
 *   لا يغطيها ولا يدخل عبء الدكتور (لا تثبيت قبل اعتماد رئيس القسم).
 * - العبء = ساعات الشعب المعتمدة النشطة في الفصل (weekly_hours إن
 *   حُددت وإلا ساعات المقرر المعتمدة)، ويُعاد حسابه عند كل إضافة/إلغاء/
 *   استبدال لأنه مشتق من الصفوف لا مخزّن.
 * - تجاوز الحد الأقصى (حسب الدرجة والتعاقد أو حد صريح في ملف الدكتور)
 *   مرفوض إلا بسبب تجاوز موثق؛ وكذلك الإسناد اليدوي المخالف للترشيح
 *   (تخصص غير مطابق أو ليس المرشح الأول) يحتاج سببًا موثقًا.
 * - التعارض الزمني مع محاضرات الدكتور القائمة رفض قاطع لا يتجاوزه سبب.
 */

export interface DoctorRef {
  id: string;
  user_id: string | null;
  name: string;
  employee_number: string | null;
  specialization: string | null;
  academic_degree: string | null;
  contract_type: string | null;
  max_weekly_hours: number | null;
  academic_status: string;
  department_id: string | null;
  department_name: string | null;
}

export interface CourseRef {
  id: string;
  department_id: string | null;
  department_name: string | null;
  code: string | null;
  title: string;
  credit_hours: number;
  specialization: string | null;
}

export interface SectionRef {
  id: string;
  course_id: string;
  term_id: string | null;
  term_name: string | null;
  section_code: string | null;
  status: string | null;
}

export interface AssignmentRow {
  id: string;
  instructor_id: string;
  section_id: string;
  assignment_type: string | null;
  status: string;
  approval_status: string | null;
  weekly_hours: number | null;
  override_reason: string | null;
  change_reason: string | null;
  proposed_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  replaces_assignment_id: string | null;
  created_at: string | null;
}

export interface LectureRef {
  id: string;
  section_id: string;
  instructor_id: string | null;
  room_id: string | null;
  starts_at: string;
  ends_at: string;
  status: string | null;
}

export const APPROVAL_LABELS: Record<string, string> = {
  pending: "بانتظار اعتماد رئيس القسم",
  approved: "معتمد",
  rejected: "مرفوض",
  cancelled: "ملغي",
};

/** تكليف مثبت فعليًا: معتمد ونشط. الصفوف القديمة بلا approval_status معتمدة. */
export function isApprovedActive(a: AssignmentRow): boolean {
  return a.status === "active" && (a.approval_status == null || a.approval_status === "approved");
}

export function isPending(a: AssignmentRow): boolean {
  return a.approval_status === "pending" && a.status !== "cancelled";
}

const norm = (v: string | null | undefined): string =>
  (v ?? "").trim().toLowerCase().replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/\s+/g, " ");

/** مطابقة تخصص الدكتور لتخصص المقرر (احتواء متبادل بعد التطبيع). */
export function specializationMatches(
  doctorSpec: string | null,
  courseSpec: string | null,
): boolean {
  const d = norm(doctorSpec);
  const c = norm(courseSpec);
  if (!d || !c) return false;
  return d === c || d.includes(c) || c.includes(d);
}

/**
 * الحد الأقصى الأسبوعي: حد صريح في ملف الدكتور يسبق، وإلا اشتقاق
 * موثق من الدرجة ثم التعاقد (جزئي = نصف الأساس بسقف 9). الأساس:
 * أستاذ 12، أستاذ مشارك 14، أستاذ مساعد/دكتوراه 16، محاضر/ماجستير 18،
 * معيد/بكالوريوس 20، غير معروف 16.
 */
export function maxWeeklyHours(doctor: DoctorRef): number {
  if (doctor.max_weekly_hours != null && doctor.max_weekly_hours > 0)
    return doctor.max_weekly_hours;
  const degree = norm(doctor.academic_degree);
  let base = 16;
  if (degree.includes("استاذ مشارك") || degree.includes("associate")) base = 14;
  else if (degree.includes("استاذ مساعد") || degree.includes("assistant")) base = 16;
  else if (degree === "استاذ" || degree.includes("professor")) base = 12;
  else if (degree.includes("محاضر") || degree.includes("ماجستير") || degree.includes("master"))
    base = 18;
  else if (degree.includes("معيد") || degree.includes("بكالوريوس") || degree.includes("bachelor"))
    base = 20;
  const contract = norm(doctor.contract_type);
  if (contract === "part_time" || contract.includes("جزئي"))
    return Math.min(9, Math.ceil(base / 2));
  return base;
}

export interface Workload {
  doctorId: string;
  termId: string | null;
  hours: number;
  maxHours: number;
  remaining: number;
  assignmentIds: string[];
  overMax: boolean;
}

function sectionHours(
  a: AssignmentRow,
  sectionById: Map<string, SectionRef>,
  courseById: Map<string, CourseRef>,
): number {
  if (a.weekly_hours != null && a.weekly_hours > 0) return a.weekly_hours;
  const section = sectionById.get(a.section_id);
  const course = section ? courseById.get(section.course_id) : undefined;
  return course?.credit_hours ?? 0;
}

/** عبء دكتور في فصل (أو كل الفصول إن لم يُحدد) من المعتمد النشط فقط. */
export function workloadOf(
  doctor: DoctorRef,
  assignments: readonly AssignmentRow[],
  sections: readonly SectionRef[],
  courses: readonly CourseRef[],
  termId?: string | null,
): Workload {
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const mine = assignments.filter(
    (a) =>
      a.instructor_id === doctor.id &&
      isApprovedActive(a) &&
      (!termId || sectionById.get(a.section_id)?.term_id === termId),
  );
  const hours = mine.reduce((sum, a) => sum + sectionHours(a, sectionById, courseById), 0);
  const maxHours = maxWeeklyHours(doctor);
  return {
    doctorId: doctor.id,
    termId: termId ?? null,
    hours,
    maxHours,
    remaining: maxHours - hours,
    assignmentIds: mine.map((a) => a.id),
    overMax: hours > maxHours,
  };
}

export interface UncoveredSection {
  section: SectionRef;
  course: CourseRef | null;
  departmentId: string | null;
  departmentName: string | null;
  specialization: string | null;
  weeklyHours: number;
  pendingCount: number;
}

/** كل الشعب غير المغطاة بتكليف معتمد، مصنفة بقسمها وتخصص مقررها. */
export function uncoveredSections(
  sections: readonly SectionRef[],
  assignments: readonly AssignmentRow[],
  courses: readonly CourseRef[],
  termId?: string | null,
): UncoveredSection[] {
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const covered = new Set(assignments.filter(isApprovedActive).map((a) => a.section_id));
  return sections
    .filter((s) => s.status !== "cancelled" && s.status !== "completed")
    .filter((s) => !termId || s.term_id === termId)
    .filter((s) => !covered.has(s.id))
    .map((section) => {
      const course = courseById.get(section.course_id) ?? null;
      return {
        section,
        course,
        departmentId: course?.department_id ?? null,
        departmentName: course?.department_name ?? null,
        specialization: course?.specialization ?? null,
        weeklyHours: course?.credit_hours ?? 0,
        pendingCount: assignments.filter((a) => a.section_id === section.id && isPending(a)).length,
      };
    })
    .sort(
      (a, b) =>
        (a.departmentName ?? "").localeCompare(b.departmentName ?? "", "ar") ||
        (a.course?.code ?? "").localeCompare(b.course?.code ?? ""),
    );
}

/** احتياج كل مقرر: عدد شعبه غير المغطاة في الفصل. */
export function needByCourse(uncovered: readonly UncoveredSection[]): {
  courseId: string;
  courseCode: string | null;
  courseTitle: string;
  departmentName: string | null;
  specialization: string | null;
  uncoveredCount: number;
}[] {
  const byCourse = new Map<string, ReturnType<typeof needByCourse>[number]>();
  for (const u of uncovered) {
    if (!u.course) continue;
    const row = byCourse.get(u.course.id) ?? {
      courseId: u.course.id,
      courseCode: u.course.code,
      courseTitle: u.course.title,
      departmentName: u.departmentName,
      specialization: u.specialization,
      uncoveredCount: 0,
    };
    row.uncoveredCount += 1;
    byCourse.set(u.course.id, row);
  }
  return [...byCourse.values()].sort((a, b) => b.uncoveredCount - a.uncoveredCount);
}

export interface Candidate {
  doctor: DoctorRef;
  score: number;
  eligible: boolean;
  specializationMatch: boolean;
  priorSameCourse: number;
  workload: Workload;
  reasons: string[];
  blockers: string[];
}

/**
 * ترشيح دكاترة لشعبة: مطابقة التخصص أولًا، ثم خبرة سابقة بالمقرر نفسه،
 * ثم العبء الحالي الأقل، مع أهلية الحالة والقسم. الموقوف/منتهي الخدمة
 * غير مؤهل؛ الإجازة/الانتداب تنبيه يحتاج سبب تجاوز عند الإسناد اليدوي.
 */
export function rankCandidates(input: {
  section: SectionRef;
  course: CourseRef | null;
  doctors: readonly DoctorRef[];
  assignments: readonly AssignmentRow[];
  sections: readonly SectionRef[];
  courses: readonly CourseRef[];
}): Candidate[] {
  const { section, course, doctors, assignments, sections, courses } = input;
  const sectionCourse = new Map(sections.map((s) => [s.id, s.course_id]));
  return doctors
    .map((doctor) => {
      const reasons: string[] = [];
      const blockers: string[] = [];
      const specMatch = specializationMatches(
        doctor.specialization,
        course?.specialization ?? null,
      );
      if (specMatch) reasons.push("تخصص مطابق لتخصص المقرر");
      else if (course?.specialization) reasons.push("التخصص غير مطابق لتخصص المقرر");
      const priorSameCourse = assignments.filter(
        (a) =>
          a.instructor_id === doctor.id &&
          sectionCourse.get(a.section_id) === section.course_id &&
          a.section_id !== section.id,
      ).length;
      if (priorSameCourse > 0) reasons.push(`درّس المقرر سابقًا (${priorSameCourse})`);
      const workload = workloadOf(doctor, assignments, sections, courses, section.term_id);
      reasons.push(`عبؤه الحالي ${workload.hours} من ${workload.maxHours} ساعة`);
      if (doctor.academic_status === "suspended") blockers.push("الدكتور موقوف");
      if (doctor.academic_status === "inactive") blockers.push("الدكتور منتهي الخدمة");
      if (doctor.academic_status === "leave") reasons.push("في إجازة — يحتاج سبب تجاوز موثقًا");
      if (doctor.academic_status === "seconded") reasons.push("منتدب — يحتاج سبب تجاوز موثقًا");
      if (
        course?.department_id &&
        doctor.department_id &&
        course.department_id !== doctor.department_id
      )
        reasons.push("من قسم آخر — يحتاج سبب تجاوز موثقًا");
      const score =
        (specMatch ? 100 : 0) +
        Math.min(priorSameCourse, 5) * 10 +
        Math.max(-50, Math.min(50, workload.remaining * 2));
      return {
        doctor,
        score,
        eligible: blockers.length === 0,
        specializationMatch: specMatch,
        priorSameCourse,
        workload,
        reasons,
        blockers,
      };
    })
    .sort(
      (a, b) =>
        Number(b.eligible) - Number(a.eligible) ||
        b.score - a.score ||
        a.workload.hours - b.workload.hours ||
        a.doctor.name.localeCompare(b.doctor.name, "ar"),
    );
}

const overlaps = (aStart: string, aEnd: string, bStart: string, bEnd: string): boolean =>
  new Date(aStart).getTime() < new Date(bEnd).getTime() &&
  new Date(bStart).getTime() < new Date(aEnd).getTime();

/** تعارض زمني بين محاضرات الشعبة المقترحة ومحاضرات الدكتور القائمة. */
export function timeConflict(
  doctorId: string,
  sectionId: string,
  lectures: readonly LectureRef[],
): LectureRef | null {
  const mine = lectures.filter(
    (l) => l.instructor_id === doctorId && l.status !== "cancelled" && l.section_id !== sectionId,
  );
  const proposed = lectures.filter((l) => l.section_id === sectionId && l.status !== "cancelled");
  for (const p of proposed)
    for (const m of mine) if (overlaps(p.starts_at, p.ends_at, m.starts_at, m.ends_at)) return m;
  return null;
}

export interface ProposalInput {
  doctorId: string;
  sectionId: string;
  weeklyHours?: number | null;
  overrideReason?: string | null;
  /** استبدال تكليف قائم: يُستثنى من فحص تغطية الشعبة وعبء المستبدَل. */
  replacesAssignmentId?: string | null;
}

export interface ProposalVerdict {
  ok: boolean;
  errors: string[];
  warnings: string[];
  workloadAfter: number | null;
  maxHours: number | null;
}

/**
 * حارس مقترح التكليف (يُستدعى خادميًا قبل الكتابة وعند الاعتماد):
 * تكرار/تغطية/أهلية/تعارض زمني رفض، وتجاوز حد أو مخالفة ترشيح أو
 * إجازة/انتداب/قسم آخر لا يمر إلا بسبب تجاوز موثق.
 */
export function validateProposal(input: {
  proposal: ProposalInput;
  doctors: readonly DoctorRef[];
  sections: readonly SectionRef[];
  courses: readonly CourseRef[];
  assignments: readonly AssignmentRow[];
  lectures: readonly LectureRef[];
}): ProposalVerdict {
  const { proposal, doctors, sections, courses, assignments, lectures } = input;
  const errors: string[] = [];
  const warnings: string[] = [];
  const doctor = doctors.find((d) => d.id === proposal.doctorId);
  const section = sections.find((s) => s.id === proposal.sectionId);
  if (!doctor) errors.push("الدكتور غير موجود.");
  if (!section) errors.push("الشعبة غير موجودة.");
  if (!doctor || !section)
    return { ok: false, errors, warnings, workloadAfter: null, maxHours: null };
  const course = courses.find((c) => c.id === section.course_id) ?? null;
  const override = (proposal.overrideReason ?? "").trim();
  const needsOverride: string[] = [];

  if (doctor.academic_status === "suspended") errors.push("الدكتور موقوف — لا يُكلَّف.");
  if (doctor.academic_status === "inactive") errors.push("الدكتور منتهي الخدمة — لا يُكلَّف.");
  if (doctor.academic_status === "leave") needsOverride.push("الدكتور في إجازة");
  if (doctor.academic_status === "seconded") needsOverride.push("الدكتور منتدب");
  if (
    course?.department_id &&
    doctor.department_id &&
    course.department_id !== doctor.department_id
  )
    needsOverride.push("الدكتور من قسم آخر غير قسم المقرر");

  const duplicate = assignments.some(
    (a) =>
      a.instructor_id === doctor.id &&
      a.section_id === section.id &&
      (isApprovedActive(a) || isPending(a)),
  );
  if (duplicate) errors.push("الدكتور مكلّف بهذه الشعبة أصلًا (معتمد أو بانتظار الاعتماد).");

  const covering = assignments.find(
    (a) =>
      a.section_id === section.id && isApprovedActive(a) && a.id !== proposal.replacesAssignmentId,
  );
  if (covering) errors.push("الشعبة مغطاة بتكليف معتمد قائم — استخدم الاستبدال بسبب محفوظ.");

  const conflictLecture = timeConflict(doctor.id, section.id, lectures);
  if (conflictLecture)
    errors.push(
      `تعارض زمني مع محاضرة قائمة للدكتور (${conflictLecture.starts_at} إلى ${conflictLecture.ends_at}).`,
    );

  const candidates = rankCandidates({ section, course, doctors, assignments, sections, courses });
  const top = candidates.find((c) => c.eligible);
  const mine = candidates.find((c) => c.doctor.id === doctor.id);
  if (
    course?.specialization &&
    !specializationMatches(doctor.specialization, course.specialization)
  )
    needsOverride.push("تخصص الدكتور غير مطابق لتخصص المقرر");
  else if (top && top.doctor.id !== doctor.id && mine?.eligible)
    needsOverride.push("إسناد يدوي مخالف للمرشح الأول");

  const hours =
    proposal.weeklyHours != null && proposal.weeklyHours > 0
      ? proposal.weeklyHours
      : (course?.credit_hours ?? 0);
  const replaced = proposal.replacesAssignmentId
    ? assignments.find((a) => a.id === proposal.replacesAssignmentId)
    : undefined;
  const replacedHours =
    replaced && replaced.instructor_id === doctor.id
      ? sectionHours(
          replaced,
          new Map(sections.map((s) => [s.id, s])),
          new Map(courses.map((c) => [c.id, c])),
        )
      : 0;
  const workload = workloadOf(doctor, assignments, sections, courses, section.term_id);
  const workloadAfter = workload.hours - replacedHours + hours;
  if (workloadAfter > workload.maxHours)
    needsOverride.push(
      `تجاوز الحد الأقصى: العبء بعد التكليف ${workloadAfter} ساعة والحد ${workload.maxHours}`,
    );

  if (needsOverride.length && !override)
    errors.push(`يلزم سبب تجاوز موثق: ${needsOverride.join("؛ ")}.`);
  else warnings.push(...needsOverride);
  return { ok: errors.length === 0, errors, warnings, workloadAfter, maxHours: workload.maxHours };
}

export interface JoinedAssignment {
  assignment: AssignmentRow;
  doctor: DoctorRef | null;
  section: SectionRef | null;
  course: CourseRef | null;
  weeklyHours: number;
  lectures: LectureRef[];
}

export function joinAssignments(
  assignments: readonly AssignmentRow[],
  doctors: readonly DoctorRef[],
  sections: readonly SectionRef[],
  courses: readonly CourseRef[],
  lectures: readonly LectureRef[],
): JoinedAssignment[] {
  const doctorById = new Map(doctors.map((d) => [d.id, d]));
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const courseById = new Map(courses.map((c) => [c.id, c]));
  return assignments.map((assignment) => {
    const section = sectionById.get(assignment.section_id) ?? null;
    const course = section ? (courseById.get(section.course_id) ?? null) : null;
    return {
      assignment,
      doctor: doctorById.get(assignment.instructor_id) ?? null,
      section,
      course,
      weeklyHours: sectionHours(assignment, sectionById, courseById),
      lectures: lectures
        .filter((l) => l.section_id === assignment.section_id && l.status !== "cancelled")
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
    };
  });
}

/** جدول دكتور في فصل: مقرراته وشعبه ومواعيد محاضراته المعتمدة فقط. */
export function doctorSchedule(
  doctorId: string,
  termId: string | null,
  joined: readonly JoinedAssignment[],
): JoinedAssignment[] {
  return joined.filter(
    (j) =>
      j.assignment.instructor_id === doctorId &&
      isApprovedActive(j.assignment) &&
      (!termId || j.section?.term_id === termId),
  );
}

/** توزيع القسم: مغطاة/غير مغطاة وبانتظار الاعتماد لكل قسم. */
export function departmentDistribution(
  sections: readonly SectionRef[],
  assignments: readonly AssignmentRow[],
  courses: readonly CourseRef[],
  termId?: string | null,
): {
  departmentId: string | null;
  departmentName: string;
  total: number;
  covered: number;
  uncovered: number;
  pending: number;
}[] {
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const covered = new Set(assignments.filter(isApprovedActive).map((a) => a.section_id));
  const pending = new Set(assignments.filter(isPending).map((a) => a.section_id));
  const byDept = new Map<string, ReturnType<typeof departmentDistribution>[number]>();
  for (const s of sections) {
    if (s.status === "cancelled" || s.status === "completed") continue;
    if (termId && s.term_id !== termId) continue;
    const course = courseById.get(s.course_id);
    const key = course?.department_id ?? "unknown";
    const row = byDept.get(key) ?? {
      departmentId: course?.department_id ?? null,
      departmentName: course?.department_name ?? "قسم غير معروف",
      total: 0,
      covered: 0,
      uncovered: 0,
      pending: 0,
    };
    row.total += 1;
    if (covered.has(s.id)) row.covered += 1;
    else row.uncovered += 1;
    if (pending.has(s.id)) row.pending += 1;
    byDept.set(key, row);
  }
  return [...byDept.values()].sort((a, b) =>
    a.departmentName.localeCompare(b.departmentName, "ar"),
  );
}

export interface AssignmentNotification {
  recipient_id: string;
  type: string;
  title: string;
  body: string;
  created_at: string;
}

/** إخطار الدكتور فور اعتماد تكليفه أو إلغائه/استبداله (صف notifications). */
export function buildAssignmentNotification(input: {
  doctor: DoctorRef;
  course: CourseRef | null;
  section: SectionRef | null;
  kind: "approved" | "cancelled" | "replaced";
  reason?: string | null;
  at: string;
}): AssignmentNotification | null {
  if (!input.doctor.user_id) return null;
  const label =
    `${input.course?.title ?? "مقرر"} — شعبة ${input.section?.section_code ?? ""}`.trim();
  const titles = {
    approved: "اعتُمد تكليفك التدريسي",
    cancelled: "أُلغي تكليفك التدريسي",
    replaced: "استُبدل تكليفك التدريسي",
  } as const;
  return {
    recipient_id: input.doctor.user_id,
    type: `doctor_assignment_${input.kind}`,
    title: titles[input.kind],
    body:
      `${label} (${input.section?.term_name ?? "الفصل الحالي"}).` +
      (input.reason ? ` السبب: ${input.reason}` : " راجع جدولك في نظام UniAxis."),
    created_at: input.at,
  };
}

const csvCell = (v: unknown): string => `"${String(v ?? "").replace(/"/g, '""')}"`;

/** تصدير قائمة التكليفات CSV بترميز يفتح عربيًا في Excel. */
export function assignmentsCsv(joined: readonly JoinedAssignment[]): string {
  const header = [
    "الدكتور",
    "الرقم الوظيفي",
    "القسم",
    "المقرر",
    "رمز المقرر",
    "الشعبة",
    "الفصل",
    "الساعات الأسبوعية",
    "حالة الاعتماد",
    "سبب التجاوز",
    "سبب التغيير",
  ];
  const lines = joined.map((j) =>
    [
      j.doctor?.name ?? j.assignment.instructor_id,
      j.doctor?.employee_number ?? "",
      j.course?.department_name ?? j.doctor?.department_name ?? "",
      j.course?.title ?? "",
      j.course?.code ?? "",
      j.section?.section_code ?? j.assignment.section_id,
      j.section?.term_name ?? "",
      j.weeklyHours,
      APPROVAL_LABELS[j.assignment.approval_status ?? "approved"] ?? j.assignment.approval_status,
      j.assignment.override_reason ?? "",
      j.assignment.change_reason ?? "",
    ]
      .map(csvCell)
      .join(","),
  );
  return "﻿" + [header.map(csvCell).join(","), ...lines].join("\r\n");
}

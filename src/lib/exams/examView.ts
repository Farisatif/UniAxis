/**
 * خدمة عرض الاختبارات النقية — مهمة Zeref «الاختبارات».
 * كشف تعارضات القاعة والطالب والدكتور بالتداخل الزمني الصارم
 * (التجاور ليس تعارضًا، والملغي لا يُحدث تعارضًا)، وربط أسماء
 * الشعب/المقررات، وتصفية وبحث فوري، وتحقق نموذج ومنع تكرار
 * اختبار الشعبة نفسه بالنوع والوقت نفسه.
 * البنية الحية لجدول exams (مؤكدة 2026-12-30 بعد ترحيل 22):
 * id, section_id, title, starts_at, ends_at, status, room_id,
 * instructor_id, total_score, instructions — لا عمود exam_type
 * حيًا؛ النوع حقل واجهة يُحفظ ضمن title ويُشتق منه عند العرض.
 */
export type ExamType = "midterm" | "final" | "quiz";
export type ExamStatus = "draft" | "scheduled" | "completed" | "cancelled";
export const EXAM_TYPE_LABELS: Record<ExamType, string> = {
  midterm: "نصفي",
  final: "نهائي",
  quiz: "قصير",
};
export const EXAM_STATUS_LABELS: Record<ExamStatus, string> = {
  draft: "مسودة",
  scheduled: "مجدول",
  completed: "منتهٍ",
  cancelled: "ملغي",
};

/** اشتقاق نوع الاختبار من عنوانه الحي؛ null إن لم يذكر نوعًا معروفًا. */
export function deriveExamType(title: string | null | undefined): ExamType | null {
  const t = (title ?? "").toLowerCase();
  if (/نهائي|final/.test(t)) return "final";
  if (/نصفي|midterm|mid-term/.test(t)) return "midterm";
  if (/قصير|quiz/.test(t)) return "quiz";
  return null;
}
/** عنوان حي يحمل النوع: يبقى كما هو إن طابق، وإلا يُسبق بعبارة النوع. */
export function examTitleWithType(title: string, type: string): string {
  const label = EXAM_TYPE_LABELS[type as ExamType];
  const clean = title.trim();
  if (!label) return clean;
  if (!clean) return `اختبار ${label}`;
  return deriveExamType(clean) === type ? clean : `اختبار ${label}: ${clean}`;
}
export function examTypeLabel(title: string | null | undefined): string {
  const type = deriveExamType(title);
  return type ? EXAM_TYPE_LABELS[type] : "—";
}

export interface ApiExam {
  id: string;
  section_id: string;
  /** عنوان الاختبار الحي المطلوب؛ يحمل نوعه ضمنه (نصفي/نهائي/قصير). */
  title: string;
  starts_at: string;
  ends_at: string;
  status?: ExamStatus | null;
  room_id?: string | null;
  /** قاعات التوزيع المتعددة إن توفرت؛ تُدمج مع room_id في كشف التعارض. */
  room_ids?: readonly string[];
  instructor_id?: string | null;
  total_score?: number | null;
  instructions?: string | null;
  /** طلاب الشعبة إن توفروا من مصدر حي؛ غيابهم يعني تعارض طالب عبر الشعبة نفسها. */
  student_ids?: readonly string[];
}
export interface ApiSectionRef {
  id: string;
  section_code: string;
  course_id: string;
  capacity?: number | null;
}
export interface ApiCourseRef {
  id: string;
  title?: string;
  name?: string;
  course_code?: string;
  code?: string;
}
export interface ExamRow extends ApiExam {
  /** نوع مشتق من العنوان للعرض/التصفية فقط؛ ليس عمودًا حيًا. */
  exam_type: ExamType | null;
  sectionLabel: string;
  courseLabel: string;
  durationMinutes: number | null;
  conflicts: ConflictKind[];
}
export type ConflictKind = "room" | "student" | "doctor";
export const CONFLICT_LABELS: Record<ConflictKind, string> = {
  room: "تعارض قاعة",
  student: "تعارض طالب",
  doctor: "تعارض دكتور",
};

const time = (v: string) => {
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
};
export function overlaps(a: ApiExam, b: ApiExam): boolean {
  const [as, ae, bs, be] = [time(a.starts_at), time(a.ends_at), time(b.starts_at), time(b.ends_at)];
  if (as === null || ae === null || bs === null || be === null) return false;
  return as < be && bs < ae;
}
const active = (e: ApiExam) => e.status !== "cancelled";

/** تعارضات كل اختبار: قاعة نفسها، دكتور نفسه، طالب مشترك أو شعبة نفسها. */
export function detectExamConflicts(exams: readonly ApiExam[]): Map<string, ConflictKind[]> {
  const out = new Map<string, Set<ConflictKind>>();
  const add = (id: string, kind: ConflictKind) => {
    if (!out.has(id)) out.set(id, new Set());
    out.get(id)!.add(kind);
  };
  for (let i = 0; i < exams.length; i++) {
    for (let j = i + 1; j < exams.length; j++) {
      const a = exams[i];
      const b = exams[j];
      if (!active(a) || !active(b) || !overlaps(a, b)) continue;
      const roomsOf = (e: ApiExam) => new Set([e.room_id, ...(e.room_ids ?? [])].filter(Boolean));
      if ([...roomsOf(a)].some((r) => roomsOf(b).has(r))) {
        add(a.id, "room");
        add(b.id, "room");
      }
      if (a.instructor_id && a.instructor_id === b.instructor_id) {
        add(a.id, "doctor");
        add(b.id, "doctor");
      }
      const sharedStudent =
        a.section_id === b.section_id ||
        (a.student_ids ?? []).some((s) => (b.student_ids ?? []).includes(s));
      if (sharedStudent) {
        add(a.id, "student");
        add(b.id, "student");
      }
    }
  }
  return new Map([...out].map(([id, kinds]) => [id, [...kinds]]));
}

export function joinExams(
  exams: readonly ApiExam[],
  sections: readonly ApiSectionRef[],
  courses: readonly ApiCourseRef[],
): ExamRow[] {
  const conflicts = detectExamConflicts(exams);
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const courseById = new Map(courses.map((c) => [c.id, c]));
  return exams
    .map((exam) => {
      const section = sectionById.get(exam.section_id);
      const course = section ? courseById.get(section.course_id) : undefined;
      const s = time(exam.starts_at);
      const e = time(exam.ends_at);
      return {
        ...exam,
        exam_type: deriveExamType(exam.title),
        sectionLabel: section?.section_code ?? exam.section_id,
        courseLabel: course
          ? `${course.course_code ?? course.code ?? ""} ${course.title ?? course.name ?? ""}`.trim()
          : "—",
        durationMinutes: s !== null && e !== null && e > s ? Math.round((e - s) / 60000) : null,
        conflicts: conflicts.get(exam.id) ?? [],
      };
    })
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

export interface ExamFilters {
  query?: string;
  examType?: string | null;
  status?: string | null;
  sectionId?: string | null;
  onlyConflicts?: boolean;
}
export function filterExams(rows: readonly ExamRow[], f: ExamFilters): ExamRow[] {
  const q = f.query?.trim().toLowerCase();
  return rows.filter((r) => {
    if (f.examType && r.exam_type !== f.examType) return false;
    if (f.status && r.status !== f.status) return false;
    if (f.sectionId && r.section_id !== f.sectionId) return false;
    if (f.onlyConflicts && r.conflicts.length === 0) return false;
    if (!q) return true;
    return [r.title, r.sectionLabel, r.courseLabel, examTypeLabel(r.title), r.room_id ?? ""]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });
}

export function examsOverview(rows: readonly ExamRow[]) {
  return {
    total: rows.length,
    scheduled: rows.filter((r) => r.status === "scheduled").length,
    conflicted: rows.filter((r) => r.conflicts.length > 0).length,
  };
}

export interface ExamForm {
  section_id: string;
  title: string;
  /** نوع واجهة فقط؛ يُحفظ ضمن title ولا يُرسل عمودًا. */
  exam_type: string;
  starts_at: string;
  ends_at: string;
  status: string;
  room_id: string;
  instructor_id: string;
  total_score: string;
  instructions: string;
}
export function validateExamForm(form: ExamForm): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!form.section_id) errors.section_id = "الشعبة مطلوبة.";
  if (!form.title.trim()) errors.title = "عنوان الاختبار مطلوب.";
  if (!["midterm", "final", "quiz"].includes(form.exam_type))
    errors.exam_type = "نوع الاختبار مطلوب.";
  const s = time(form.starts_at);
  const e = time(form.ends_at);
  if (s === null) errors.starts_at = "وقت البدء مطلوب.";
  if (e === null) errors.ends_at = "وقت الانتهاء مطلوب.";
  if (s !== null && e !== null && e <= s) errors.ends_at = "الانتهاء يجب أن يكون بعد البدء.";
  if (form.total_score.trim()) {
    const n = Number(form.total_score);
    if (!Number.isFinite(n) || n < 1 || n > 1000) errors.total_score = "الدرجة الكلية بين 1 و1000.";
  }
  return errors;
}

/** تكرار ممنوع: اختبار غير ملغي للشعبة نفسها بالنوع ووقت البدء نفسهما. */
export function isDuplicateExam(
  exams: readonly ApiExam[],
  form: Pick<ExamForm, "section_id" | "exam_type" | "starts_at">,
  editingId?: string,
): boolean {
  return exams.some(
    (e) =>
      e.id !== editingId &&
      active(e) &&
      e.section_id === form.section_id &&
      deriveExamType(e.title) === form.exam_type &&
      time(e.starts_at) === time(form.starts_at),
  );
}

/** تحذير تعارض قبل الحفظ لموعد مقترح. */
export function proposedConflicts(exams: readonly ApiExam[], proposed: ApiExam): ConflictKind[] {
  return (
    detectExamConflicts([...exams.filter((e) => e.id !== proposed.id), proposed]).get(
      proposed.id,
    ) ?? []
  );
}

/** قاعة مرجعية بسعتها — من جدول rooms القائم. */
export interface ApiRoomRef {
  id: string;
  code?: string | null;
  name?: string | null;
  capacity?: number | null;
}
/** توزيع اختبار واحد على قاعة بعدد طلاب مخصص لها. */
export interface ExamRoomAllocation {
  id?: string;
  exam_id: string;
  section_id?: string | null;
  room_id: string;
  allocated_students: number;
  /** لقطة سعة القاعة وقت التوزيع إن غابت قائمة قاعات حية. */
  room_capacity?: number | null;
}
export interface AllocationRoomSummary {
  roomId: string;
  roomLabel: string;
  capacity: number | null;
  allocated: number;
  remaining: number | null;
  overCapacity: boolean;
}
export interface AllocationSummary {
  rooms: AllocationRoomSummary[];
  roomCount: number;
  totalAllocated: number;
  totalCapacity: number;
  remainingSeats: number;
  enrolled: number | null;
  /** طلاب مشمولون لم يغطهم التوزيع بعد (null إن غاب عدد المسجلين). */
  uncovered: number | null;
  overCapacity: boolean;
}
const roomLabel = (r?: ApiRoomRef) => (r ? (r.name ?? r.code ?? r.id) : "قاعة غير معروفة");

/** ملخص توزيع اختبار على قاعاته: سعة كل قاعة والمخصص والمتبقي والتغطية. */
export function allocationSummary(
  examId: string,
  allocations: readonly ExamRoomAllocation[],
  rooms: readonly ApiRoomRef[],
  enrolled?: number | null,
): AllocationSummary {
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const mine = allocations.filter((a) => a.exam_id === examId);
  const roomSummaries = mine.map((a) => {
    const room = byId.get(a.room_id);
    const capacity = room?.capacity ?? a.room_capacity ?? null;
    return {
      roomId: a.room_id,
      roomLabel: roomLabel(room),
      capacity,
      allocated: a.allocated_students,
      remaining: capacity === null ? null : capacity - a.allocated_students,
      overCapacity: capacity !== null && a.allocated_students > capacity,
    };
  });
  const totalAllocated = mine.reduce((sum, a) => sum + a.allocated_students, 0);
  const totalCapacity = roomSummaries.reduce((sum, r) => sum + (r.capacity ?? 0), 0);
  return {
    rooms: roomSummaries,
    roomCount: mine.length,
    totalAllocated,
    totalCapacity,
    remainingSeats: totalCapacity - totalAllocated,
    enrolled: enrolled ?? null,
    uncovered: enrolled == null ? null : Math.max(0, enrolled - totalAllocated),
    overCapacity: roomSummaries.some((r) => r.overCapacity),
  };
}

/** منع تجاوز سعة أي قاعة وتكرارها وتجاوز عدد المشمولين. */
export function validateAllocations(
  allocations: readonly ExamRoomAllocation[],
  rooms: readonly ApiRoomRef[],
  enrolled?: number | null,
): string[] {
  const errors: string[] = [];
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const seen = new Set<string>();
  let total = 0;
  for (const a of allocations) {
    if (seen.has(a.room_id)) errors.push("القاعة مكررة في التوزيع نفسه.");
    seen.add(a.room_id);
    if (!Number.isInteger(a.allocated_students) || a.allocated_students < 1)
      errors.push(`عدد الطلاب في ${roomLabel(byId.get(a.room_id))} يجب أن يكون عددًا صحيحًا موجبًا.`);
    const capacity = byId.get(a.room_id)?.capacity ?? a.room_capacity;
    if (capacity != null && a.allocated_students > capacity)
      errors.push(
        `المخصص (${a.allocated_students}) يتجاوز سعة ${roomLabel(byId.get(a.room_id))} (${capacity}).`,
      );
    total += a.allocated_students;
  }
  if (enrolled != null && total > enrolled)
    errors.push(`مجموع الموزعين (${total}) يتجاوز عدد المشمولين (${enrolled}).`);
  return [...new Set(errors)];
}

/** عدّادات المشمولين: اختبارات وشعب وطلاب بحسب مسجلي كل شعبة. */
export function includedCounts(
  rows: readonly ExamRow[],
  enrolledBySection: Readonly<Record<string, number>>,
) {
  const activeRows = rows.filter((r) => r.status !== "cancelled");
  return {
    exams: activeRows.length,
    sections: new Set(activeRows.map((r) => r.section_id)).size,
    students: activeRows.reduce((sum, r) => sum + (enrolledBySection[r.section_id] ?? 0), 0),
    scheduled: activeRows.filter((r) => r.status === "scheduled").length,
  };
}

/** أقرب اختبار قادم مجدول وعدّاده التنازلي من لحظة معطاة. */
export function nearestExam(rows: readonly ExamRow[], now: Date) {
  const upcoming = rows
    .filter(
      (r) =>
        r.status === "scheduled" &&
        time(r.starts_at) !== null &&
        time(r.starts_at)! > now.getTime(),
    )
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  if (!upcoming.length) return null;
  const row = upcoming[0];
  return { row, msUntil: time(row.starts_at)! - now.getTime() };
}
export function formatCountdown(ms: number): string {
  if (ms <= 0) return "بدأ الآن";
  const minutes = Math.floor(ms / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return `بعد ${days} يوم و${hours} ساعة`;
  if (hours > 0) return `بعد ${hours} ساعة و${mins} دقيقة`;
  return `بعد ${mins} دقيقة`;
}

/** أسباب نقص جدولة اختبار لتنبيه الإدارة. */
export function incompleteReasons(
  row: ExamRow,
  allocations: readonly ExamRoomAllocation[],
  enrolled?: number | null,
): string[] {
  if (row.status === "cancelled" || row.status === "completed") return [];
  const reasons: string[] = [];
  const mine = allocations.filter((a) => a.exam_id === row.id);
  if (!row.room_id && mine.length === 0) reasons.push("بلا قاعة");
  if (!row.instructor_id) reasons.push("بلا دكتور");
  if (row.total_score == null) reasons.push("بلا درجة كلية");
  if (row.status === "draft") reasons.push("مسودة غير منشورة");
  if (mine.length > 0 && enrolled != null) {
    const total = mine.reduce((sum, a) => sum + a.allocated_students, 0);
    if (total < enrolled) reasons.push(`التوزيع يغطي ${total} من ${enrolled} طالبًا`);
  }
  return reasons;
}
export function incompleteExams(
  rows: readonly ExamRow[],
  allocations: readonly ExamRoomAllocation[],
  enrolledBySection: Readonly<Record<string, number>> = {},
) {
  return rows
    .map((row) => ({
      row,
      reasons: incompleteReasons(row, allocations, enrolledBySection[row.section_id]),
    }))
    .filter((x) => x.reasons.length > 0);
}

/** اختبارات فترة للطباعة (من/إلى اختياريان، شاملة الطرفين باليوم). */
export function examsInPeriod(rows: readonly ExamRow[], from?: string, to?: string): ExamRow[] {
  return rows.filter((r) => {
    const day = r.starts_at.slice(0, 10);
    if (from && day < from) return false;
    if (to && day > to) return false;
    return true;
  });
}

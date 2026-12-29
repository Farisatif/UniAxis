/**
 * منطق شاشة الجداول الدراسية النقي — مهمة Zeref «الجداول»
 * (29 ديسمبر 2026). الربط حي من /api/schedules فوق lectures
 * القائم (section_id/instructor_id/room_id/starts_at/ends_at/status)
 * و/api/sections و/api/courses و/api/rooms و/api/doctors للأسماء،
 * وكلها مقيدة بنطاق قسم المستخدم خادميًا. لا بيانات تجريبية.
 *
 * كشف التعارض: محاضرتان غير ملغاتين تتداخلان زمنيًا
 * (starts_at < نهاية الأخرى وends_at > بدء الأخرى) وتشتركان في
 * القاعة نفسها أو الدكتور نفسه. المحاضرات المتجاورة (نهاية واحدة
 * = بدء الأخرى) ليست تعارضًا.
 */

export interface ApiSchedule {
  id: string;
  section_id: string;
  instructor_id?: string | null;
  room_id?: string | null;
  starts_at: string;
  ends_at: string;
  status?: string | null;
}

export interface ApiSectionRef {
  id: string;
  course_id: string;
  term_id?: string | null;
  section_code: string;
}

export interface ApiCourseRef {
  id: string;
  course_code?: string | null;
  code?: string | null;
  title?: string | null;
  name?: string | null;
}

export interface ApiRoomRef {
  id: string;
  code?: string | null;
  name?: string | null;
}

export interface ApiDoctorRef {
  id: string;
  full_name?: string | null;
  name?: string | null;
}

export const SCHEDULE_STATUS_LABELS: Record<string, string> = {
  scheduled: "مجدولة",
  in_progress: "جارية",
  completed: "منتهية",
  cancelled: "ملغاة",
};

export interface ScheduleRow extends ApiSchedule {
  sectionLabel: string;
  courseLabel: string;
  roomLabel: string;
  doctorLabel: string;
  termId: string | null;
  dayLabel: string;
  timeLabel: string;
  roomConflict: boolean;
  doctorConflict: boolean;
}

const DAY_LABELS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** تداخل زمني صارم؛ التجاور (نهاية = بدء) ليس تداخلًا. */
export function overlaps(a: ApiSchedule, b: ApiSchedule): boolean {
  const aStart = Date.parse(a.starts_at);
  const aEnd = Date.parse(a.ends_at);
  const bStart = Date.parse(b.starts_at);
  const bEnd = Date.parse(b.ends_at);
  if ([aStart, aEnd, bStart, bEnd].some((v) => Number.isNaN(v))) return false;
  return aStart < bEnd && bStart < aEnd;
}

const isCancelled = (row: ApiSchedule) => row.status === "cancelled";

/**
 * تعارضات كل محاضرة: قاعة مشتركة أو دكتور مشترك مع تداخل زمني،
 * والملغاة لا تُحدث تعارضًا ولا تُحتسب ضده.
 */
export function detectConflicts(
  rows: readonly ApiSchedule[],
): Map<string, { room: boolean; doctor: boolean }> {
  const out = new Map<string, { room: boolean; doctor: boolean }>();
  for (const row of rows) out.set(row.id, { room: false, doctor: false });
  const active = rows.filter((r) => !isCancelled(r));
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      if (!overlaps(a, b)) continue;
      if (a.room_id && a.room_id === b.room_id) {
        out.get(a.id)!.room = true;
        out.get(b.id)!.room = true;
      }
      if (a.instructor_id && a.instructor_id === b.instructor_id) {
        out.get(a.id)!.doctor = true;
        out.get(b.id)!.doctor = true;
      }
    }
  }
  return out;
}

function timeOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit", hour12: false });
}

export function joinSchedules(
  schedules: readonly ApiSchedule[],
  sections: readonly ApiSectionRef[],
  courses: readonly ApiCourseRef[],
  rooms: readonly ApiRoomRef[],
  doctors: readonly ApiDoctorRef[],
): ScheduleRow[] {
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const doctorById = new Map(doctors.map((d) => [d.id, d]));
  const conflicts = detectConflicts(schedules);
  return [...schedules]
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
    .map((row) => {
      const section = sectionById.get(row.section_id);
      const course = section ? courseById.get(section.course_id) : undefined;
      const room = row.room_id ? roomById.get(row.room_id) : undefined;
      const doctor = row.instructor_id ? doctorById.get(row.instructor_id) : undefined;
      const start = new Date(row.starts_at);
      return {
        ...row,
        sectionLabel: section?.section_code ?? row.section_id,
        courseLabel: course
          ? `${course.course_code ?? course.code ?? ""} ${course.title ?? course.name ?? ""}`.trim()
          : "—",
        roomLabel: room ? (room.name ?? room.code ?? room.id) : (row.room_id ?? "—"),
        doctorLabel: doctor
          ? (doctor.full_name ?? doctor.name ?? doctor.id)
          : (row.instructor_id ?? "—"),
        termId: section?.term_id ?? null,
        dayLabel: Number.isNaN(start.getTime()) ? "—" : DAY_LABELS[start.getDay()],
        timeLabel: `${timeOf(row.starts_at)} – ${timeOf(row.ends_at)}`,
        roomConflict: conflicts.get(row.id)?.room ?? false,
        doctorConflict: conflicts.get(row.id)?.doctor ?? false,
      };
    });
}

export interface ScheduleFilter {
  query: string;
  roomId: string | null;
  instructorId: string | null;
  sectionId: string | null;
  termId: string | null;
  /** يوم أسبوعي 0-6 (الأحد=0) أو null لكل الأيام. */
  weekday: number | null;
}

/** تصفية وبحث فوري في العميل بلا إعادة تحميل. */
export function filterSchedules(
  rows: readonly ScheduleRow[],
  filter: ScheduleFilter,
): ScheduleRow[] {
  const needle = filter.query.trim().toLowerCase();
  return rows.filter((row) => {
    if (filter.roomId && row.room_id !== filter.roomId) return false;
    if (filter.instructorId && row.instructor_id !== filter.instructorId) return false;
    if (filter.sectionId && row.section_id !== filter.sectionId) return false;
    if (filter.termId && row.termId !== filter.termId) return false;
    if (filter.weekday !== null && new Date(row.starts_at).getDay() !== filter.weekday)
      return false;
    if (needle) {
      const haystack =
        `${row.courseLabel} ${row.sectionLabel} ${row.roomLabel} ${row.doctorLabel} ${row.dayLabel}`.toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });
}

export function schedulesOverview(rows: readonly ScheduleRow[]) {
  return {
    total: rows.length,
    roomConflicts: rows.filter((r) => r.roomConflict).length,
    doctorConflicts: rows.filter((r) => r.doctorConflict).length,
  };
}

export interface ScheduleForm {
  section_id: string;
  instructor_id: string;
  room_id: string;
  starts_at: string;
  ends_at: string;
  status: string;
}

export function validateScheduleForm(form: ScheduleForm): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!form.section_id) errors.section_id = "اختر الشعبة.";
  if (!form.starts_at) errors.starts_at = "حدّد وقت البدء.";
  if (!form.ends_at) errors.ends_at = "حدّد وقت الانتهاء.";
  if (form.starts_at && form.ends_at && Date.parse(form.ends_at) <= Date.parse(form.starts_at)) {
    errors.ends_at = "وقت الانتهاء يجب أن يكون بعد وقت البدء.";
  }
  return errors;
}

/** تعارض النموذج مع محاضرات قائمة (تحذير قبل الحفظ، لا منع صامت). */
export function formConflicts(
  rows: readonly ApiSchedule[],
  form: ScheduleForm,
  excludeId?: string,
): { room: boolean; doctor: boolean } {
  const candidate: ApiSchedule = {
    id: excludeId ?? "__candidate__",
    section_id: form.section_id,
    instructor_id: form.instructor_id || null,
    room_id: form.room_id || null,
    starts_at: form.starts_at,
    ends_at: form.ends_at,
    status: form.status,
  };
  if (isCancelled(candidate)) return { room: false, doctor: false };
  let room = false;
  let doctor = false;
  for (const row of rows) {
    if (row.id === excludeId || isCancelled(row) || !overlaps(candidate, row)) continue;
    if (candidate.room_id && candidate.room_id === row.room_id) room = true;
    if (candidate.instructor_id && candidate.instructor_id === row.instructor_id) doctor = true;
  }
  return { room, doctor };
}

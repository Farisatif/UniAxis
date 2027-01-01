/**
 * منطق عرض القاعات والمعامل — مهمة «القاعات والمعامل»
 * (30 ديسمبر 2026). دوال نقية على نمط sections/sectionView.ts:
 * ربط القاعة بقسمها، بحث وفلاتر مركبة (نوع/حالة/قسم)، منع تكرار
 * رمز القاعة داخل القسم نفسه، وإشغال مشتق من صفوف lectures الحقيقية
 * (عدّ محاضرات اليوم والأسبوع لكل قاعة وتصنيف فراغ/ازدحام).
 *
 * حدود صادقة:
 * - room_type نص حر في الجدول الحي (classroom في البذرة)؛ التسميات
 *   العربية هنا للأنواع المعروفة فقط، وأي قيمة أخرى تُعرض كما هي.
 * - الإشغال عدّ محاضرات مجدولة تبدأ في اليوم/الأسبوع، لا نسبة زمن
 *   مشغول؛ المحاضرة الملغاة (cancelled/canceled) لا تُعدّ، وأي حالة
 *   أخرى تُعدّ لأن قيم lectures.status غير محصورة في مصدر مفحوص.
 * - حدود اليوم والأسبوع بتوقيت اليمن (UTC+3 بلا توقيت صيفي)،
 *   والأسبوع يبدأ الأحد (أسبوع العمل الجامعي) — افتراض موثق في
 *   docs/ROOMS_SERVICE.md.
 * - غياب صفوف المحاضرات (null) يعني «غير متاح» صراحة، لا صفرًا.
 */
export interface ApiRoom {
  id: string;
  department_id: string;
  code: string;
  name: string;
  capacity?: number | null;
  room_type?: string | null;
  status?: string | null;
}
export interface ApiDepartment {
  id: string;
  code?: string;
  name?: string;
}
export interface RoomRow extends ApiRoom {
  departmentLabel: string;
}
export const ROOM_STATUS_LABELS: Record<string, string> = {
  active: "نشطة",
  inactive: "غير نشطة",
  maintenance: "صيانة",
};
export const ROOM_TYPE_LABELS: Record<string, string> = {
  classroom: "قاعة دراسية",
  lab: "معمل",
  laboratory: "معمل",
  computer_lab: "معمل حاسوب",
  lecture_hall: "قاعة محاضرات",
  hall: "قاعة",
};
/** تسمية النوع: المعروف بالعربية، وأي نص حر آخر كما هو. */
export function roomTypeLabel(roomType: string | null | undefined): string {
  const value = (roomType ?? "").trim();
  if (!value) return "—";
  return ROOM_TYPE_LABELS[value.toLowerCase()] ?? value;
}
export function joinRooms(
  rooms: readonly ApiRoom[],
  departments: readonly ApiDepartment[],
): RoomRow[] {
  const deptById = new Map(departments.map((d) => [d.id, d]));
  return rooms.map((r) => {
    const dept = deptById.get(r.department_id);
    return { ...r, departmentLabel: dept ? (dept.name ?? dept.code ?? dept.id) : "—" };
  });
}
export interface RoomFilters {
  query?: string;
  departmentId?: string | null;
  roomType?: string | null;
  status?: string | null;
}
export function filterRooms(rows: readonly RoomRow[], f: RoomFilters): RoomRow[] {
  const q = (f.query ?? "").trim().toLowerCase();
  return rows.filter(
    (r) =>
      (!q ||
        `${r.code} ${r.name} ${r.departmentLabel} ${roomTypeLabel(r.room_type)}`
          .toLowerCase()
          .includes(q)) &&
      (!f.departmentId || r.department_id === f.departmentId) &&
      (!f.roomType || (r.room_type ?? "") === f.roomType) &&
      (!f.status || (r.status ?? "active") === f.status),
  );
}
/** الأنواع الموجودة فعلًا في القائمة (للفلتر) — لا قائمة مخترعة. */
export function roomTypes(rows: readonly ApiRoom[]): string[] {
  return [...new Set(rows.map((r) => (r.room_type ?? "").trim()).filter(Boolean))].sort();
}
const norm = (v: string) => v.trim().toLowerCase();
/** رمز القاعة فريد داخل قسمها (فحص واجهة؛ قيد قاعدة البيانات يحسم). */
export function isDuplicateRoomCode(
  rows: readonly ApiRoom[],
  candidate: { department_id: string; code: string },
  excludeId?: string,
): boolean {
  return rows.some(
    (r) =>
      r.id !== excludeId &&
      r.department_id === candidate.department_id &&
      norm(r.code) === norm(candidate.code),
  );
}
export function validateRoomForm(form: {
  department_id: string;
  code: string;
  name: string;
  capacity: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!form.department_id) errors.department_id = "اختر القسم.";
  if (!form.code.trim()) errors.code = "رمز القاعة مطلوب.";
  if (!form.name.trim()) errors.name = "اسم القاعة مطلوب.";
  if (form.capacity.trim() !== "") {
    const n = Number(form.capacity);
    if (!Number.isInteger(n) || n <= 0) errors.capacity = "السعة رقم موجب صحيح.";
  }
  return errors;
}

/** صف محاضرة كما يصل من lectures (الحقول اللازمة للإشغال فقط). */
export interface ApiLecture {
  room_id?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  status?: string | null;
}
/** إزاحة توقيت اليمن عن UTC بالدقائق (بلا توقيت صيفي). */
export const YEMEN_OFFSET_MINUTES = 180;

interface DayWindow {
  /** بداية اليوم المحلي (UTC ms) ونهايته الحصرية. */
  todayStart: number;
  todayEnd: number;
  /** بداية الأسبوع المحلي (الأحد) ونهايته الحصرية. */
  weekStart: number;
  weekEnd: number;
}
const DAY_MS = 24 * 60 * 60 * 1000;
/** حدود اليوم والأسبوع المحليين حول لحظة now بإزاحة ثابتة. */
export function dayWeekWindow(now: Date, offsetMinutes = YEMEN_OFFSET_MINUTES): DayWindow {
  const shifted = new Date(now.getTime() + offsetMinutes * 60_000);
  const localMidnightShifted = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );
  const todayStart = localMidnightShifted - offsetMinutes * 60_000;
  const weekStart = todayStart - shifted.getUTCDay() * DAY_MS;
  return {
    todayStart,
    todayEnd: todayStart + DAY_MS,
    weekStart,
    weekEnd: weekStart + 7 * DAY_MS,
  };
}
const isCancelled = (status: string | null | undefined): boolean =>
  ["cancelled", "canceled"].includes((status ?? "").trim().toLowerCase());

export interface RoomLectureCounts {
  today: number;
  week: number;
}
/**
 * عدّ محاضرات كل قاعة التي تبدأ اليوم/هذا الأسبوع. صف بلا قاعة أو
 * بلا وقت بداية صالح أو ملغى لا يُعدّ — لا يُخترع له موعد.
 */
export function countRoomLectures(
  lectures: readonly ApiLecture[],
  now: Date,
  offsetMinutes = YEMEN_OFFSET_MINUTES,
): Map<string, RoomLectureCounts> {
  const w = dayWeekWindow(now, offsetMinutes);
  const out = new Map<string, RoomLectureCounts>();
  for (const lecture of lectures) {
    if (!lecture.room_id || isCancelled(lecture.status)) continue;
    const start = lecture.starts_at ? Date.parse(lecture.starts_at) : NaN;
    if (!Number.isFinite(start) || start < w.weekStart || start >= w.weekEnd) continue;
    const counts = out.get(lecture.room_id) ?? { today: 0, week: 0 };
    counts.week += 1;
    if (start >= w.todayStart && start < w.todayEnd) counts.today += 1;
    out.set(lecture.room_id, counts);
  }
  return out;
}

export type RoomLoadLevel = "unknown" | "free" | "light" | "busy" | "crowded";
export const ROOM_LOAD_LABELS: Record<RoomLoadLevel, string> = {
  unknown: "غير متاح",
  free: "فارغة هذا الأسبوع",
  light: "إشغال خفيف",
  busy: "مشغولة",
  crowded: "مزدحمة",
};
/**
 * تصنيف عرض فقط من عدّ المحاضرات: أسبوع بلا محاضرات فارغ، و4+
 * محاضرات اليوم أو 15+ في الأسبوع ازدحام، و2+ اليوم أو 8+ في
 * الأسبوع انشغال، وما دون ذلك خفيف. العتبات افتراض عرض موثق.
 */
export function classifyRoomLoad(counts: RoomLectureCounts | null): RoomLoadLevel {
  if (!counts) return "unknown";
  if (counts.week === 0) return "free";
  if (counts.today >= 4 || counts.week >= 15) return "crowded";
  if (counts.today >= 2 || counts.week >= 8) return "busy";
  return "light";
}

export interface RoomOccupancy {
  room_id: string;
  /** null حين الإشغال غير متاح — لا صفر مخترع. */
  todayCount: number | null;
  weekCount: number | null;
  level: RoomLoadLevel;
}
/**
 * إشغال كل قاعة من صفوف lectures؛ lectures=null (تعذر الجلب) يعيد
 * «غير متاح» لكل قاعة بدل أصفار كاذبة.
 */
export function buildRoomOccupancy(
  rooms: readonly { id: string }[],
  lectures: readonly ApiLecture[] | null,
  now: Date,
  offsetMinutes = YEMEN_OFFSET_MINUTES,
): RoomOccupancy[] {
  if (!lectures) {
    return rooms.map((r) => ({
      room_id: r.id,
      todayCount: null,
      weekCount: null,
      level: "unknown" as RoomLoadLevel,
    }));
  }
  const counts = countRoomLectures(lectures, now, offsetMinutes);
  return rooms.map((r) => {
    const c = counts.get(r.id) ?? { today: 0, week: 0 };
    return {
      room_id: r.id,
      todayCount: c.today,
      weekCount: c.week,
      level: classifyRoomLoad(c),
    };
  });
}

export function roomsOverview(
  rows: readonly RoomRow[],
  occupancyRows?: readonly RoomOccupancy[] | null,
) {
  const capacities = rows
    .map((r) => r.capacity)
    .filter((c): c is number => typeof c === "number" && Number.isFinite(c));
  return {
    total: rows.length,
    active: rows.filter((r) => (r.status ?? "active") === "active").length,
    maintenance: rows.filter((r) => r.status === "maintenance").length,
    /** مجموع السعات المعروفة فقط؛ null إن لا سعة معروفة أصلًا. */
    totalCapacity: capacities.length ? capacities.reduce((a, b) => a + b, 0) : null,
    /** عدد المزدحمة؛ null حين الإشغال غير متاح. */
    crowded: occupancyRows ? occupancyRows.filter((o) => o.level === "crowded").length : null,
  };
}

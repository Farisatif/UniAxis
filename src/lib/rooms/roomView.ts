/**
 * منطق عرض القاعات والمعامل — مهمة «القاعات والمعامل»
 * (30 ديسمبر 2026). دوال نقية على نمط sections/sectionView.ts:
 * ربط القاعة بقسمها، بحث وفلاتر مركبة (قسم/نوع/حالة/مبنى/سعة
 * دنيا/تجهيزات)، منع تكرار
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
  /** من خدمة القاعات المدموجة PR #80 وترحيل 22_rooms.sql. */
  building?: string | null;
  floor?: number | null;
  /** نص حر كما في الجدول الحي (equipment text). */
  equipment?: string | null;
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
  /** مبنى بعينه (قيمة موجودة فعلًا في البيانات). */
  building?: string | null;
  /** سعة دنيا: قاعة بسعة مجهولة لا تطابق فلتر سعة — لا تُخترع لها سعة. */
  minCapacity?: number | null;
  /** بحث جزئي في نص التجهيزات الحر (غير حساس لحالة الأحرف). */
  equipment?: string | null;
}
export function filterRooms(rows: readonly RoomRow[], f: RoomFilters): RoomRow[] {
  const q = (f.query ?? "").trim().toLowerCase();
  const eq = (f.equipment ?? "").trim().toLowerCase();
  return rows.filter(
    (r) =>
      (!q ||
        `${r.code} ${r.name} ${r.departmentLabel} ${roomTypeLabel(r.room_type)} ${r.building ?? ""} ${r.equipment ?? ""}`
          .toLowerCase()
          .includes(q)) &&
      (!f.departmentId || r.department_id === f.departmentId) &&
      (!f.roomType || (r.room_type ?? "") === f.roomType) &&
      (!f.status || (r.status ?? "active") === f.status) &&
      (!f.building || (r.building ?? "").trim() === f.building) &&
      (f.minCapacity === undefined ||
        f.minCapacity === null ||
        (typeof r.capacity === "number" && r.capacity >= f.minCapacity)) &&
      (!eq || (r.equipment ?? "").toLowerCase().includes(eq)),
  );
}
/** الأنواع الموجودة فعلًا في القائمة (للفلتر) — لا قائمة مخترعة. */
export function roomTypes(rows: readonly ApiRoom[]): string[] {
  return [...new Set(rows.map((r) => (r.room_type ?? "").trim()).filter(Boolean))].sort();
}
/** المباني الموجودة فعلًا في القائمة (للفلتر) — لا قائمة مخترعة. */
export function roomBuildings(rows: readonly ApiRoom[]): string[] {
  return [...new Set(rows.map((r) => (r.building ?? "").trim()).filter(Boolean))].sort();
}
/** قيم التجهيزات الموجودة فعلًا (اقتراحات بحث جزئي) — لا قائمة مخترعة. */
export function roomEquipmentValues(rows: readonly ApiRoom[]): string[] {
  return [...new Set(rows.map((r) => (r.equipment ?? "").trim()).filter(Boolean))].sort();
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
  floor?: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!form.department_id) errors.department_id = "اختر القسم.";
  if (!form.code.trim()) errors.code = "رمز القاعة مطلوب.";
  if (!form.name.trim()) errors.name = "اسم القاعة مطلوب.";
  if (form.capacity.trim() !== "") {
    const n = Number(form.capacity);
    if (!Number.isInteger(n) || n <= 0) errors.capacity = "السعة رقم موجب صحيح.";
  }
  if ((form.floor ?? "").trim() !== "") {
    const n = Number(form.floor);
    if (!Number.isInteger(n) || n < -10 || n > 200)
      errors.floor = "الطابق رقم صحيح بين -10 و200 (السالب لقبو).";
  }
  return errors;
}

/** صف محاضرة كما يصل من lectures (الحقول اللازمة للإشغال فقط). */
export interface ApiLecture {
  id?: string | null;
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

/** أيام الأسبوع المحلي بدءًا بالأحد (مطابق dayWeekWindow). */
export const WEEK_DAY_LABELS = [
  "الأحد",
  "الاثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
] as const;
export type DayPeriod = "morning" | "noon" | "evening";
/**
 * فترات اليوم المحلي بساعة البدء: صباح 06–12، ظهر 12–17،
 * مساء 17–22. محاضرة تبدأ خارجها (ليلًا مثلًا) تُعدّ في مجموع
 * يومها وفي outsidePeriods صراحة، لا تُحشر في فترة لا تنتمي لها.
 * الحدود افتراض عرض موثق في docs/ROOMS_SERVICE.md.
 */
export const DAY_PERIODS: readonly {
  key: DayPeriod;
  label: string;
  fromHour: number;
  toHour: number;
}[] = [
  { key: "morning", label: "صباح (6–12)", fromHour: 6, toHour: 12 },
  { key: "noon", label: "ظهر (12–17)", fromHour: 12, toHour: 17 },
  { key: "evening", label: "مساء (17–22)", fromHour: 17, toHour: 22 },
];
export interface WeeklyOccupancyDay {
  /** 0 الأحد … 6 السبت (محلي). */
  dayIndex: number;
  label: string;
  /** تاريخ اليوم المحلي YYYY-MM-DD. */
  date: string;
  periods: Record<DayPeriod, number>;
  /** محاضرات تبدأ خارج الفترات الثلاث في هذا اليوم. */
  outsidePeriods: number;
  total: number;
  level: RoomLoadLevel;
}
export interface WeeklyOccupancyGrid {
  days: WeeklyOccupancyDay[];
  totalWeek: number;
}
/**
 * تصنيف يوم من مجموع محاضرات القاعات المرئية فيه — عتبات عرض
 * موثقة: 0 فارغ، 1–5 خفيف، 6–11 مشغول، 12+ مزدحم.
 */
export function classifyDayLoad(total: number): RoomLoadLevel {
  if (total === 0) return "free";
  if (total >= 12) return "crowded";
  if (total >= 6) return "busy";
  return "light";
}
/**
 * شبكة إشغال أسبوعية (أيام × فترات) من صفوف lectures نفسها التي
 * يعدّها countRoomLectures: الملغاة وبلا وقت صالح وخارج الأسبوع
 * لا تُعدّ. lectures=null (تعذر الجلب) يعيد null — «غير متاح»
 * صراحة لا شبكة أصفار كاذبة. العدّ بمحاضرات تبدأ في اليوم/الفترة
 * بتوقيت اليمن، لا بساعات إشغال.
 */
export function buildWeeklyOccupancyGrid(
  lectures: readonly ApiLecture[] | null,
  now: Date,
  offsetMinutes = YEMEN_OFFSET_MINUTES,
): WeeklyOccupancyGrid | null {
  if (!lectures) return null;
  const w = dayWeekWindow(now, offsetMinutes);
  const days: WeeklyOccupancyDay[] = WEEK_DAY_LABELS.map((label, dayIndex) => {
    const local = new Date(w.weekStart + dayIndex * DAY_MS + offsetMinutes * 60_000);
    return {
      dayIndex,
      label,
      date: local.toISOString().slice(0, 10),
      periods: { morning: 0, noon: 0, evening: 0 },
      outsidePeriods: 0,
      total: 0,
      level: "free" as RoomLoadLevel,
    };
  });
  for (const lecture of lectures) {
    if (!lecture.room_id || isCancelled(lecture.status)) continue;
    const start = lecture.starts_at ? Date.parse(lecture.starts_at) : NaN;
    if (!Number.isFinite(start) || start < w.weekStart || start >= w.weekEnd) continue;
    const dayIndex = Math.floor((start - w.weekStart) / DAY_MS);
    const localHour = new Date(start + offsetMinutes * 60_000).getUTCHours();
    const day = days[dayIndex];
    day.total += 1;
    const period = DAY_PERIODS.find((p) => localHour >= p.fromHour && localHour < p.toHour);
    if (period) day.periods[period.key] += 1;
    else day.outsidePeriods += 1;
  }
  for (const day of days) day.level = classifyDayLoad(day.total);
  return { days, totalWeek: days.reduce((a, d) => a + d.total, 0) };
}

/** رمز القاعة فريد داخل مبناها أيضًا (رد فارس 20:49) — فحص واجهة. */
export function isDuplicateRoomInBuilding(
  rows: readonly ApiRoom[],
  candidate: { building?: string | null; code: string },
  excludeId?: string,
): boolean {
  const building = norm(candidate.building ?? "");
  if (!building) return false;
  return rows.some(
    (r) =>
      r.id !== excludeId &&
      norm(r.building ?? "") === building &&
      norm(r.code) === norm(candidate.code),
  );
}

/** تفكيك نص التجهيزات الحر إلى عناصر (فواصل عربية/إنجليزية/أسطر). */
export function parseEquipment(text: string | null | undefined): string[] {
  return [
    ...new Set(
      (text ?? "")
        .split(/[،,؛;/\n]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
}

export interface EquipmentRegistryItem {
  name: string;
  /** القاعات التي تحمل هذا التجهيز (رمز + حالة). */
  rooms: { id: string; code: string; status: string }[];
  /** تجهيز في قاعة واحدة فقط = نقطة نقص/خطر عند إيقافها. */
  scarce: boolean;
}
export interface EquipmentRegistry {
  items: EquipmentRegistryItem[];
  /** قاعات نشطة بلا أي تجهيزات مسجلة — تنبيه نقص صريح. */
  activeWithoutEquipment: { id: string; code: string }[];
}
/** سجل تجهيزات تفصيلي من النص الحر القائم — لا جدول جديد مخترع. */
export function buildEquipmentRegistry(rows: readonly ApiRoom[]): EquipmentRegistry {
  const byName = new Map<string, EquipmentRegistryItem>();
  const activeWithoutEquipment: { id: string; code: string }[] = [];
  for (const room of rows) {
    const items = parseEquipment(room.equipment);
    if (items.length === 0 && (room.status ?? "active") === "active") {
      activeWithoutEquipment.push({ id: room.id, code: room.code });
    }
    for (const name of items) {
      const item = byName.get(name.toLowerCase()) ?? { name, rooms: [], scarce: false };
      item.rooms.push({ id: room.id, code: room.code, status: room.status ?? "active" });
      byName.set(name.toLowerCase(), item);
    }
  }
  const items = [...byName.values()]
    .map((i) => ({ ...i, scarce: i.rooms.length === 1 }))
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));
  return { items, activeWithoutEquipment };
}

/**
 * بدائل مشابهة لقاعة (عند إيقافها/نقص تجهيزها): نشطة، نفس النوع
 * أو المبنى، سعة قريبة إن عُرفت، وتجهيزات مشتركة ترفع الترتيب.
 */
export function similarRooms(
  target: ApiRoom,
  rows: readonly ApiRoom[],
  limit = 3,
): { room: ApiRoom; sharedEquipment: string[] }[] {
  const targetEquipment = new Set(parseEquipment(target.equipment).map((e) => e.toLowerCase()));
  return rows
    .filter((r) => r.id !== target.id && (r.status ?? "active") === "active")
    .map((room) => {
      const sharedEquipment = parseEquipment(room.equipment).filter((e) =>
        targetEquipment.has(e.toLowerCase()),
      );
      let score = sharedEquipment.length * 3;
      if ((room.room_type ?? "") === (target.room_type ?? "") && target.room_type) score += 2;
      if (norm(room.building ?? "") === norm(target.building ?? "") && target.building) score += 1;
      if (typeof room.capacity === "number" && typeof target.capacity === "number") {
        if (room.capacity >= target.capacity) score += 2;
        else if (room.capacity >= target.capacity * 0.8) score += 1;
      }
      return { room, sharedEquipment, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ room, sharedEquipment }) => ({ room, sharedEquipment }));
}

/** ساعات إتاحة الأسبوع للعرض: فترات 06–22 (16 ساعة) × 7 أيام. */
export const WEEK_AVAILABLE_HOURS = 16 * 7;
export interface RoomOccupancyDetail {
  room_id: string;
  /** ساعات محاضرات الأسبوع (من ends_at؛ بلا نهاية صالحة لا تُعدّ). */
  weekHours: number | null;
  /** نسبة الإشغال من ساعات إتاحة الأسبوع، مقربة لخانة عشرية. */
  occupancyPercent: number | null;
  /** محاضرات مستقبلية غير ملغاة من الآن (ضمن نافذة الجلب). */
  futureCount: number | null;
  /** أقرب محاضرة مستقبلية (معرّف ووقت) إن وجدت. */
  nextLecture: { id: string | null; starts_at: string } | null;
}
/**
 * تفاصيل إشغال لكل قاعة من صفوف lectures نفسها. lectures=null
 * يعيد nulls صريحة. المحاضرة بلا ends_at صالح بعد بدايتها لا
 * تضيف ساعات مخترعة.
 */
export function buildRoomOccupancyDetails(
  rooms: readonly { id: string }[],
  lectures: readonly (ApiLecture & { id?: string | null })[] | null,
  now: Date,
  offsetMinutes = YEMEN_OFFSET_MINUTES,
): RoomOccupancyDetail[] {
  if (!lectures) {
    return rooms.map((r) => ({
      room_id: r.id,
      weekHours: null,
      occupancyPercent: null,
      futureCount: null,
      nextLecture: null,
    }));
  }
  const w = dayWeekWindow(now, offsetMinutes);
  return rooms.map((room) => {
    let weekMs = 0;
    let futureCount = 0;
    let next: RoomOccupancyDetail["nextLecture"] = null;
    for (const lecture of lectures) {
      if (lecture.room_id !== room.id || isCancelled(lecture.status)) continue;
      const start = lecture.starts_at ? Date.parse(lecture.starts_at) : NaN;
      if (!Number.isFinite(start)) continue;
      if (start >= w.weekStart && start < w.weekEnd) {
        const end = lecture.ends_at ? Date.parse(lecture.ends_at) : NaN;
        if (Number.isFinite(end) && end > start) weekMs += end - start;
      }
      if (start >= now.getTime()) {
        futureCount += 1;
        if (!next || start < Date.parse(next.starts_at)) {
          next = { id: lecture.id ?? null, starts_at: new Date(start).toISOString() };
        }
      }
    }
    const weekHours = Math.round((weekMs / 3_600_000) * 10) / 10;
    return {
      room_id: room.id,
      weekHours,
      occupancyPercent: Math.round((weekHours / WEEK_AVAILABLE_HOURS) * 1000) / 10,
      futureCount,
      nextLecture: next,
    };
  });
}

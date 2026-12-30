import { describe, expect, it } from "vitest";
import {
  buildRoomOccupancy,
  buildWeeklyOccupancyGrid,
  classifyDayLoad,
  classifyRoomLoad,
  countRoomLectures,
  dayWeekWindow,
  filterRooms,
  isDuplicateRoomCode,
  joinRooms,
  roomBuildings,
  roomEquipmentValues,
  roomTypeLabel,
  roomTypes,
  roomsOverview,
  validateRoomForm,
  type ApiLecture,
  type ApiRoom,
} from "./roomView";

/**
 * اختبارات خدمة عرض القاعات — مهمة «القاعات والمعامل».
 * لحظة ثابتة: الأربعاء 30 ديسمبر 2026، 10:00 بتوقيت اليمن
 * (07:00 UTC)؛ الأسبوع يبدأ الأحد 27 ديسمبر محليًا.
 */
const NOW = new Date("2026-12-30T07:00:00.000Z");

const ROOMS: ApiRoom[] = [
  {
    id: "room-1",
    department_id: "dept-it",
    code: "A-101",
    name: "قاعة المحاضرات الكبرى",
    capacity: 120,
    room_type: "classroom",
    status: "active",
    building: "المبنى الرئيسي",
    floor: 1,
    equipment: "جهاز عرض، سبورة ذكية",
  },
  {
    id: "room-2",
    department_id: "dept-it",
    code: "LAB-2",
    name: "معمل الشبكات",
    capacity: 30,
    room_type: "computer_lab",
    status: "maintenance",
    building: "مبنى المعامل",
    floor: 2,
    equipment: "أجهزة حاسوب، شبكة",
  },
  {
    id: "room-3",
    department_id: "dept-med",
    code: "B-9",
    name: "قاعة التشريح",
    capacity: null,
    room_type: "anatomy_theatre",
    status: "inactive",
  },
];
const DEPARTMENTS = [
  { id: "dept-it", code: "IT", name: "تقنية المعلومات" },
  { id: "dept-med", code: "MED", name: "الطب" },
];

describe("ربط القاعة بقسمها وتصفيتها", () => {
  it("يربط اسم القسم ويعرض — لقسم غير معروف", () => {
    const rows = joinRooms(ROOMS, DEPARTMENTS);
    expect(rows[0].departmentLabel).toBe("تقنية المعلومات");
    expect(joinRooms([ROOMS[0]], [])[0].departmentLabel).toBe("—");
  });

  it("بحث وفلاتر نوع/حالة/قسم مركبة", () => {
    const rows = joinRooms(ROOMS, DEPARTMENTS);
    expect(filterRooms(rows, { query: "شبكات" }).map((r) => r.id)).toEqual(["room-2"]);
    expect(filterRooms(rows, { query: "a-101" }).map((r) => r.id)).toEqual(["room-1"]);
    expect(filterRooms(rows, { roomType: "classroom" }).map((r) => r.id)).toEqual(["room-1"]);
    expect(filterRooms(rows, { status: "maintenance" }).map((r) => r.id)).toEqual(["room-2"]);
    expect(filterRooms(rows, { departmentId: "dept-med" }).map((r) => r.id)).toEqual(["room-3"]);
    expect(
      filterRooms(rows, { departmentId: "dept-it", status: "active" }).map((r) => r.id),
    ).toEqual(["room-1"]);
    expect(filterRooms(rows, { query: "غير موجود" })).toEqual([]);
  });

  it("أنواع الفلتر من البيانات فعلًا وتسمية النوع الحر كما هو", () => {
    expect(roomTypes(ROOMS)).toEqual(["anatomy_theatre", "classroom", "computer_lab"]);
    expect(roomTypeLabel("classroom")).toBe("قاعة دراسية");
    expect(roomTypeLabel("anatomy_theatre")).toBe("anatomy_theatre");
    expect(roomTypeLabel(null)).toBe("—");
    expect(roomTypeLabel("  ")).toBe("—");
  });

  it("تكرار الرمز داخل القسم نفسه فقط، بلا حساسية حالة/مسافات", () => {
    expect(isDuplicateRoomCode(ROOMS, { department_id: "dept-it", code: " a-101 " })).toBe(true);
    expect(isDuplicateRoomCode(ROOMS, { department_id: "dept-med", code: "A-101" })).toBe(false);
    expect(isDuplicateRoomCode(ROOMS, { department_id: "dept-it", code: "A-101" }, "room-1")).toBe(
      false,
    );
  });

  it("تحقق النموذج: قسم ورمز واسم مطلوبة وسعة موجبة صحيحة", () => {
    expect(validateRoomForm({ department_id: "", code: "", name: "", capacity: "" })).toEqual({
      department_id: "اختر القسم.",
      code: "رمز القاعة مطلوب.",
      name: "اسم القاعة مطلوب.",
    });
    expect(
      validateRoomForm({ department_id: "d", code: "A", name: "قاعة", capacity: "-3" }).capacity,
    ).toBeTruthy();
    expect(
      validateRoomForm({ department_id: "d", code: "A", name: "قاعة", capacity: "2.5" }).capacity,
    ).toBeTruthy();
    expect(
      validateRoomForm({ department_id: "d", code: "A", name: "قاعة", capacity: "40" }),
    ).toEqual({});
  });
});

describe("إشغال القاعات من المحاضرات", () => {
  it("حدود اليوم والأسبوع بتوقيت اليمن والأسبوع يبدأ الأحد", () => {
    const w = dayWeekWindow(NOW);
    // منتصف ليل الأربعاء محليًا = 21:00 UTC الثلاثاء.
    expect(new Date(w.todayStart).toISOString()).toBe("2026-12-29T21:00:00.000Z");
    expect(new Date(w.todayEnd).toISOString()).toBe("2026-12-30T21:00:00.000Z");
    // الأحد 27 ديسمبر محليًا = 21:00 UTC السبت 26.
    expect(new Date(w.weekStart).toISOString()).toBe("2026-12-26T21:00:00.000Z");
    expect(new Date(w.weekEnd).toISOString()).toBe("2027-01-02T21:00:00.000Z");
  });

  it("يعدّ اليوم والأسبوع ويستبعد الملغاة وخارج الأسبوع وبلا قاعة/وقت", () => {
    const lectures: ApiLecture[] = [
      { room_id: "room-1", starts_at: "2026-12-30T05:00:00.000Z", status: "scheduled" },
      { room_id: "room-1", starts_at: "2026-12-30T20:30:00.000Z", status: "scheduled" },
      // 21:30 UTC = 00:30 الخميس محليًا: في الأسبوع لا اليوم.
      { room_id: "room-1", starts_at: "2026-12-30T21:30:00.000Z", status: "scheduled" },
      { room_id: "room-1", starts_at: "2026-12-28T05:00:00.000Z", status: "completed" },
      { room_id: "room-1", starts_at: "2026-12-30T06:00:00.000Z", status: "cancelled" },
      { room_id: "room-1", starts_at: "2026-12-20T05:00:00.000Z", status: "scheduled" },
      { room_id: null, starts_at: "2026-12-30T05:00:00.000Z", status: "scheduled" },
      { room_id: "room-2", starts_at: "ليس وقتًا", status: "scheduled" },
      { room_id: "room-2", starts_at: null, status: "scheduled" },
    ];
    const counts = countRoomLectures(lectures, NOW);
    expect(counts.get("room-1")).toEqual({ today: 2, week: 4 });
    expect(counts.get("room-2")).toBeUndefined();
  });

  it("تصنيف الفراغ والازدحام بعتباته الموثقة", () => {
    expect(classifyRoomLoad(null)).toBe("unknown");
    expect(classifyRoomLoad({ today: 0, week: 0 })).toBe("free");
    expect(classifyRoomLoad({ today: 1, week: 3 })).toBe("light");
    expect(classifyRoomLoad({ today: 2, week: 3 })).toBe("busy");
    expect(classifyRoomLoad({ today: 0, week: 8 })).toBe("busy");
    expect(classifyRoomLoad({ today: 4, week: 4 })).toBe("crowded");
    expect(classifyRoomLoad({ today: 0, week: 15 })).toBe("crowded");
  });

  it("بناء الإشغال: قاعة بلا محاضرات فارغة، وnull يعني غير متاح لا صفرًا", () => {
    const lectures: ApiLecture[] = [
      { room_id: "room-1", starts_at: "2026-12-30T05:00:00.000Z", status: "scheduled" },
    ];
    expect(buildRoomOccupancy(ROOMS, lectures, NOW)).toEqual([
      { room_id: "room-1", todayCount: 1, weekCount: 1, level: "light" },
      { room_id: "room-2", todayCount: 0, weekCount: 0, level: "free" },
      { room_id: "room-3", todayCount: 0, weekCount: 0, level: "free" },
    ]);
    const unavailable = buildRoomOccupancy(ROOMS, null, NOW);
    expect(unavailable.every((o) => o.todayCount === null && o.level === "unknown")).toBe(true);
  });

  it("نظرة عامة: سعات معروفة فقط ومزدحمة null عند غياب الإشغال", () => {
    const rows = joinRooms(ROOMS, DEPARTMENTS);
    expect(roomsOverview(rows, null)).toEqual({
      total: 3,
      active: 1,
      maintenance: 1,
      totalCapacity: 150,
      crowded: null,
    });
    expect(roomsOverview(joinRooms([ROOMS[2]], DEPARTMENTS)).totalCapacity).toBeNull();
  });
});

describe("فلاتر المبنى والسعة والتجهيزات", () => {
  const rows = joinRooms(ROOMS, DEPARTMENTS);
  it("مبنى بعينه وسعة دنيا وتجهيزات جزئية، مركبة معًا", () => {
    expect(filterRooms(rows, { building: "مبنى المعامل" }).map((r) => r.id)).toEqual(["room-2"]);
    expect(filterRooms(rows, { minCapacity: 50 }).map((r) => r.id)).toEqual(["room-1"]);
    // سعة مجهولة (room-3) لا تطابق فلتر سعة — لا سعة مخترعة.
    expect(filterRooms(rows, { minCapacity: 1 }).map((r) => r.id)).toEqual(["room-1", "room-2"]);
    expect(filterRooms(rows, { equipment: "عرض" }).map((r) => r.id)).toEqual(["room-1"]);
    expect(filterRooms(rows, { equipment: "حاسوب" }).map((r) => r.id)).toEqual(["room-2"]);
    expect(
      filterRooms(rows, { building: "المبنى الرئيسي", minCapacity: 100, equipment: "سبورة" }).map(
        (r) => r.id,
      ),
    ).toEqual(["room-1"]);
    expect(filterRooms(rows, { building: "المبنى الرئيسي", minCapacity: 200 })).toEqual([]);
    // البحث النصي يشمل المبنى والتجهيزات أيضًا.
    expect(filterRooms(rows, { query: "المعامل" }).map((r) => r.id)).toEqual(["room-2"]);
  });
  it("قوائم الفلتر من البيانات فعلًا", () => {
    expect(roomBuildings(ROOMS)).toEqual(["المبنى الرئيسي", "مبنى المعامل"]);
    expect(roomEquipmentValues(ROOMS)).toEqual(["أجهزة حاسوب، شبكة", "جهاز عرض، سبورة ذكية"]);
  });
  it("تحقق الطابق: صحيح ضمن -10..200 أو فارغ", () => {
    const base = { department_id: "d", code: "A", name: "قاعة", capacity: "40" };
    expect(validateRoomForm({ ...base, floor: "" })).toEqual({});
    expect(validateRoomForm({ ...base, floor: "-1" })).toEqual({});
    expect(validateRoomForm({ ...base, floor: "2.5" }).floor).toBeTruthy();
    expect(validateRoomForm({ ...base, floor: "500" }).floor).toBeTruthy();
  });
});

describe("شبكة الإشغال الأسبوعية (أيام × فترات)", () => {
  it("توزع المحاضرات على اليوم والفترة بتوقيت اليمن وتستبعد الملغاة وخارج الأسبوع", () => {
    const lectures: ApiLecture[] = [
      // الأربعاء 30 ديسمبر: 05Z=08 محلي صباح، 10Z=13 ظهر، 15Z=18 مساء، 20Z=23 خارج الفترات.
      { room_id: "room-1", starts_at: "2026-12-30T05:00:00.000Z", status: "scheduled" },
      { room_id: "room-1", starts_at: "2026-12-30T10:00:00.000Z", status: "scheduled" },
      { room_id: "room-2", starts_at: "2026-12-30T15:00:00.000Z", status: "scheduled" },
      { room_id: "room-2", starts_at: "2026-12-30T20:00:00.000Z", status: "scheduled" },
      { room_id: "room-1", starts_at: "2026-12-30T06:00:00.000Z", status: "cancelled" },
      // الأحد 27 ديسمبر 05Z صباح.
      { room_id: "room-1", starts_at: "2026-12-27T05:00:00.000Z", status: "completed" },
      // خارج الأسبوع.
      { room_id: "room-1", starts_at: "2026-12-20T05:00:00.000Z", status: "scheduled" },
      { room_id: null, starts_at: "2026-12-30T05:00:00.000Z", status: "scheduled" },
    ];
    const grid = buildWeeklyOccupancyGrid(lectures, NOW);
    expect(grid?.totalWeek).toBe(5);
    expect(grid?.days.map((d) => d.label)).toEqual([
      "الأحد",
      "الاثنين",
      "الثلاثاء",
      "الأربعاء",
      "الخميس",
      "الجمعة",
      "السبت",
    ]);
    expect(grid?.days[0]).toMatchObject({
      date: "2026-12-27",
      periods: { morning: 1, noon: 0, evening: 0 },
      total: 1,
      level: "light",
    });
    expect(grid?.days[3]).toMatchObject({
      date: "2026-12-30",
      periods: { morning: 1, noon: 1, evening: 1 },
      outsidePeriods: 1,
      total: 4,
    });
    expect(grid?.days[5]).toMatchObject({ total: 0, level: "free" });
  });
  it("null يعني غير متاح لا شبكة أصفار، وعتبات اليوم موثقة", () => {
    expect(buildWeeklyOccupancyGrid(null, NOW)).toBeNull();
    expect(buildWeeklyOccupancyGrid([], NOW)?.totalWeek).toBe(0);
    expect(classifyDayLoad(0)).toBe("free");
    expect(classifyDayLoad(5)).toBe("light");
    expect(classifyDayLoad(6)).toBe("busy");
    expect(classifyDayLoad(12)).toBe("crowded");
  });
});

import {
  buildEquipmentRegistry,
  buildRoomOccupancyDetails,
  isDuplicateRoomInBuilding,
  parseEquipment,
  similarRooms,
} from "./roomView";

describe("فجوات رد فارس 20:49", () => {
  it("تفرّد رمز القاعة داخل المبنى", () => {
    expect(isDuplicateRoomInBuilding(ROOMS, { building: "المبنى الرئيسي", code: "a-101" })).toBe(
      true,
    );
    expect(isDuplicateRoomInBuilding(ROOMS, { building: "مبنى آخر", code: "A-101" })).toBe(false);
    expect(
      isDuplicateRoomInBuilding(ROOMS, { building: "المبنى الرئيسي", code: "A-101" }, "room-1"),
    ).toBe(false);
  });

  it("سجل تجهيزات: عناصر وحالتها ونقص وندرة", () => {
    expect(parseEquipment("جهاز عرض، سبورة ذكية؛ شبكة")).toEqual([
      "جهاز عرض",
      "سبورة ذكية",
      "شبكة",
    ]);
    const registry = buildEquipmentRegistry([
      ...ROOMS,
      {
        id: "room-9",
        department_id: "dept-it",
        code: "C-1",
        name: "قاعة بلا تجهيزات",
        status: "active",
        equipment: null,
      },
    ]);
    const projector = registry.items.find((i) => i.name === "جهاز عرض");
    expect(projector?.rooms.map((r) => r.code)).toContain("A-101");
    expect(registry.items.some((i) => i.scarce)).toBe(true);
    expect(registry.activeWithoutEquipment.map((r) => r.code)).toContain("C-1");
  });

  it("بدائل مشابهة نشطة بتجهيزات مشتركة", () => {
    const alternatives = similarRooms(ROOMS[0], [
      ...ROOMS,
      {
        id: "room-8",
        department_id: "dept-it",
        code: "A-102",
        name: "قاعة مشابهة",
        capacity: 130,
        room_type: "classroom",
        status: "active",
        building: "المبنى الرئيسي",
        equipment: "جهاز عرض",
      },
    ]);
    expect(alternatives[0]?.room.code).toBe("A-102");
    expect(alternatives[0]?.sharedEquipment).toContain("جهاز عرض");
    expect(alternatives.every((a) => (a.room.status ?? "active") === "active")).toBe(true);
  });

  it("نسبة وساعات إشغال ومحاضرات مستقبلية وأقرب محاضرة", () => {
    const lectures: ApiLecture[] = [
      {
        id: "lec-1",
        room_id: "room-1",
        starts_at: "2026-12-30T08:00:00.000Z",
        ends_at: "2026-12-30T10:00:00.000Z",
        status: "scheduled",
      },
      {
        id: "lec-2",
        room_id: "room-1",
        starts_at: "2027-01-05T08:00:00.000Z",
        ends_at: "2027-01-05T09:00:00.000Z",
        status: "scheduled",
      },
      {
        id: "lec-3",
        room_id: "room-1",
        starts_at: "2027-01-06T08:00:00.000Z",
        ends_at: null,
        status: "cancelled",
      },
    ];
    const [detail] = buildRoomOccupancyDetails([{ id: "room-1" }], lectures, NOW);
    expect(detail.weekHours).toBe(2);
    expect(detail.occupancyPercent).toBe(1.8);
    expect(detail.futureCount).toBe(2);
    expect(detail.nextLecture?.id).toBe("lec-1");
    const [unknown] = buildRoomOccupancyDetails([{ id: "room-1" }], null, NOW);
    expect(unknown.weekHours).toBeNull();
    expect(unknown.futureCount).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  buildRoomOccupancy,
  classifyRoomLoad,
  countRoomLectures,
  dayWeekWindow,
  filterRooms,
  isDuplicateRoomCode,
  joinRooms,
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
  },
  {
    id: "room-2",
    department_id: "dept-it",
    code: "LAB-2",
    name: "معمل الشبكات",
    capacity: 30,
    room_type: "computer_lab",
    status: "maintenance",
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

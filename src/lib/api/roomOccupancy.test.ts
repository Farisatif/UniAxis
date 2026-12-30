import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { scopeFromActor } from "./departmentIsolation";
import { createRoomOccupancyHandler } from "./roomOccupancy";
import type { ApiRoom } from "@/lib/rooms/roomView";

/**
 * اختبارات مسار إشغال القاعات — مهمة «القاعات والمعامل»:
 * صلاحية halls:view، عزل قسم القاعة (المحاضرات تُطلب لقاعات
 * مرئية حصرًا)، وتدهور صريح إلى «غير متاح» عند تعذر جلب
 * المحاضرات بدل أصفار مخترعة.
 */
const NOW = new Date("2026-12-30T07:00:00.000Z");
const ROOMS: ApiRoom[] = [
  { id: "room-it", department_id: "dept-it", code: "A-101", name: "قاعة", status: "active" },
  { id: "room-med", department_id: "dept-med", code: "B-9", name: "قاعة طب", status: "active" },
];
const req = () => new NextRequest("http://localhost/api/rooms/occupancy", { method: "GET" });
const ctx = { params: Promise.resolve({}) };

const supervisorIt = async () => scopeFromActor("user-1", ["supervisor"], ["dept-it"]);

describe("GET /api/rooms/occupancy", () => {
  it("يعدّ لقاعات قسم المنفّذ فقط ولا يطلب محاضرات قسم آخر", async () => {
    let requestedRoomIds: readonly string[] = [];
    const handler = createRoomOccupancyHandler({
      authorize: supervisorIt,
      hasHallsView: async () => true,
      listRooms: async () => ROOMS,
      listLectures: async (roomIds) => {
        requestedRoomIds = roomIds;
        return [
          { room_id: "room-it", starts_at: "2026-12-30T05:00:00.000Z", status: "scheduled" },
          { room_id: "room-it", starts_at: "2026-12-30T06:00:00.000Z", status: "cancelled" },
        ];
      },
      now: () => NOW,
    });
    const res = await handler(req(), ctx);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(requestedRoomIds).toEqual(["room-it"]);
    expect(body.data.occupancyAvailable).toBe(true);
    expect(body.data.rooms).toEqual([
      { room_id: "room-it", todayCount: 1, weekCount: 1, level: "light" },
    ]);
    // شبكة الأسبوع من المحاضرات نفسها: الأربعاء صباحًا محاضرة واحدة.
    expect(body.data.weeklyGrid.totalWeek).toBe(1);
    expect(body.data.weeklyGrid.days[3]).toMatchObject({
      label: "الأربعاء",
      periods: { morning: 1, noon: 0, evening: 0 },
      total: 1,
    });
  });

  it("بلا منحة halls:view يعيد 403 ولا يجلب شيئًا", async () => {
    let fetched = false;
    const handler = createRoomOccupancyHandler({
      authorize: supervisorIt,
      hasHallsView: async () => false,
      listRooms: async () => {
        fetched = true;
        return ROOMS;
      },
      now: () => NOW,
    });
    const res = await handler(req(), ctx);
    expect(res.status).toBe(403);
    expect(fetched).toBe(false);
  });

  it("تعذر التحقق من المنحة رفض مغلق 403", async () => {
    const handler = createRoomOccupancyHandler({
      authorize: supervisorIt,
      hasHallsView: async () => {
        throw new Error("db down");
      },
      listRooms: async () => ROOMS,
      now: () => NOW,
    });
    expect((await handler(req(), ctx)).status).toBe(403);
  });

  it("مدير النظام يرى كل الأقسام دون فحص منحة", async () => {
    const handler = createRoomOccupancyHandler({
      authorize: async () => scopeFromActor("admin-1", ["admin"], []),
      hasHallsView: async () => {
        throw new Error("لا يجب أن يُستدعى للمدير");
      },
      listRooms: async () => ROOMS,
      listLectures: async () => [],
      now: () => NOW,
    });
    const res = await handler(req(), ctx);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.rooms.map((r: { room_id: string }) => r.room_id)).toEqual([
      "room-it",
      "room-med",
    ]);
    expect(body.data.rooms[0]).toEqual({
      room_id: "room-it",
      todayCount: 0,
      weekCount: 0,
      level: "free",
    });
  });

  it("تعذر جلب المحاضرات: occupancyAvailable=false وعدّادات null", async () => {
    const handler = createRoomOccupancyHandler({
      authorize: supervisorIt,
      hasHallsView: async () => true,
      listRooms: async () => ROOMS,
      listLectures: async () => {
        throw new Error("lectures unavailable");
      },
      now: () => NOW,
    });
    const res = await handler(req(), ctx);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.occupancyAvailable).toBe(false);
    expect(body.data.rooms).toEqual([
      { room_id: "room-it", todayCount: null, weekCount: null, level: "unknown" },
    ]);
    expect(body.data.weeklyGrid).toBeNull();
  });

  it("بلا جلسة (المخوِّل الافتراضي) يعيد 401", async () => {
    const handler = createRoomOccupancyHandler({
      listRooms: async () => ROOMS,
      now: () => NOW,
    });
    const res = await handler(req(), ctx);
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("UNAUTHENTICATED");
  });
});

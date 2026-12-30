import { describe, expect, it } from "vitest";
import { createRoomService, type Room, type RoomRepository } from "./roomService";

function makeRepo() {
  const rooms: Room[] = [
    {
      id: "r1",
      code: "A101",
      name: "قاعة 101",
      capacity: 40,
      roomType: "classroom",
      building: "A",
      equipment: null,
      status: "active",
      departmentId: null,
    },
    {
      id: "r2",
      code: "A102",
      name: "معمل حاسوب",
      capacity: 25,
      roomType: "lab",
      building: "A",
      equipment: "أجهزة",
      status: "active",
      departmentId: null,
    },
    {
      id: "r3",
      code: "B101",
      name: "قاعة 101 ب",
      capacity: 60,
      roomType: "classroom",
      building: "B",
      equipment: null,
      status: "maintenance",
      departmentId: null,
    },
  ];
  const bookings = [
    {
      roomId: "r1",
      startsAt: "2026-12-30T08:00:00Z",
      endsAt: "2026-12-30T10:00:00Z",
      status: "confirmed",
    },
  ];
  const repo: RoomRepository = {
    async listRooms() {
      return rooms.map((r) => ({ ...r }));
    },
    async insertRoom(room) {
      rooms.push(room);
    },
    async updateRoom(id, patch) {
      const r = rooms.find((x) => x.id === id);
      if (r) Object.assign(r, patch);
    },
    async listBookings() {
      return bookings;
    },
  };
  return { repo, rooms };
}

describe("roomService", () => {
  it("adds a room and lists with building/type/status filters", async () => {
    const { repo } = makeRepo();
    const svc = createRoomService(repo);
    const added = await svc.addRoom({
      code: "A103",
      name: "قاعة جديدة",
      capacity: 30,
      roomType: "classroom",
      building: "A",
      equipment: "سبورة ذكية",
    });
    expect(added.status).toBe("active");
    expect((await svc.listRooms({ building: "A" })).length).toBe(3);
    expect((await svc.listRooms({ roomType: "lab" })).length).toBe(1);
    expect((await svc.listRooms({ status: "maintenance" })).length).toBe(1);
  });

  it("rejects a duplicate code in the same building, allows it in another", async () => {
    const { repo } = makeRepo();
    const svc = createRoomService(repo);
    await expect(
      svc.addRoom({
        code: "A101",
        name: "مكررة",
        capacity: 10,
        roomType: "classroom",
        building: "A",
      }),
    ).rejects.toThrow("مستخدم أصلًا");
    const ok = await svc.addRoom({
      code: "A101",
      name: "نفس الرمز مبنى آخر",
      capacity: 10,
      roomType: "classroom",
      building: "C",
    });
    expect(ok.building).toBe("C");
  });

  it("availability: booked room unavailable, free room available, stopped room excluded", async () => {
    const { repo } = makeRepo();
    const svc = createRoomService(repo);
    const start = "2026-12-30T09:00:00Z";
    const end = "2026-12-30T11:00:00Z";
    expect(await svc.isRoomAvailable("r1", start, end)).toBe(false);
    expect(await svc.isRoomAvailable("r2", start, end)).toBe(true);
    expect(await svc.isRoomAvailable("r3", start, end)).toBe(false);
    const available = await svc.findAvailableRooms({
      startsAt: start,
      endsAt: end,
      minCapacity: 20,
    });
    expect(available.map((r) => r.id)).toEqual(["r2"]);
    const labs = await svc.findAvailableRooms({ startsAt: start, endsAt: end, roomType: "lab" });
    expect(labs.length).toBe(1);
  });

  it("stopping a room excludes it from availability; reactivating restores it", async () => {
    const { repo } = makeRepo();
    const svc = createRoomService(repo);
    const start = "2026-12-31T09:00:00Z";
    const end = "2026-12-31T11:00:00Z";
    await svc.setRoomStatus("r2", "maintenance");
    expect(await svc.isRoomAvailable("r2", start, end)).toBe(false);
    await svc.setRoomStatus("r2", "active");
    expect(await svc.isRoomAvailable("r2", start, end)).toBe(true);
    const updated = await svc.updateRoom("r2", { capacity: 30, equipment: "أجهزة جديدة" });
    expect(updated.capacity).toBe(30);
  });
});

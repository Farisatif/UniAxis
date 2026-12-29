import { describe, expect, it } from "vitest";
import {
  createInMemoryRoomRepository,
  createRoomService,
  parseEquipment,
  roomStatusFromDb,
  roomStatusToDb,
  type Actor,
} from "./roomService";

const admin: Actor = { id: "admin-1", role: "admin" };
const doctor: Actor = { id: "doctor-1", role: "doctor" };
const base = {
  code: "H8",
  name: "قاعة 8",
  capacity: 60,
  roomType: "classroom" as const,
  building: "المبنى الرئيسي",
  floor: 2,
  equipment: "projector",
};

describe("roomService", () => {
  it("creates, updates and lists rooms with audit logs", async () => {
    const repo = createInMemoryRoomRepository();
    const service = createRoomService(repo);
    const room = await service.createRoom(admin, base);
    const updated = await service.updateRoom(admin, room.id, { capacity: 70 });
    expect(updated.capacity).toBe(70);
    expect(await service.listRooms()).toHaveLength(1);
    expect(repo.logs.map((l) => l.action)).toEqual(["room_created", "room_updated"]);
  });

  it("rejects duplicate codes and invalid capacity", async () => {
    const service = createRoomService(createInMemoryRoomRepository());
    await service.createRoom(admin, base);
    await expect(service.createRoom(admin, base)).rejects.toThrow(/مستخدم/);
    await expect(service.createRoom(admin, { ...base, code: "H9", capacity: 0 })).rejects.toThrow();
  });

  it("checks availability against unavailability and assignments", async () => {
    const repo = createInMemoryRoomRepository();
    const service = createRoomService(repo);
    const room = await service.createRoom(admin, base);
    await service.addUnavailability(admin, room.id, {
      startsAt: "2026-12-30T08:00:00Z",
      endsAt: "2026-12-30T10:00:00Z",
      reason: "صيانة",
    });
    expect(
      (await service.checkAvailability(room.id, "2026-12-30T09:00:00Z", "2026-12-30T11:00:00Z"))
        .available,
    ).toBe(false);
    expect(
      (await service.checkAvailability(room.id, "2026-12-30T10:00:00Z", "2026-12-30T12:00:00Z"))
        .available,
    ).toBe(true);
    await expect(
      service.assertAssignable(room.id, "2026-12-30T09:00:00Z", "2026-12-30T10:00:00Z"),
    ).rejects.toThrow(/غير متاحة/);
  });

  it("finds available rooms by capacity and type", async () => {
    const service = createRoomService(createInMemoryRoomRepository());
    await service.createRoom(admin, base);
    await service.createRoom(admin, {
      ...base,
      code: "LAB2",
      name: "معمل 2",
      capacity: 30,
      roomType: "lab",
    });
    const labs = await service.findAvailable({
      startsAt: "2026-12-30T08:00:00Z",
      endsAt: "2026-12-30T10:00:00Z",
      minCapacity: 25,
      roomType: "lab",
    });
    expect(labs.map((r) => r.code)).toEqual(["LAB2"]);
  });

  it("protects linked rooms from deletion and allows deleting free rooms", async () => {
    const repo = createInMemoryRoomRepository({
      linkedRoomIds: ["linked"],
      rooms: [
        {
          id: "linked",
          code: "H1",
          name: "قاعة 1",
          capacity: 40,
          roomType: "classroom",
          building: null,
          floor: null,
          equipment: null,
          status: "available",
        },
      ],
    });
    const service = createRoomService(repo);
    const free = await service.createRoom(admin, base);
    await expect(service.deleteRoom(admin, "linked")).rejects.toThrow();
    await service.deleteRoom(admin, free.id);
    expect((await service.listRooms()).map((r) => r.id)).toEqual(["linked"]);
  });

  it("availability respects bookings as well as the lecture schedule", async () => {
    const repo = createInMemoryRoomRepository({
      rooms: [
        {
          id: "r1",
          code: "B1",
          name: "قاعة حجز",
          capacity: 30,
          roomType: "classroom",
          building: "A",
          floor: 1,
          equipment: null,
          status: "available",
        },
      ],
      assignments: [
        {
          roomId: "r1",
          startsAt: "2026-12-30T08:00:00Z",
          endsAt: "2026-12-30T10:00:00Z",
          source: "booking",
        },
      ],
    });
    const service = createRoomService(repo);
    const busy = await service.checkAvailability(
      "r1",
      "2026-12-30T09:00:00Z",
      "2026-12-30T11:00:00Z",
    );
    expect(busy.available).toBe(false);
    const free = await service.checkAvailability(
      "r1",
      "2026-12-30T12:00:00Z",
      "2026-12-30T13:00:00Z",
    );
    expect(free.available).toBe(true);
  });

  it("rejects capacity reduction below an assigned section size", async () => {
    const repo = createInMemoryRoomRepository({
      maxAssignedSectionSize: 35,
      rooms: [
        {
          id: "r2",
          code: "B2",
          name: "قاعة سعة",
          capacity: 40,
          roomType: "classroom",
          building: "A",
          floor: 1,
          equipment: null,
          status: "available",
        },
      ],
    });
    const service = createRoomService(repo);
    await expect(service.updateRoom(admin, "r2", { capacity: 30 })).rejects.toThrow(/شعبة مسندة/);
    const ok = await service.updateRoom(admin, "r2", { capacity: 36 });
    expect(ok.capacity).toBe(36);
  });

  it("enforces manage permissions while allowing queries", async () => {
    const service = createRoomService(createInMemoryRoomRepository());
    await expect(service.createRoom(doctor, base)).rejects.toThrow(/مقصورة/);
    expect(await service.listRooms()).toEqual([]);
  });
});

describe("parseEquipment", () => {
  it("equipment is text, matching the live database column", () => {
    expect(parseEquipment("projector")).toEqual("projector");
    expect(parseEquipment(["projector", "board"])).toEqual("projector، board");
    expect(parseEquipment(null)).toEqual(null);
    expect(parseEquipment("")).toEqual(null);
  });

  it("maps room status to the live room_status enum", () => {
    expect(roomStatusToDb("available")).toBe("active");
    expect(roomStatusToDb("maintenance")).toBe("maintenance");
    expect(roomStatusFromDb("active")).toBe("available");
    expect(roomStatusFromDb("inactive")).toBe("inactive");
  });
});

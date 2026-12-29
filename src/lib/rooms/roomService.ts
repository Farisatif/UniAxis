/**
 * خدمات القاعات والمعامل — تسجيل بيانات كل قاعة ومعمل
 * (السعة، النوع، المبنى، التجهيزات) وإدارة توفرها:
 * إضافة وتعديل، إتاحة وإيقاف مؤقت للصيانة، منع تكرار
 * الرمز داخل المبنى نفسه، واستعلامات التوفر والقائمة
 * المصفاة حسب المبنى والنوع والحالة.
 */
import crypto from "crypto";
import { conflict, notFound, validationError, type ValidationDetail } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export type RoomStatus = "active" | "inactive" | "maintenance";

export interface Room {
  id: string;
  code: string;
  name: string;
  capacity: number;
  roomType: string;
  building: string | null;
  equipment: string | null;
  status: RoomStatus;
  departmentId: string | null;
}

export interface RoomBooking {
  roomId: string;
  startsAt: string;
  endsAt: string;
  status: string;
}

export interface RoomRepository {
  listRooms(): Promise<Room[]>;
  insertRoom(room: Room): Promise<void>;
  updateRoom(id: string, patch: Partial<Room>): Promise<void>;
  listBookings(): Promise<RoomBooking[]>;
}

function detail(field: string, message: string): ValidationDetail {
  return { field, code: "invalid", message };
}

export function createRoomService(repo: RoomRepository) {
  async function getRoom(id: string): Promise<Room> {
    const room = (await repo.listRooms()).find((r) => r.id === id);
    if (!room) throw notFound("القاعة غير موجودة");
    return room;
  }

  function validateInput(input: { code?: string; capacity?: number }): void {
    const details: ValidationDetail[] = [];
    if (input.code !== undefined && !input.code.trim()) {
      details.push(detail("code", "رمز القاعة مطلوب"));
    }
    if (
      input.capacity !== undefined &&
      (!Number.isInteger(input.capacity) || input.capacity <= 0)
    ) {
      details.push(detail("capacity", "سعة القاعة يجب أن تكون عددًا موجبًا"));
    }
    if (details.length) throw validationError(details, "بيانات القاعة غير صالحة");
  }

  function assertUniqueCode(rooms: Room[], candidate: Room): void {
    if (!candidate.building) return;
    const duplicate = rooms.find(
      (r) =>
        r.id !== candidate.id && r.building === candidate.building && r.code === candidate.code,
    );
    if (duplicate) {
      throw conflict(`رمز القاعة «${candidate.code}» مستخدم أصلًا في مبنى «${candidate.building}»`);
    }
  }

  async function addRoom(input: {
    code: string;
    name: string;
    capacity: number;
    roomType: string;
    building?: string | null;
    equipment?: string | null;
    departmentId?: string | null;
  }): Promise<Room> {
    validateInput(input);
    const room: Room = {
      id: crypto.randomUUID(),
      code: input.code,
      name: input.name,
      capacity: input.capacity,
      roomType: input.roomType,
      building: input.building ?? null,
      equipment: input.equipment ?? null,
      status: "active",
      departmentId: input.departmentId ?? null,
    };
    assertUniqueCode(await repo.listRooms(), room);
    await repo.insertRoom(room);
    return room;
  }

  async function updateRoom(id: string, patch: Partial<Omit<Room, "id">>): Promise<Room> {
    validateInput(patch);
    const existing = await getRoom(id);
    const merged: Room = { ...existing, ...patch, id };
    assertUniqueCode(await repo.listRooms(), merged);
    await repo.updateRoom(id, patch);
    return merged;
  }

  async function setRoomStatus(id: string, status: RoomStatus): Promise<Room> {
    const existing = await getRoom(id);
    await repo.updateRoom(id, { status });
    return { ...existing, status };
  }

  async function listRooms(
    filter: {
      building?: string;
      roomType?: string;
      status?: RoomStatus;
    } = {},
  ): Promise<Room[]> {
    return (await repo.listRooms())
      .filter((r) => !filter.building || r.building === filter.building)
      .filter((r) => !filter.roomType || r.roomType === filter.roomType)
      .filter((r) => !filter.status || r.status === filter.status)
      .sort((a, b) => a.code.localeCompare(b.code));
  }

  function isBookedAt(
    bookings: RoomBooking[],
    roomId: string,
    startsAt: string,
    endsAt: string,
  ): boolean {
    return bookings.some(
      (b) =>
        b.roomId === roomId &&
        (b.status === "confirmed" || b.status === "pending") &&
        b.startsAt < endsAt &&
        startsAt < b.endsAt,
    );
  }

  /** توفر قاعة بعينها في وقت محدد. */
  async function isRoomAvailable(
    roomId: string,
    startsAt: string,
    endsAt: string,
  ): Promise<boolean> {
    const room = await getRoom(roomId);
    if (room.status !== "active") return false;
    return !isBookedAt(await repo.listBookings(), roomId, startsAt, endsAt);
  }

  /** الأماكن المتاحة بسعة ونوع محددين في وقت محدد؛ الموقوفة مستبعدة. */
  async function findAvailableRooms(filter: {
    startsAt: string;
    endsAt: string;
    minCapacity?: number;
    roomType?: string;
    building?: string;
  }): Promise<Room[]> {
    const [rooms, bookings] = await Promise.all([repo.listRooms(), repo.listBookings()]);
    return rooms
      .filter((r) => r.status === "active")
      .filter((r) => !filter.minCapacity || r.capacity >= filter.minCapacity)
      .filter((r) => !filter.roomType || r.roomType === filter.roomType)
      .filter((r) => !filter.building || r.building === filter.building)
      .filter((r) => !isBookedAt(bookings, r.id, filter.startsAt, filter.endsAt))
      .sort((a, b) => a.capacity - b.capacity);
  }

  return { addRoom, updateRoom, setRoomStatus, listRooms, isRoomAvailable, findAvailableRooms };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function createSupabaseRoomRepository(): RoomRepository {
  const db = getAdminClient();
  if (!db) throw new Error("عميل قاعدة البيانات غير متاح");
  const toRow = (r: Partial<Room>): Row => {
    const row: Row = {};
    if (r.code !== undefined) row.code = r.code;
    if (r.name !== undefined) row.name = r.name;
    if (r.capacity !== undefined) row.capacity = r.capacity;
    if (r.roomType !== undefined) row.room_type = r.roomType;
    if (r.building !== undefined) row.building = r.building;
    if (r.equipment !== undefined) row.equipment = r.equipment;
    if (r.status !== undefined) row.status = r.status;
    if (r.departmentId !== undefined) row.department_id = r.departmentId;
    return row;
  };
  return {
    async listRooms() {
      const { data, error } = await db.from("rooms").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        code: String(r.code),
        name: String(r.name),
        capacity: Number(r.capacity),
        roomType: String(r.room_type),
        building: str(r.building),
        equipment: str(r.equipment),
        status: String(r.status ?? "active") as RoomStatus,
        departmentId: str(r.department_id),
      }));
    },
    async insertRoom(room) {
      const { error } = await db.from("rooms").insert({ id: room.id, ...toRow(room) });
      if (error) throw new Error(error.message);
    },
    async updateRoom(id, patch) {
      const { error } = await db.from("rooms").update(toRow(patch)).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async listBookings() {
      const { data, error } = await db.from("room_bookings").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        roomId: String(r.room_id),
        startsAt: String(r.starts_at),
        endsAt: String(r.ends_at),
        status: String(r.status),
      }));
    },
  };
}

export const roomService = () => createRoomService(createSupabaseRoomRepository());

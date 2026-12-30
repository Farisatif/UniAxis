import crypto from "crypto";
import { conflict, forbidden, notFound, validationError } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export type RoomType = "classroom" | "lab";
export type RoomStatus = "available" | "maintenance" | "inactive";
export type ActorRole = "admin" | "head" | "supervisor" | "doctor" | "student";

export interface Actor {
  id: string;
  role: ActorRole;
}

export interface Room {
  id: string;
  code: string;
  name: string;
  capacity: number;
  roomType: RoomType;
  building: string | null;
  floor: number | null;
  equipment: string | null;
  status: RoomStatus;
}

export interface RoomInput {
  code: string;
  name: string;
  capacity: number;
  roomType: RoomType;
  building?: string | null;
  floor?: number | null;
  equipment?: string | null;
  status?: RoomStatus;
}

export interface Unavailability {
  id: string;
  roomId: string;
  startsAt: string;
  endsAt: string;
  reason: string;
  createdBy: string | null;
}

export interface RoomAssignment {
  roomId: string;
  startsAt: string;
  endsAt: string;
  source: string;
}

export interface RoomRepository {
  listRooms(): Promise<Room[]>;
  insertRoom(room: Room): Promise<void>;
  updateRoom(id: string, patch: Partial<Room>): Promise<void>;
  deleteRoom(id: string): Promise<void>;
  listUnavailability(roomId?: string): Promise<Unavailability[]>;
  insertUnavailability(item: Unavailability): Promise<void>;
  listAssignments(roomId?: string): Promise<RoomAssignment[]>;
  hasLinkedRecords(roomId: string): Promise<boolean>;
  /** أكبر عدد مسجلين في شعبة مسندة إلى القاعة، لفحص أثر خفض السعة. */
  maxAssignedSectionSize(roomId: string): Promise<number>;
  logChange(entry: {
    actorId: string;
    action: string;
    roomId: string;
    detail: string;
  }): Promise<void>;
}

const MANAGE_ROLES: ActorRole[] = ["admin", "head", "supervisor"];
const overlaps = (aStart: string, aEnd: string, bStart: string, bEnd: string) =>
  new Date(aStart).getTime() < new Date(bEnd).getTime() &&
  new Date(bStart).getTime() < new Date(aEnd).getTime();

function requireManage(actor: Actor) {
  if (!MANAGE_ROLES.includes(actor.role)) {
    throw forbidden("إدارة القاعات والمعامل مقصورة على الإدارة ورئيس القسم والمشرف.");
  }
}

function validateRoom(input: RoomInput) {
  const details = [];
  if (!input.code?.trim())
    details.push({ field: "code", code: "REQUIRED", message: "رمز القاعة مطلوب." });
  if (!input.name?.trim())
    details.push({ field: "name", code: "REQUIRED", message: "اسم القاعة مطلوب." });
  if (!Number.isInteger(input.capacity) || input.capacity <= 0)
    details.push({ field: "capacity", code: "INVALID", message: "السعة يجب أن تكون عددًا موجبًا." });
  if (input.roomType !== "classroom" && input.roomType !== "lab")
    details.push({ field: "roomType", code: "INVALID", message: "النوع قاعة أو معمل فقط." });
  if (details.length) throw validationError(details);
}

function validateRange(startsAt: string, endsAt: string) {
  const start = new Date(startsAt).getTime();
  const end = new Date(endsAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    throw validationError([
      { field: "endsAt", code: "INVALID_RANGE", message: "نهاية الفترة يجب أن تكون بعد بدايتها." },
    ]);
  }
}

export function createRoomService(repo: RoomRepository) {
  async function getRoom(id: string): Promise<Room> {
    const room = (await repo.listRooms()).find((r) => r.id === id);
    if (!room) throw notFound("القاعة غير موجودة.");
    return room;
  }

  async function availability(roomId: string, startsAt: string, endsAt: string) {
    validateRange(startsAt, endsAt);
    const room = await getRoom(roomId);
    if (room.status !== "available") {
      return { room, available: false, reason: `حالة القاعة: ${room.status}` };
    }
    const blocked = (await repo.listUnavailability(roomId)).find((u) =>
      overlaps(startsAt, endsAt, u.startsAt, u.endsAt),
    );
    if (blocked) return { room, available: false, reason: blocked.reason };
    const busy = (await repo.listAssignments(roomId)).find((a) =>
      overlaps(startsAt, endsAt, a.startsAt, a.endsAt),
    );
    if (busy) return { room, available: false, reason: `مشغولة (${busy.source})` };
    return { room, available: true, reason: null as string | null };
  }

  return {
    async createRoom(actor: Actor, input: RoomInput): Promise<Room> {
      requireManage(actor);
      validateRoom(input);
      const code = input.code.trim();
      if ((await repo.listRooms()).some((r) => r.code === code)) {
        throw conflict(`رمز القاعة ${code} مستخدم من قبل.`);
      }
      const room: Room = {
        id: crypto.randomUUID(),
        code,
        name: input.name.trim(),
        capacity: input.capacity,
        roomType: input.roomType,
        building: input.building ?? null,
        floor: input.floor ?? null,
        equipment: input.equipment ?? null,
        status: input.status ?? "available",
      };
      await repo.insertRoom(room);
      await repo.logChange({
        actorId: actor.id,
        action: "room_created",
        roomId: room.id,
        detail: code,
      });
      return room;
    },

    async updateRoom(actor: Actor, id: string, patch: Partial<RoomInput>): Promise<Room> {
      requireManage(actor);
      const current = await getRoom(id);
      const next: Room = { ...current, ...patch, code: patch.code?.trim() ?? current.code };
      validateRoom(next);
      if ((await repo.listRooms()).some((r) => r.id !== id && r.code === next.code)) {
        throw conflict(`رمز القاعة ${next.code} مستخدم من قبل.`);
      }
      if (next.capacity < current.capacity) {
        const assigned = await repo.maxAssignedSectionSize(id);
        if (next.capacity < assigned) {
          throw conflict(
            `لا تُخفَّض سعة القاعة إلى ${next.capacity} وفيها شعبة مسندة بعدد ${assigned} طالبًا.`,
          );
        }
      }
      await repo.updateRoom(id, next);
      await repo.logChange({
        actorId: actor.id,
        action: "room_updated",
        roomId: id,
        detail: Object.keys(patch).join(","),
      });
      return next;
    },

    async deleteRoom(actor: Actor, id: string): Promise<void> {
      requireManage(actor);
      await getRoom(id);
      if (await repo.hasLinkedRecords(id)) {
        throw conflict("لا تُحذف قاعة مرتبطة بجداول أو حجوزات أو محاضرات قائمة.");
      }
      await repo.deleteRoom(id);
      await repo.logChange({ actorId: actor.id, action: "room_deleted", roomId: id, detail: id });
    },

    getRoom,
    listRooms: () => repo.listRooms(),

    async addUnavailability(
      actor: Actor,
      roomId: string,
      input: { startsAt: string; endsAt: string; reason: string },
    ): Promise<Unavailability> {
      requireManage(actor);
      await getRoom(roomId);
      validateRange(input.startsAt, input.endsAt);
      if (!input.reason?.trim()) {
        throw validationError([
          { field: "reason", code: "REQUIRED", message: "سبب عدم التوفر مطلوب." },
        ]);
      }
      const item: Unavailability = {
        id: crypto.randomUUID(),
        roomId,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        reason: input.reason.trim(),
        createdBy: actor.id,
      };
      await repo.insertUnavailability(item);
      await repo.logChange({
        actorId: actor.id,
        action: "room_unavailability_added",
        roomId,
        detail: item.reason,
      });
      return item;
    },

    checkAvailability: availability,

    async findAvailable(input: {
      startsAt: string;
      endsAt: string;
      minCapacity?: number;
      roomType?: RoomType;
    }): Promise<Room[]> {
      validateRange(input.startsAt, input.endsAt);
      const rooms = (await repo.listRooms()).filter(
        (r) =>
          r.status === "available" &&
          (input.minCapacity === undefined || r.capacity >= input.minCapacity) &&
          (input.roomType === undefined || r.roomType === input.roomType),
      );
      const result: Room[] = [];
      for (const room of rooms) {
        if ((await availability(room.id, input.startsAt, input.endsAt)).available)
          result.push(room);
      }
      return result.sort((a, b) => a.capacity - b.capacity);
    },

    async assertAssignable(roomId: string, startsAt: string, endsAt: string): Promise<Room> {
      const result = await availability(roomId, startsAt, endsAt);
      if (!result.available) {
        throw conflict(`القاعة ${result.room.code} غير متاحة في هذا الوقت: ${result.reason}`);
      }
      return result.room;
    },
  };
}

export function createInMemoryRoomRepository(
  seed: Partial<{
    rooms: Room[];
    unavailability: Unavailability[];
    assignments: RoomAssignment[];
    linkedRoomIds: string[];
    maxAssignedSectionSize: number;
  }> = {},
): RoomRepository & { logs: Array<{ action: string; roomId: string }> } {
  const rooms = [...(seed.rooms ?? [])];
  const unavailability = [...(seed.unavailability ?? [])];
  const assignments = [...(seed.assignments ?? [])];
  const logs: Array<{ action: string; roomId: string }> = [];
  return {
    logs,
    async listRooms() {
      return [...rooms];
    },
    async insertRoom(room) {
      rooms.push(room);
    },
    async updateRoom(id, patch) {
      const i = rooms.findIndex((r) => r.id === id);
      if (i >= 0) rooms[i] = { ...rooms[i], ...patch };
    },
    async deleteRoom(id) {
      const i = rooms.findIndex((r) => r.id === id);
      if (i >= 0) rooms.splice(i, 1);
    },
    async listUnavailability(roomId) {
      return unavailability.filter((u) => !roomId || u.roomId === roomId);
    },
    async insertUnavailability(item) {
      unavailability.push(item);
    },
    async listAssignments(roomId) {
      return assignments.filter((a) => !roomId || a.roomId === roomId);
    },
    async hasLinkedRecords(roomId) {
      return (
        (seed.linkedRoomIds ?? []).includes(roomId) || assignments.some((a) => a.roomId === roomId)
      );
    },
    async maxAssignedSectionSize() {
      return seed.maxAssignedSectionSize ?? 0;
    },
    async logChange(entry) {
      logs.push({ action: entry.action, roomId: entry.roomId });
    },
  };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

/**
 * مفردات الحالة في القاعدة الحية room_status هي
 * active/inactive/maintenance، بينما واجهة الخدمة تستخدم
 * available/inactive/maintenance؛ التحويل هنا فقط.
 */
export function roomStatusFromDb(value: unknown): RoomStatus {
  if (value === "maintenance" || value === "inactive") return value;
  return "available";
}

export function roomStatusToDb(status: RoomStatus): string {
  return status === "available" ? "active" : status;
}

/**
 * equipment عمود text في القاعدة الحية، والخدمة ترسله
 * نصًا كما هو؛ توحيد النوع بين الكود والترحيل والقاعدة.
 */
export function parseEquipment(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.map(String).join("، ");
  const text = String(value).trim();
  return text ? text : null;
}

export function createSupabaseRoomRepository(): RoomRepository {
  const db = getAdminClient();
  if (!db) throw new Error("عميل قاعدة البيانات غير متاح");
  const roomFromRow = (r: Row): Room => ({
    id: String(r.id),
    code: str(r.code) ?? String(r.id),
    name: str(r.name) ?? str(r.code) ?? "",
    capacity: Number(r.capacity ?? 0),
    roomType: r.room_type === "lab" ? "lab" : "classroom",
    building: str(r.building),
    floor: r.floor === null || r.floor === undefined ? null : Number(r.floor),
    equipment: parseEquipment(r.equipment),
    status: roomStatusFromDb(r.status),
  });
  const roomToRow = (room: Room): Row => ({
    id: room.id,
    code: room.code,
    name: room.name,
    capacity: room.capacity,
    room_type: room.roomType,
    building: room.building,
    floor: room.floor,
    equipment: room.equipment,
    status: roomStatusToDb(room.status),
  });
  return {
    async listRooms() {
      const { data, error } = await db.from("rooms").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map(roomFromRow);
    },
    async insertRoom(room) {
      const { error } = await db.from("rooms").insert(roomToRow(room));
      if (error) throw new Error(error.message);
    },
    async updateRoom(id, patch) {
      const current = (await this.listRooms()).find((r) => r.id === id);
      if (!current) throw notFound("القاعة غير موجودة.");
      const { error } = await db
        .from("rooms")
        .update(roomToRow({ ...current, ...patch }))
        .eq("id", id);
      if (error) throw new Error(error.message);
    },
    async deleteRoom(id) {
      const { error } = await db.from("rooms").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
    async listUnavailability(roomId) {
      let query = db.from("room_unavailability").select("*");
      if (roomId) query = query.eq("room_id", roomId);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        roomId: String(r.room_id),
        startsAt: String(r.starts_at),
        endsAt: String(r.ends_at),
        reason: String(r.reason),
        createdBy: str(r.created_by),
      }));
    },
    async insertUnavailability(item) {
      const { error } = await db.from("room_unavailability").insert({
        id: item.id,
        room_id: item.roomId,
        starts_at: item.startsAt,
        ends_at: item.endsAt,
        reason: item.reason,
        created_by: item.createdBy,
      });
      if (error) throw new Error(error.message);
    },
    async listAssignments(roomId) {
      // التوفر يراعي الجدول والحجوزات معًا: محاضرات الجدول
      // وحجوزات room_bookings المؤكدة أو المعلقة.
      let lectureQuery = db.from("lectures").select("room_id,starts_at,ends_at,status");
      if (roomId) lectureQuery = lectureQuery.eq("room_id", roomId);
      let bookingQuery = db.from("room_bookings").select("room_id,starts_at,ends_at,status");
      if (roomId) bookingQuery = bookingQuery.eq("room_id", roomId);
      const [lectures, bookings] = await Promise.all([lectureQuery, bookingQuery]);
      if (lectures.error) throw new Error(lectures.error.message);
      if (bookings.error) throw new Error(bookings.error.message);
      const fromLectures = ((lectures.data as Row[]) ?? [])
        .filter((r) => r.room_id && r.status !== "cancelled")
        .map((r) => ({
          roomId: String(r.room_id),
          startsAt: String(r.starts_at),
          endsAt: String(r.ends_at),
          source: "lecture",
        }));
      const fromBookings = ((bookings.data as Row[]) ?? [])
        .filter((r) => r.room_id && ["confirmed", "pending"].includes(String(r.status)))
        .map((r) => ({
          roomId: String(r.room_id),
          startsAt: String(r.starts_at),
          endsAt: String(r.ends_at),
          source: "booking",
        }));
      return [...fromLectures, ...fromBookings];
    },
    async hasLinkedRecords(roomId) {
      const [lectures, sections, bookings] = await Promise.all([
        db.from("lectures").select("id", { count: "exact", head: true }).eq("room_id", roomId),
        db
          .from("course_sections")
          .select("id", { count: "exact", head: true })
          .eq("room_id", roomId),
        db.from("room_bookings").select("id", { count: "exact", head: true }).eq("room_id", roomId),
      ]);
      if (lectures.error) throw new Error(lectures.error.message);
      if (sections.error) throw new Error(sections.error.message);
      if (bookings.error) throw new Error(bookings.error.message);
      return (lectures.count ?? 0) > 0 || (sections.count ?? 0) > 0 || (bookings.count ?? 0) > 0;
    },
    async maxAssignedSectionSize(roomId) {
      const { data: sections, error } = await db
        .from("course_sections")
        .select("id")
        .eq("room_id", roomId);
      if (error) throw new Error(error.message);
      let max = 0;
      for (const section of (sections as Row[]) ?? []) {
        const { count, error: countError } = await db
          .from("student_enrollments")
          .select("id", { count: "exact", head: true })
          .eq("section_id", String(section.id))
          .eq("status", "enrolled");
        if (countError) throw new Error(countError.message);
        max = Math.max(max, count ?? 0);
      }
      return max;
    },
    async logChange(entry) {
      const { error } = await db.from("audit_logs").insert({
        id: crypto.randomUUID(),
        action: entry.action,
        entity_type: "room",
        entity_id: entry.roomId,
        actor_id: entry.actorId,
        result: "success",
      });
      if (error) throw new Error(error.message);
    },
  };
}

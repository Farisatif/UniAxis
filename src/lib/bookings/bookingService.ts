/**
 * خدمات الحجوزات — حجز قاعات ومعامل لأنشطة خارج الجدول
 * الدراسي، مع فحص تعارض ثلاثي (جدول، حجوزات، حالة
 * قاعة)، وإلغاء يحرر القاعة فورًا، واستعلامات قاعة وجهة.
 */
import crypto from "crypto";
import { conflict, forbidden, notFound, validationError } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export type BookingStatus = "pending" | "confirmed" | "cancelled" | "completed";

export interface Booking {
  id: string;
  roomId: string;
  startsAt: string;
  endsAt: string;
  purpose: string;
  requestingParty: string;
  contactPerson: string;
  status: BookingStatus;
  createdBy: string;
  cancelReason: string | null;
  cancelledBy: string | null;
}

export interface BookingRepository {
  listBookings(): Promise<Booking[]>;
  insertBooking(booking: Booking): Promise<void>;
  updateBooking(id: string, patch: Partial<Booking>): Promise<void>;
  listLectures(roomId: string): Promise<Array<{ startsAt: string; endsAt: string; label: string }>>;
  getRoomStatus(roomId: string): Promise<string | null>;
  listUnavailability(
    roomId: string,
  ): Promise<Array<{ startsAt: string; endsAt: string; reason: string }>>;
  getCurrentTermRange(): Promise<{ startsAt: string; endsAt: string } | null>;
  logChange(entry: {
    action: string;
    bookingId: string;
    actorId: string;
    detail: string;
  }): Promise<void>;
}

const overlaps = (aS: string, aE: string, bS: string, bE: string) =>
  new Date(aS).getTime() < new Date(bE).getTime() &&
  new Date(bS).getTime() < new Date(aE).getTime();

export function createBookingService(repo: BookingRepository, now = () => new Date()) {
  async function assertNoConflict(candidate: Booking, excludeId?: string) {
    const lecture = (await repo.listLectures(candidate.roomId)).find((l) =>
      overlaps(candidate.startsAt, candidate.endsAt, l.startsAt, l.endsAt),
    );
    if (lecture) {
      throw conflict(`تعارض مع لقاء مقرر في الجدول الدراسي: ${lecture.label}`);
    }
    const other = (await repo.listBookings()).find(
      (b) =>
        b.id !== excludeId &&
        b.roomId === candidate.roomId &&
        b.status === "confirmed" &&
        overlaps(candidate.startsAt, candidate.endsAt, b.startsAt, b.endsAt),
    );
    if (other) {
      throw conflict(`تعارض مع حجز آخر مؤكد: ${other.purpose} (${other.requestingParty})`);
    }
    const roomStatus = await repo.getRoomStatus(candidate.roomId);
    if (roomStatus === "maintenance" || roomStatus === "inactive") {
      throw conflict(`القاعة في حالة ${roomStatus === "maintenance" ? "صيانة" : "خارج الخدمة"}`);
    }
    const blocked = (await repo.listUnavailability(candidate.roomId)).find((u) =>
      overlaps(candidate.startsAt, candidate.endsAt, u.startsAt, u.endsAt),
    );
    if (blocked) {
      throw conflict(`تعارض مع فترة صيانة/عدم توفر: ${blocked.reason}`);
    }
  }

  async function createBooking(input: {
    roomId: string;
    startsAt: string;
    endsAt: string;
    purpose: string;
    requestingParty: string;
    contactPerson: string;
    actorId: string;
    approvedOutsideTerm?: boolean;
  }): Promise<Booking> {
    if (!input.purpose?.trim() || !input.requestingParty?.trim() || !input.contactPerson?.trim()) {
      throw validationError(
        [{ field: "purpose", code: "required", message: "الغرض وجهة الحجز ومسؤول التواصل مطلوبة" }],
        "بيانات الحجز ناقصة",
      );
    }
    if (new Date(input.endsAt) <= new Date(input.startsAt)) {
      throw validationError(
        [{ field: "endsAt", code: "invalid", message: "وقت الانتهاء بعد البدء" }],
        "أوقات حجز غير منطقية",
      );
    }
    if (new Date(input.startsAt) < now()) {
      throw conflict("لا يُحجز في الماضي");
    }
    const term = await repo.getCurrentTermRange();
    if (
      term &&
      !input.approvedOutsideTerm &&
      (input.startsAt < term.startsAt || input.endsAt > term.endsAt)
    ) {
      throw conflict("الحجز خارج تواريخ الفصل ويحتاج اعتمادًا خاصًا");
    }
    const booking: Booking = {
      id: crypto.randomUUID(),
      roomId: input.roomId,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      purpose: input.purpose.trim(),
      requestingParty: input.requestingParty.trim(),
      contactPerson: input.contactPerson.trim(),
      status: "confirmed",
      createdBy: input.actorId,
      cancelReason: null,
      cancelledBy: null,
    };
    await assertNoConflict(booking);
    await repo.insertBooking(booking);
    await repo.logChange({
      action: "booking_created",
      bookingId: booking.id,
      actorId: input.actorId,
      detail: `حجز قاعة: ${booking.purpose} (${booking.requestingParty})`,
    });
    return booking;
  }

  async function cancelBooking(
    id: string,
    actorId: string,
    reason: string,
    approvedChange = false,
  ): Promise<Booking> {
    if (!reason?.trim()) {
      throw validationError(
        [{ field: "reason", code: "required", message: "سبب الإلغاء مطلوب" }],
        "سبب الإلغاء مطلوب",
      );
    }
    const booking = (await repo.listBookings()).find((b) => b.id === id);
    if (!booking) throw notFound("الحجز غير موجود");
    if (booking.status === "cancelled") throw conflict("الحجز ملغي أصلًا");
    if (
      (booking.status === "completed" || new Date(booking.startsAt) <= now()) &&
      !approvedChange
    ) {
      throw forbidden("لا يُلغى حجز منتهٍ أو بدأ وقته إلا باعتماد موثق");
    }
    await repo.updateBooking(id, {
      status: "cancelled",
      cancelReason: reason.trim(),
      cancelledBy: actorId,
    });
    await repo.logChange({
      action: "booking_cancelled",
      bookingId: id,
      actorId,
      detail: `إلغاء حجز: ${reason.trim()}`,
    });
    return { ...booking, status: "cancelled", cancelReason: reason.trim(), cancelledBy: actorId };
  }

  async function listRoomBookings(roomId: string, from: string, to: string): Promise<Booking[]> {
    return (await repo.listBookings())
      .filter((b) => b.roomId === roomId && b.status !== "cancelled")
      .filter((b) => overlaps(b.startsAt, b.endsAt, from, to))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  async function listPartyBookings(requestingParty: string): Promise<Booking[]> {
    return (await repo.listBookings())
      .filter((b) => b.requestingParty === requestingParty)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  return { createBooking, cancelBooking, listRoomBookings, listPartyBookings };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function createSupabaseBookingRepository(): BookingRepository {
  const db = getAdminClient();
  if (!db) throw new Error("عميل قاعدة البيانات غير متاح");
  return {
    async listBookings() {
      const { data, error } = await db.from("room_bookings").select("*");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        id: String(r.id),
        roomId: String(r.room_id),
        startsAt: String(r.starts_at),
        endsAt: String(r.ends_at),
        purpose: String(r.purpose ?? ""),
        requestingParty: String(r.requesting_party ?? ""),
        contactPerson: String(r.contact_person ?? ""),
        status: (str(r.status) ?? "pending") as BookingStatus,
        createdBy: String(r.created_by ?? ""),
        cancelReason: str(r.cancel_reason),
        cancelledBy: str(r.cancelled_by),
      }));
    },
    async insertBooking(booking) {
      const { error } = await db.from("room_bookings").insert({
        id: booking.id,
        room_id: booking.roomId,
        starts_at: booking.startsAt,
        ends_at: booking.endsAt,
        purpose: booking.purpose,
        requesting_party: booking.requestingParty,
        contact_person: booking.contactPerson,
        status: booking.status,
        created_by: booking.createdBy,
      });
      if (error) throw new Error(error.message);
    },
    async updateBooking(id, patch) {
      const row: Row = {};
      if (patch.status !== undefined) row.status = patch.status;
      if (patch.cancelReason !== undefined) row.cancel_reason = patch.cancelReason;
      if (patch.cancelledBy !== undefined) row.cancelled_by = patch.cancelledBy;
      const { error } = await db.from("room_bookings").update(row).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async listLectures(roomId) {
      const { data, error } = await db
        .from("lectures")
        .select("starts_at,ends_at,status,section_id")
        .eq("room_id", roomId);
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? [])
        .filter((r) => r.status !== "cancelled")
        .map((r) => ({
          startsAt: String(r.starts_at),
          endsAt: String(r.ends_at),
          label: `لقاء شعبة ${String(r.section_id)}`,
        }));
    },
    async getRoomStatus(roomId) {
      const { data, error } = await db
        .from("rooms")
        .select("status")
        .eq("id", roomId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return str((data as Row | null)?.status);
    },
    async listUnavailability(roomId) {
      const { data, error } = await db
        .from("room_unavailability")
        .select("*")
        .eq("room_id", roomId);
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        startsAt: String(r.starts_at),
        endsAt: String(r.ends_at),
        reason: String(r.reason ?? "عدم توفر"),
      }));
    },
    async getCurrentTermRange() {
      const { data, error } = await db
        .from("academic_terms")
        .select("start_date,end_date,status")
        .eq("status", "active")
        .maybeSingle();
      if (error) throw new Error(error.message);
      const row = data as Row | null;
      if (!row?.start_date || !row?.end_date) return null;
      return {
        startsAt: new Date(String(row.start_date)).toISOString(),
        endsAt: new Date(String(row.end_date)).toISOString(),
      };
    },
    async logChange(entry) {
      const auditId = crypto.randomUUID();
      const { error } = await db.from("audit_logs").insert({
        id: auditId,
        action: entry.action,
        entity_type: "room_booking",
        entity_id: entry.bookingId,
        actor_id: entry.actorId,
        result: "success",
      });
      if (error) throw new Error(error.message);
      const { error: changeError } = await db.from("audit_changes").insert({
        id: crypto.randomUUID(),
        audit_log_id: auditId,
        field_name: "booking",
        old_value: null,
        new_value: entry.detail,
      });
      if (changeError) throw new Error(changeError.message);
    },
  };
}

export const bookingService = () => createBookingService(createSupabaseBookingRepository());

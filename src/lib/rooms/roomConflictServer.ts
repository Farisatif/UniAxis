/**
 * فحص تعارض القاعة حيًا قبل الكتابة: يقرأ exams و
 * exam_room_allocations وroom_bookings للقاعة والوقت المقترحين
 * ويرفض برسالة عربية عند التداخل. غياب جدول التوزيع (قبل
 * ترحيل 23) يتراجع بأفضل جهد ولا يعطّل الفحص الأساسي.
 */
import { getAdminClient } from "@/lib/supabase/admin";
import { findRoomConflicts, roomConflictMessage, type RoomUseRow } from "./roomConflict";

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

export async function checkRoomConflict(candidate: {
  roomId: string;
  startsAt: string;
  endsAt: string;
  excludeExamId?: string;
  excludeBookingId?: string;
}): Promise<string | null> {
  const client = getAdminClient();
  const [examsRes, bookingsRes, allocRes] = await Promise.all([
    client
      .from("exams")
      .select("id,room_id,title,starts_at,ends_at,status")
      .lt("starts_at", candidate.endsAt)
      .gt("ends_at", candidate.startsAt),
    client
      .from("room_bookings")
      .select("id,room_id,starts_at,ends_at,status")
      .eq("room_id", candidate.roomId)
      .lt("starts_at", candidate.endsAt)
      .gt("ends_at", candidate.startsAt),
    client.from("exam_room_allocations").select("exam_id,room_id").eq("room_id", candidate.roomId),
  ]);
  if (examsRes.error) throw examsRes.error;
  if (bookingsRes.error) throw bookingsRes.error;
  const allocations = allocRes.error ? [] : ((allocRes.data ?? []) as Row[]);
  return roomConflictMessage(
    findRoomConflicts(candidate, {
      exams: (examsRes.data ?? []) as RoomUseRow[],
      allocations: allocations.map((a) => ({
        exam_id: String(a.exam_id),
        room_id: str(a.room_id),
      })),
      bookings: (bookingsRes.data ?? []) as RoomUseRow[],
    }),
  );
}

/** خطاف beforeWrite للاختبارات: القاعة من الجسم أو السجل القائم. */
export async function examRoomConflictGuard(event: {
  values: Record<string, unknown>;
  existing: Record<string, unknown> | null;
}): Promise<string | null> {
  const merged = { ...(event.existing ?? {}), ...event.values };
  const roomId = str(merged.room_id);
  const startsAt = str(merged.starts_at);
  const endsAt = str(merged.ends_at);
  if (!roomId || !startsAt || !endsAt || merged.status === "cancelled") return null;
  return checkRoomConflict({
    roomId,
    startsAt,
    endsAt,
    excludeExamId: str(event.existing?.id) ?? undefined,
  });
}

/** خطاف beforeWrite لحجز القاعة اليدوي من صفحة القاعات. */
export async function bookingRoomConflictGuard(event: {
  values: Record<string, unknown>;
  existing: Record<string, unknown> | null;
}): Promise<string | null> {
  const merged = { ...(event.existing ?? {}), ...event.values };
  const roomId = str(merged.room_id);
  const startsAt = str(merged.starts_at);
  const endsAt = str(merged.ends_at);
  if (!roomId || !startsAt || !endsAt || merged.status === "rejected") return null;
  return checkRoomConflict({
    roomId,
    startsAt,
    endsAt,
    excludeBookingId: str(event.existing?.id) ?? undefined,
  });
}

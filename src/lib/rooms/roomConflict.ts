/**
 * حارس تعارض القاعة — إصلاح إرجاع «الاختبارات» الثاني.
 * بنية room_bookings من ملفات supabase بالمستودع
 * (01_test_data_insert.sql و01_foreign_keys.sql):
 * id, room_id, lecture_id, starts_at, ends_at,
 * status (room_booking_status: pending/confirmed/rejected), created_by.
 * الحجز اليدوي من صفحة القاعات وإنشاء/تعديل الاختبار كلاهما
 * يفحصان التداخل الزمني الصارم (التجاور ليس تعارضًا) ضد:
 * اختبارات exams.room_id، توزيعات exam_room_allocations،
 * وحجوزات room_bookings — والملغي/المرفوض لا يُحدث تعارضًا.
 */
export interface RoomUseRow {
  id: string;
  room_id?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  status?: string | null;
  title?: string | null;
}
export interface AllocationRow {
  exam_id: string;
  room_id?: string | null;
}
export interface RoomConflict {
  kind: "exam" | "booking";
  id: string;
  startsAt: string;
  endsAt: string;
  label: string;
}
const INACTIVE = new Set(["cancelled", "rejected"]);
export const overlaps = (aS: string, aE: string, bS: string, bE: string) =>
  Date.parse(aS) < Date.parse(bE) && Date.parse(bS) < Date.parse(aE);

export function findRoomConflicts(
  candidate: {
    roomId: string;
    startsAt: string;
    endsAt: string;
    excludeExamId?: string;
    excludeBookingId?: string;
  },
  data: {
    exams: readonly RoomUseRow[];
    allocations: readonly AllocationRow[];
    bookings: readonly RoomUseRow[];
  },
): RoomConflict[] {
  const allocatedExamIds = new Set(
    data.allocations.filter((a) => a.room_id === candidate.roomId).map((a) => a.exam_id),
  );
  const conflicts: RoomConflict[] = [];
  for (const exam of data.exams) {
    if (exam.id === candidate.excludeExamId) continue;
    if (exam.room_id !== candidate.roomId && !allocatedExamIds.has(exam.id)) continue;
    if (!exam.starts_at || !exam.ends_at || INACTIVE.has(exam.status ?? "")) continue;
    if (overlaps(candidate.startsAt, candidate.endsAt, exam.starts_at, exam.ends_at)) {
      conflicts.push({
        kind: "exam",
        id: exam.id,
        startsAt: exam.starts_at,
        endsAt: exam.ends_at,
        label: exam.title ?? "اختبار",
      });
    }
  }
  for (const booking of data.bookings) {
    if (booking.id === candidate.excludeBookingId) continue;
    if (booking.room_id !== candidate.roomId) continue;
    if (!booking.starts_at || !booking.ends_at || INACTIVE.has(booking.status ?? "")) continue;
    if (overlaps(candidate.startsAt, candidate.endsAt, booking.starts_at, booking.ends_at)) {
      conflicts.push({
        kind: "booking",
        id: booking.id,
        startsAt: booking.starts_at,
        endsAt: booking.ends_at,
        label: "حجز قاعة",
      });
    }
  }
  return conflicts;
}

/** رسالة رفض عربية واضحة تحدد الطرف المتعارض ووقته. */
export function roomConflictMessage(conflicts: readonly RoomConflict[]): string | null {
  if (!conflicts.length) return null;
  const c = conflicts[0];
  const what = c.kind === "exam" ? `اختبار «${c.label}»` : "حجز قائم للقاعة";
  return `تعارض قاعة: القاعة مشغولة بـ${what} من ${c.startsAt} إلى ${c.endsAt}، فلا يمكن الحجز أو الجدولة في الوقت نفسه. اختر قاعة أخرى أو وقتًا آخر.`;
}

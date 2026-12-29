import { describe, expect, it } from "vitest";
import { findRoomConflicts, roomConflictMessage } from "./roomConflict";

const exam = {
  id: "e1",
  room_id: "r1",
  title: "اختبار نهائي — رياضيات",
  starts_at: "2027-06-20T09:00:00+03:00",
  ends_at: "2027-06-20T10:00:00+03:00",
  status: "scheduled",
};
const booking = {
  id: "b1",
  room_id: "r1",
  starts_at: "2027-06-20T09:30:00+03:00",
  ends_at: "2027-06-20T10:30:00+03:00",
  status: "confirmed",
};
const candidate = {
  roomId: "r1",
  startsAt: "2027-06-20T09:45:00+03:00",
  endsAt: "2027-06-20T10:45:00+03:00",
};

describe("حارس تعارض القاعة", () => {
  it("يرفض حجزًا يدويًا متداخلًا مع اختبار برسالة عربية", () => {
    const conflicts = findRoomConflicts(candidate, {
      exams: [exam],
      allocations: [],
      bookings: [],
    });
    expect(conflicts).toHaveLength(1);
    expect(roomConflictMessage(conflicts)).toContain("تعارض قاعة");
    expect(roomConflictMessage(conflicts)).toContain("اختبار نهائي — رياضيات");
  });
  it("يرفض اختبارًا متداخلًا مع حجز room_bookings", () => {
    const conflicts = findRoomConflicts(candidate, {
      exams: [],
      allocations: [],
      bookings: [booking],
    });
    expect(conflicts[0]?.kind).toBe("booking");
    expect(roomConflictMessage(conflicts)).toContain("حجز قائم للقاعة");
  });
  it("يشمل قاعات توزيع exam_room_allocations", () => {
    const conflicts = findRoomConflicts(candidate, {
      exams: [{ ...exam, room_id: "r9" }],
      allocations: [{ exam_id: "e1", room_id: "r1" }],
      bookings: [],
    });
    expect(conflicts).toHaveLength(1);
  });
  it("التجاور والملغي والمرفوض ونفس السجل لا تعارض", () => {
    expect(
      findRoomConflicts(
        { ...candidate, startsAt: exam.ends_at, endsAt: "2027-06-20T11:00:00+03:00" },
        { exams: [exam], allocations: [], bookings: [] },
      ),
    ).toHaveLength(0);
    expect(
      findRoomConflicts(candidate, {
        exams: [{ ...exam, status: "cancelled" }],
        allocations: [],
        bookings: [{ ...booking, status: "rejected" }],
      }),
    ).toHaveLength(0);
    expect(
      findRoomConflicts(
        { ...candidate, excludeExamId: "e1", excludeBookingId: "b1" },
        { exams: [exam], allocations: [], bookings: [booking] },
      ),
    ).toHaveLength(0);
  });
});

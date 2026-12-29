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
  it("حجز يدوي واختبار يبدآن 00:00 بنفس القاعة يُرفض بالاتجاهين", () => {
    const midnightExam = {
      ...exam,
      starts_at: "2027-06-20T00:00:00+03:00",
      ends_at: "2027-06-20T01:00:00+03:00",
    };
    const midnightBooking = {
      ...booking,
      starts_at: "2027-06-20T00:00:00+03:00",
      ends_at: "2027-06-20T01:00:00+03:00",
    };
    const midnightCandidate = {
      roomId: "r1",
      startsAt: "2027-06-20T00:00:00+03:00",
      endsAt: "2027-06-20T01:00:00+03:00",
    };
    // حجز يدوي يبدأ 00:00 ضد اختبار قائم يبدأ 00:00
    const vsExam = findRoomConflicts(midnightCandidate, {
      exams: [midnightExam],
      allocations: [],
      bookings: [],
    });
    expect(vsExam).toHaveLength(1);
    expect(vsExam[0]?.kind).toBe("exam");
    expect(roomConflictMessage(vsExam)).toContain("تعارض قاعة");
    // اختبار يبدأ 00:00 ضد حجز يدوي قائم يبدأ 00:00
    const vsBooking = findRoomConflicts(midnightCandidate, {
      exams: [],
      allocations: [],
      bookings: [midnightBooking],
    });
    expect(vsBooking).toHaveLength(1);
    expect(vsBooking[0]?.kind).toBe("booking");
    expect(roomConflictMessage(vsBooking)).toContain("تعارض قاعة");
    // صيغة UTC المكافئة لبداية 00:00 بتوقيت +03 تُرفض أيضًا
    expect(
      findRoomConflicts(
        {
          roomId: "r1",
          startsAt: "2027-06-19T21:00:00.000Z",
          endsAt: "2027-06-19T22:00:00.000Z",
        },
        { exams: [midnightExam], allocations: [], bookings: [midnightBooking] },
      ),
    ).toHaveLength(2);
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

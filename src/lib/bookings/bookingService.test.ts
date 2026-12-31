import { describe, expect, it } from "vitest";
import { createBookingService, type Booking, type BookingRepository } from "./bookingService";

function makeRepo() {
  const bookings: Booking[] = [];
  const changes: string[] = [];
  const repo: BookingRepository = {
    async listBookings() {
      return bookings.map((b) => ({ ...b }));
    },
    async insertBooking(b) {
      bookings.push(b);
    },
    async updateBooking(id, patch) {
      const b = bookings.find((x) => x.id === id);
      if (b) Object.assign(b, patch);
    },
    async listLectures() {
      return [
        {
          startsAt: "2027-01-10T08:00:00Z",
          endsAt: "2027-01-10T10:00:00Z",
          label: "لقاء مقرر قواعد البيانات",
        },
      ];
    },
    async getRoomStatus(roomId) {
      return roomId === "maint-room" ? "maintenance" : "active";
    },
    async listUnavailability() {
      return [];
    },
    async getCurrentTermRange() {
      return null;
    },
    async logChange(entry) {
      changes.push(entry.action);
    },
  };
  return { repo, bookings, changes };
}

const now = () => new Date("2027-01-01T00:00:00Z");
const base = {
  roomId: "r1",
  startsAt: "2027-01-10T12:00:00Z",
  endsAt: "2027-01-10T14:00:00Z",
  purpose: "ورشة تدريبية",
  requestingParty: "قسم تقنية المعلومات",
  contactPerson: "د. أحمد",
  actorId: "admin1",
};

describe("bookingService", () => {
  it("creates a valid booking and shows in room and party queries", async () => {
    const { repo } = makeRepo();
    const svc = createBookingService(repo, now);
    const booking = await svc.createBooking(base);
    expect(booking.status).toBe("confirmed");
    expect(
      (await svc.listRoomBookings("r1", "2027-01-10T00:00:00Z", "2027-01-11T00:00:00Z")).length,
    ).toBe(1);
    expect((await svc.listPartyBookings("قسم تقنية المعلومات")).length).toBe(1);
    await expect(
      svc.createBooking({
        ...base,
        startsAt: "2026-12-01T12:00:00Z",
        endsAt: "2026-12-01T14:00:00Z",
      }),
    ).rejects.toThrow("الماضي");
  });

  it("rejects conflict with a course lecture, naming it", async () => {
    const { repo } = makeRepo();
    const svc = createBookingService(repo, now);
    await expect(
      svc.createBooking({
        ...base,
        startsAt: "2027-01-10T09:00:00Z",
        endsAt: "2027-01-10T11:00:00Z",
      }),
    ).rejects.toThrow("لقاء مقرر");
  });

  it("rejects conflict with another booking and with maintenance", async () => {
    const { repo } = makeRepo();
    const svc = createBookingService(repo, now);
    await svc.createBooking(base);
    await expect(svc.createBooking({ ...base, requestingParty: "الإدارة" })).rejects.toThrow(
      "حجز آخر",
    );
    await expect(svc.createBooking({ ...base, roomId: "maint-room" })).rejects.toThrow("صيانة");
  });

  it("cancels a booking, frees the room, and another party books it", async () => {
    const { repo, changes } = makeRepo();
    const svc = createBookingService(repo, now);
    const booking = await svc.createBooking(base);
    const cancelled = await svc.cancelBooking(booking.id, "admin1", "تأجيل الورشة");
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.cancelReason).toBe("تأجيل الورشة");
    const rebooked = await svc.createBooking({ ...base, requestingParty: "الإدارة" });
    expect(rebooked.status).toBe("confirmed");
    expect(changes).toContain("booking_cancelled");
  });
});

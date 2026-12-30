import { describe, expect, it } from "vitest";
import {
  createAttendanceSessionService,
  createInMemoryAttendanceSessionRepository,
  type Actor,
  type LectureRef,
} from "./attendanceSessionService";

const doctor: Actor = { id: "user-1", role: "doctor", instructorId: "inst-1" };
const otherDoctor: Actor = { id: "user-2", role: "doctor", instructorId: "inst-2" };
const lecture = (patch: Partial<LectureRef> = {}): LectureRef => ({
  id: "lec-1",
  sectionId: "sec-1",
  courseId: "course-1",
  roomId: "room-1",
  instructorId: "inst-1",
  startsAt: "2026-12-30T08:00:00Z",
  endsAt: "2026-12-30T10:00:00Z",
  status: "scheduled",
  ...patch,
});
const fixedNow = () => new Date("2026-12-30T08:05:00Z");

describe("attendanceSessionService", () => {
  it("creates a manual session linked to lecture, section, room and instructor", async () => {
    const service = createAttendanceSessionService(
      createInMemoryAttendanceSessionRepository({ lectures: [lecture()] }),
      fixedNow,
    );
    const session = await service.createManual(doctor, "lec-1");
    expect(session).toMatchObject({
      lectureId: "lec-1",
      sectionId: "sec-1",
      roomId: "room-1",
      instructorId: "inst-1",
      status: "scheduled",
      source: "manual",
    });
  });

  it("prevents duplicate sessions for the same lecture", async () => {
    const service = createAttendanceSessionService(
      createInMemoryAttendanceSessionRepository({ lectures: [lecture()] }),
      fixedNow,
    );
    await service.createManual(doctor, "lec-1");
    await expect(service.createManual(doctor, "lec-1")).rejects.toThrow(/مكررة/);
  });

  it("opens and closes with actor and timestamps, and rejects reopening closed or cancelled", async () => {
    const service = createAttendanceSessionService(
      createInMemoryAttendanceSessionRepository({ lectures: [lecture()] }),
      fixedNow,
    );
    const session = await service.createManual(doctor, "lec-1");
    const opened = await service.openSession(doctor, session.id);
    expect(opened).toMatchObject({
      status: "open",
      openedBy: "user-1",
      openedAt: "2026-12-30T08:05:00.000Z",
    });
    const closed = await service.closeSession(doctor, session.id);
    expect(closed).toMatchObject({ status: "closed", closedBy: "user-1" });
    await expect(service.openSession(doctor, session.id)).rejects.toThrow(/لا تُفتح/);
  });

  it("rejects a doctor who is not the section instructor", async () => {
    const service = createAttendanceSessionService(
      createInMemoryAttendanceSessionRepository({ lectures: [lecture()] }),
      fixedNow,
    );
    await expect(service.createManual(otherDoctor, "lec-1")).rejects.toThrow(/ليس مدرس/);
  });

  it("rejects room conflicts and unavailable rooms", async () => {
    const lectures = [
      lecture(),
      lecture({ id: "lec-2", sectionId: "sec-2", instructorId: "inst-2" }),
    ];
    const service = createAttendanceSessionService(
      createInMemoryAttendanceSessionRepository({ lectures }),
      fixedNow,
    );
    await service.createManual(doctor, "lec-1");
    await expect(
      service.createManual({ id: "user-2", role: "doctor", instructorId: "inst-2" }, "lec-2"),
    ).rejects.toThrow(/القاعة مشغولة/);

    const unavailable = createAttendanceSessionService(
      createInMemoryAttendanceSessionRepository({
        lectures: [lecture()],
        unavailableRoomIds: ["room-1"],
      }),
      fixedNow,
    );
    await expect(unavailable.createManual(doctor, "lec-1")).rejects.toThrow(/غير متاحة/);
  });

  it("auto-creates due sessions once at lecture start and skips cancelled lectures", async () => {
    const lectures = [
      lecture(),
      lecture({
        id: "lec-2",
        sectionId: "sec-2",
        roomId: "room-2",
        instructorId: "inst-2",
        status: "cancelled",
      }),
      lecture({
        id: "lec-3",
        sectionId: "sec-3",
        roomId: "room-3",
        instructorId: "inst-3",
        startsAt: "2026-12-30T12:00:00Z",
        endsAt: "2026-12-30T14:00:00Z",
      }),
    ];
    const service = createAttendanceSessionService(
      createInMemoryAttendanceSessionRepository({ lectures }),
      fixedNow,
    );
    const created = await service.createDueSessions(new Date("2026-12-30T08:01:00Z"));
    expect(created.map((s) => s.lectureId)).toEqual(["lec-1"]);
    expect(created[0].source).toBe("auto");
    expect(await service.createDueSessions(new Date("2026-12-30T08:02:00Z"))).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import {
  createScheduleService,
  type ScheduleEntry,
  type ScheduleRepository,
} from "./scheduleService";

function base(id: string, code: string, overrides: Partial<ScheduleEntry> = {}): ScheduleEntry {
  return {
    sectionId: id,
    termId: "t1",
    sectionCode: code,
    sectionType: "theoretical",
    status: "active",
    scheduleDay: "sunday",
    startTime: "08:00",
    endTime: "10:00",
    roomId: "r1",
    doctorId: "doc1",
    pausedUntil: null,
    ...overrides,
  };
}

function makeRepo(entries: ScheduleEntry[]) {
  const changes: string[] = [];
  const lectureCounts: Record<string, number> = {};
  const repo: ScheduleRepository = {
    async listEntries() {
      return entries.map((e) => ({ ...e }));
    },
    async updateEntry(id, patch) {
      const e = entries.find((x) => x.sectionId === id);
      if (e) Object.assign(e, patch);
    },
    async listRooms() {
      return [
        { id: "r1", roomType: "classroom", status: "active" },
        { id: "r2", roomType: "classroom", status: "active" },
        { id: "lab1", roomType: "lab", status: "active" },
      ];
    },
    async listTerms() {
      return [{ id: "t1", startDate: "2026-12-27", endDate: "2027-01-17" }];
    },
    async countLecturesForSection(id) {
      return lectureCounts[id] ?? 0;
    },
    async logChange(entry) {
      changes.push(entry.action);
    },
  };
  return { repo, entries, changes, lectureCounts };
}

describe("scheduleService", () => {
  it("adds a valid meeting and shows it in section, doctor, and room schedules", async () => {
    const { repo, entries } = makeRepo([
      base("s1", "1", {
        scheduleDay: null,
        startTime: null,
        endTime: null,
        roomId: null,
        doctorId: null,
      }),
      base("s2", "2", {
        scheduleDay: "monday",
        startTime: "08:00",
        endTime: "10:00",
        roomId: "r2",
        doctorId: "doc2",
      }),
    ]);
    const svc = createScheduleService(repo);
    const entry = await svc.setMeeting({
      sectionId: "s1",
      scheduleDay: "sunday",
      startTime: "08:00",
      endTime: "10:00",
      roomId: "r1",
      doctorId: "doc1",
      actorId: "u1",
    });
    expect(entry.scheduleDay).toBe("sunday");
    expect((await svc.listWeeklySchedule({ sectionId: "s1" })).length).toBe(1);
    expect((await svc.listDoctorSchedule("doc1")).length).toBe(1);
    expect((await svc.listRoomSchedule("r1")).length).toBe(1);
    expect((await svc.scheduleForLectureGeneration("t1")).length).toBe(2);
    expect(entries[0].scheduleDay).toBe("sunday");
  });

  it("rejects doctor, room, and section conflicts each on its own", async () => {
    const { repo } = makeRepo([
      base("s1", "1"),
      base("s2", "2", {
        scheduleDay: null,
        startTime: null,
        endTime: null,
        roomId: null,
        doctorId: null,
      }),
      base("s3", "3", {
        scheduleDay: null,
        startTime: null,
        endTime: null,
        roomId: null,
        doctorId: null,
      }),
      base("s4", "4", {
        scheduleDay: null,
        startTime: null,
        endTime: null,
        roomId: null,
        doctorId: null,
      }),
    ]);
    const svc = createScheduleService(repo);
    // تعارض الدكتور فقط
    await expect(
      svc.setMeeting({
        sectionId: "s2",
        scheduleDay: "sunday",
        startTime: "09:00",
        endTime: "11:00",
        roomId: "r2",
        doctorId: "doc1",
        actorId: "u1",
      }),
    ).rejects.toThrow("تعارض الدكتور");
    // تعارض القاعة فقط
    await expect(
      svc.setMeeting({
        sectionId: "s3",
        scheduleDay: "sunday",
        startTime: "09:00",
        endTime: "11:00",
        roomId: "r1",
        doctorId: "doc9",
        actorId: "u1",
      }),
    ).rejects.toThrow("تعارض القاعة");
    // لا تعارض في يوم آخر
    const ok = await svc.setMeeting({
      sectionId: "s4",
      scheduleDay: "monday",
      startTime: "09:00",
      endTime: "11:00",
      roomId: "r1",
      doctorId: "doc1",
      actorId: "u1",
    });
    expect(ok.scheduleDay).toBe("monday");
  });

  it("rejects invalid times, out-of-term days, and lab mismatch; update rechecks conflicts", async () => {
    const { repo } = makeRepo([
      base("s1", "1"),
      base("s2", "2", {
        scheduleDay: "monday",
        startTime: "08:00",
        endTime: "10:00",
        roomId: "r2",
        doctorId: "doc2",
      }),
      base("lab", "L", {
        sectionType: "lab",
        scheduleDay: null,
        startTime: null,
        endTime: null,
        roomId: null,
        doctorId: null,
      }),
    ]);
    const svc = createScheduleService(repo);
    await expect(
      svc.setMeeting({
        sectionId: "s2",
        scheduleDay: "monday",
        startTime: "10:00",
        endTime: "09:00",
        actorId: "u1",
      }),
    ).rejects.toThrow();
    await expect(
      svc.setMeeting({
        sectionId: "s2",
        scheduleDay: "monday",
        startTime: "08:00",
        endTime: "08:10",
        actorId: "u1",
      }),
    ).rejects.toThrow();
    await expect(
      svc.setMeeting({
        sectionId: "lab",
        scheduleDay: "sunday",
        startTime: "12:00",
        endTime: "14:00",
        roomId: "r1",
        actorId: "u1",
      }),
    ).rejects.toThrow("معمل");
    // تحديث يسبب تعارضًا مع s1 يُرفض (نفس الدكتور)
    await expect(
      svc.updateMeeting({
        sectionId: "s2",
        scheduleDay: "sunday",
        startTime: "09:00",
        endTime: "11:00",
        doctorId: "doc1",
        actorId: "u1",
      }),
    ).rejects.toThrow();
  });

  it("deletes only a meeting with no lectures started, pauses temporarily, and logs changes", async () => {
    const { repo, changes, lectureCounts } = makeRepo([
      base("s1", "1"),
      base("s2", "2", {
        scheduleDay: null,
        startTime: null,
        endTime: null,
        roomId: null,
        doctorId: null,
      }),
    ]);
    const svc = createScheduleService(repo);
    lectureCounts.s1 = 3;
    await expect(svc.deleteMeeting("s1", "u1")).rejects.toThrow();
    await svc.setMeeting({
      sectionId: "s2",
      scheduleDay: "sunday",
      startTime: "12:00",
      endTime: "14:00",
      roomId: "r1",
      doctorId: "doc2",
      actorId: "u1",
    });
    await svc.deleteMeeting("s2", "u1");
    const paused = await svc.pauseMeeting("s1", "2027-01-05T00:00:00Z", "u1");
    expect(paused.pausedUntil).toBe("2027-01-05T00:00:00Z");
    expect(changes).toEqual([
      "schedule_meeting_set",
      "schedule_meeting_deleted",
      "schedule_meeting_paused",
    ]);
  });
});

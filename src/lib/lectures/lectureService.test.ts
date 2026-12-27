import { describe, expect, it } from "vitest";
import { createLectureService, type Lecture, type LectureRepository } from "./lectureService";

function makeRepo() {
  const lectures: Lecture[] = [];
  const audits: string[] = [];
  const repo: LectureRepository = {
    async listLectures() {
      return [...lectures];
    },
    async insertLecture(l) {
      lectures.push({ ...l });
    },
    async updateLecture(id, patch) {
      const l = lectures.find((x) => x.id === id);
      if (l) Object.assign(l, patch);
    },
    async listSections() {
      return [
        {
          id: "sec1",
          termId: "t1",
          status: "active",
          scheduleDay: "sunday",
          startTime: "08:00",
          endTime: "10:00",
          roomId: "r1",
          doctorId: "doc1",
        },
        {
          id: "sec2",
          termId: "t1",
          status: "active",
          scheduleDay: "sunday",
          startTime: "08:00",
          endTime: "10:00",
          roomId: "r2",
          doctorId: "doc2",
        },
      ];
    },
    async listTerms() {
      // 2026-12-27 is a Sunday; term covers 4 Sundays: 27 Dec, 3/10/17 Jan
      return [{ id: "t1", startDate: "2026-12-27", endDate: "2027-01-17" }];
    },
    async logAudit(entry) {
      audits.push(entry.action);
    },
  };
  return { repo, lectures, audits };
}

describe("lectureService", () => {
  it("generates a full term matching schedule and weeks, excluding holidays", async () => {
    const { repo, lectures } = makeRepo();
    const svc = createLectureService(repo);
    const result = await svc.generateLectures("sec1", { holidays: ["2027-01-03"] });
    expect(result).toEqual({ created: 3, skippedExisting: 0, skippedHolidays: 1 });
    expect(lectures.every((l) => l.lectureType === "regular" && l.status === "scheduled")).toBe(
      true,
    );
    expect(lectures.map((l) => l.startsAt.slice(0, 10))).toEqual([
      "2026-12-27",
      "2027-01-10",
      "2027-01-17",
    ]);
  });

  it("regeneration creates no duplicates", async () => {
    const { repo, lectures } = makeRepo();
    const svc = createLectureService(repo);
    await svc.generateLectures("sec1");
    const again = await svc.generateLectures("sec1");
    expect(again.created).toBe(0);
    expect(again.skippedExisting).toBe(4);
    expect(lectures.length).toBe(4);
  });

  it("cancels with reason and actor, then creates a linked makeup", async () => {
    const { repo, audits } = makeRepo();
    const svc = createLectureService(repo);
    await svc.generateLectures("sec1");
    const [first] = await svc.listLectures({ sectionId: "sec1" });
    await expect(svc.cancelLecture(first.id, { reason: "", actorId: "u1" })).rejects.toThrow();
    const cancelled = await svc.cancelLecture(first.id, { reason: "إجازة طارئة", actorId: "u1" });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.cancelReason).toBe("إجازة طارئة");
    expect(cancelled.cancelledBy).toBe("u1");
    const makeup = await svc.createMakeupLecture({
      sectionId: "sec1",
      instructorId: "doc1",
      roomId: "r1",
      startsAt: "2026-12-28T08:00:00Z",
      endsAt: "2026-12-28T10:00:00Z",
      originalLectureId: first.id,
    });
    expect(makeup.lectureType).toBe("makeup");
    expect(makeup.originalLectureId).toBe(first.id);
    expect(audits).toContain("lecture_cancelled");
  });

  it("postpones and links its makeup; held lectures cannot be cancelled", async () => {
    const { repo } = makeRepo();
    const svc = createLectureService(repo);
    await svc.generateLectures("sec1");
    const [first, second] = await svc.listLectures({ sectionId: "sec1" });
    const { lecture, makeup } = await svc.postponeLecture(first.id, {
      startsAt: "2026-12-29T08:00:00Z",
      endsAt: "2026-12-29T10:00:00Z",
    });
    expect(lecture.status).toBe("postponed");
    expect(makeup?.originalLectureId).toBe(first.id);
    await svc.markHeld(second.id);
    await expect(svc.cancelLecture(second.id, { reason: "سبب", actorId: "u1" })).rejects.toThrow();
  });

  it("rejects conflicting extra lectures by section, instructor, and room", async () => {
    const { repo } = makeRepo();
    const svc = createLectureService(repo);
    await svc.generateLectures("sec1");
    const slot = { startsAt: "2026-12-27T09:00:00Z", endsAt: "2026-12-27T11:00:00Z" };
    await expect(svc.createExtraLecture({ sectionId: "sec1", ...slot })).rejects.toThrow();
    await expect(
      svc.createExtraLecture({ sectionId: "sec2", instructorId: "doc1", ...slot }),
    ).rejects.toThrow();
    await expect(
      svc.createExtraLecture({ sectionId: "sec2", roomId: "r1", ...slot }),
    ).rejects.toThrow();
    const ok = await svc.createExtraLecture({
      sectionId: "sec2",
      instructorId: "doc2",
      roomId: "r2",
      startsAt: "2026-12-28T08:00:00Z",
      endsAt: "2026-12-28T10:00:00Z",
    });
    expect(ok.lectureType).toBe("extra");
  });

  it("queries by section/instructor/status/type/term and finds the next lecture", async () => {
    const { repo } = makeRepo();
    const svc = createLectureService(repo);
    await svc.generateLectures("sec1");
    expect((await svc.listLectures({ instructorId: "doc1" })).length).toBe(4);
    expect((await svc.listLectures({ termId: "t1", lectureType: "regular" })).length).toBe(4);
    expect((await svc.listLectures({ from: "2027-01-01", to: "2027-01-31" })).length).toBe(3);
    const next = await svc.nextLecture("sec1", new Date("2027-01-01T00:00:00Z"));
    expect(next?.startsAt.slice(0, 10)).toBe("2027-01-03");
  });
});

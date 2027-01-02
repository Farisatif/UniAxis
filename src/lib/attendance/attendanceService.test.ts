import { describe, expect, it } from "vitest";
import {
  createAttendanceService,
  type AttendanceAbsence,
  type AttendanceEffectRepository,
} from "./attendanceService";

function makeRepo() {
  const absences: AttendanceAbsence[] = [
    {
      id: "a1",
      studentId: "st1",
      status: "absent",
      occurredAt: "2026-12-28T08:00:00Z",
      termClosed: false,
    },
    {
      id: "a2",
      studentId: "st1",
      status: "absent",
      occurredAt: "2026-12-29T08:00:00Z",
      termClosed: false,
    },
    {
      id: "a3",
      studentId: "st1",
      status: "absent",
      occurredAt: "2026-12-30T08:00:00Z",
      termClosed: true,
    },
    {
      id: "a4",
      studentId: "st1",
      status: "present",
      occurredAt: "2026-12-29T08:00:00Z",
      termClosed: false,
    },
  ];
  const revisions: Array<{ attendanceRecordId: string; oldValue: string; newValue: string }> = [];
  const repo: AttendanceEffectRepository = {
    async listAbsences() {
      return absences.map((a) => ({ ...a }));
    },
    async updateAbsenceStatus(id, status) {
      const a = absences.find((x) => x.id === id);
      if (a) a.status = status;
    },
    async recordAttendanceRevision(entry) {
      revisions.push({
        attendanceRecordId: entry.attendanceRecordId,
        oldValue: entry.oldValue,
        newValue: entry.newValue,
      });
    },
  };
  return { repo, absences, revisions };
}

const effect = {
  studentId: "st1",
  periodStart: "2026-12-28T00:00:00Z",
  periodEnd: "2026-12-29T23:59:59Z",
  actorId: "rev1",
  excuseId: "ex1",
};

describe("attendanceService", () => {
  it("approval converts in-period open-term absences and recomputes the rate", async () => {
    const { repo, absences, revisions } = makeRepo();
    const svc = createAttendanceService(repo);
    expect(await svc.absenceRate("st1")).toBe(75);
    const result = await svc.applyExcusedAbsences(effect);
    expect(result.convertedIds).toEqual(["a1", "a2"]);
    expect(result.rateBefore).toBe(75);
    expect(result.rateAfter).toBe(25);
    expect(absences.find((a) => a.id === "a1")?.status).toBe("excused");
    expect(absences.find((a) => a.id === "a2")?.status).toBe("excused");
    // غياب الفصل المغلق لا يمسّه الأثر، والحاضر لا يتحول.
    expect(absences.find((a) => a.id === "a3")?.status).toBe("absent");
    expect(absences.find((a) => a.id === "a4")?.status).toBe("present");
    // كل تغيير حالة مسجَّل في سجل المراجعات بالقديم والجديد.
    expect(revisions).toEqual([
      { attendanceRecordId: "a1", oldValue: "absent", newValue: "excused" },
      { attendanceRecordId: "a2", oldValue: "absent", newValue: "excused" },
    ]);
  });

  it("returns zero conversions outside the period", async () => {
    const { repo } = makeRepo();
    const svc = createAttendanceService(repo);
    const result = await svc.applyExcusedAbsences({
      ...effect,
      periodStart: "2026-12-25T00:00:00Z",
      periodEnd: "2026-12-25T23:59:59Z",
    });
    expect(result.convertedIds).toEqual([]);
    expect(result.rateBefore).toBe(result.rateAfter);
  });
});

import { describe, expect, it } from "vitest";
import {
  createAttendanceRecordService,
  type AttendanceRecord,
  type AttendanceRecordRepository,
} from "./attendanceRecordService";

function makeRepo() {
  const records: AttendanceRecord[] = [
    {
      id: "rec-1",
      sessionId: "ses-1",
      studentId: "stu-1",
      status: "absent",
      recordedAt: "2027-01-02T08:00:00Z",
    },
    {
      id: "rec-2",
      sessionId: "ses-1",
      studentId: "stu-1",
      status: "present",
      recordedAt: "2027-01-02T08:00:00Z",
    },
    {
      id: "rec-3",
      sessionId: "ses-2",
      studentId: "stu-1",
      status: "absent",
      recordedAt: "2027-01-02T10:00:00Z",
    },
    {
      id: "rec-4",
      sessionId: "ses-2",
      studentId: "stu-1",
      status: "late",
      recordedAt: "2027-01-02T10:00:00Z",
    },
  ];
  const revisions: Array<{
    attendanceRecordId: string;
    oldValue: string;
    newValue: string;
    changedBy: string;
    reason: string;
  }> = [];
  const repo: AttendanceRecordRepository = {
    async getRecord(id) {
      return records.find((r) => r.id === id) ?? null;
    },
    async listStudentRecords(studentId) {
      return records.filter((r) => r.studentId === studentId).map((r) => ({ ...r }));
    },
    async updateRecordStatus(id, status) {
      const r = records.find((x) => x.id === id);
      if (r) r.status = status;
    },
    async insertRevision(entry) {
      revisions.push(entry);
    },
  };
  return { repo, records, revisions };
}

describe("attendanceRecordService.correctRecord", () => {
  it("يصحح السجل ويعيد احتساب النسبة ويسجل التدقيق", async () => {
    const { repo, records, revisions } = makeRepo();
    const service = createAttendanceRecordService(repo);
    const before = await service.absenceRate("stu-1");
    expect(before).toEqual({ rate: 0.5, absent: 2, total: 4 });
    const result = await service.correctRecord({
      recordId: "rec-1",
      newStatus: "excused",
      actorId: "reviewer-1",
      reason: "عذر مقبول",
      appealId: "appeal-1",
    });
    expect(result.oldStatus).toBe("absent");
    expect(result.newStatus).toBe("excused");
    expect(result.rateBefore).toEqual({ rate: 0.5, absent: 2, total: 4 });
    expect(result.rateAfter).toEqual({ rate: 0.25, absent: 1, total: 4 });
    expect(records.find((r) => r.id === "rec-1")?.status).toBe("excused");
    expect(revisions).toHaveLength(1);
    expect(revisions[0]).toEqual({
      attendanceRecordId: "rec-1",
      oldValue: "absent",
      newValue: "excused",
      changedBy: "reviewer-1",
      reason: "اعتراض appeal-1: عذر مقبول",
    });
  });

  it("يرفض حالة غير مدعومة", async () => {
    const { repo } = makeRepo();
    const service = createAttendanceRecordService(repo);
    await expect(
      service.correctRecord({
        recordId: "rec-1",
        // @ts-expect-error حالة غير مدعومة عمدًا
        newStatus: "deleted",
        actorId: "reviewer-1",
        reason: "سبب",
      }),
    ).rejects.toThrow();
  });

  it("يرفض تصحيح سجل غير موجود", async () => {
    const { repo } = makeRepo();
    const service = createAttendanceRecordService(repo);
    await expect(
      service.correctRecord({
        recordId: "missing",
        newStatus: "present",
        actorId: "reviewer-1",
        reason: "سبب",
      }),
    ).rejects.toThrow("سجل الحضور غير موجود");
  });

  it("يرفض التصحيح إلى الحالة نفسها", async () => {
    const { repo, revisions } = makeRepo();
    const service = createAttendanceRecordService(repo);
    await expect(
      service.correctRecord({
        recordId: "rec-1",
        newStatus: "absent",
        actorId: "reviewer-1",
        reason: "سبب",
      }),
    ).rejects.toThrow("السجل في الحالة المطلوبة أصلًا");
    expect(revisions).toHaveLength(0);
  });

  it("نسبة الغياب صفر لطالب بلا سجلات", async () => {
    const { repo } = makeRepo();
    const service = createAttendanceRecordService(repo);
    expect(await service.absenceRate("stu-none")).toEqual({ rate: 0, absent: 0, total: 0 });
  });
});

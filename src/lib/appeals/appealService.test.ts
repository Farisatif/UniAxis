import { describe, expect, it } from "vitest";
import {
  createAppealService,
  type Appeal,
  type AppealRepository,
  type CorrectionRequest,
} from "./appealService";
import type {
  AttendanceRecord,
  AttendanceRecordRepository,
} from "@/lib/attendance/attendanceRecordService";

const NOW = new Date("2027-01-02T12:00:00Z");
const NEUTRAL = ["reviewer-1", "reviewer-2"];

function makeWorld() {
  const records: AttendanceRecord[] = [
    {
      id: "rec-1",
      sessionId: "ses-1",
      studentId: "stu-1",
      status: "absent",
      recordedAt: "2027-01-01T08:00:00Z",
    },
    {
      id: "rec-2",
      sessionId: "ses-1",
      studentId: "stu-2",
      status: "absent",
      recordedAt: "2027-01-01T08:00:00Z",
    },
    {
      id: "rec-late",
      sessionId: "ses-1",
      studentId: "stu-1",
      status: "absent",
      recordedAt: "2026-12-20T08:00:00Z",
    },
    {
      id: "rec-nocreator",
      sessionId: "ses-9",
      studentId: "stu-1",
      status: "absent",
      recordedAt: "2027-01-01T08:00:00Z",
    },
    {
      id: "rec-fail",
      sessionId: "ses-1",
      studentId: "stu-1",
      status: "absent",
      recordedAt: "2027-01-01T08:00:00Z",
    },
  ];
  const creators: Record<string, string | null> = {
    "rec-1": "creator-1",
    "rec-2": "creator-1",
    "rec-late": "creator-1",
    "rec-nocreator": null,
    "rec-fail": "creator-1",
  };
  const revisions: Array<{
    attendanceRecordId: string;
    oldValue: string;
    newValue: string;
    changedBy: string;
    reason: string;
  }> = [];
  const appeals: Appeal[] = [];
  const corrections: CorrectionRequest[] = [];

  const recordRepo: AttendanceRecordRepository = {
    async getRecord(id) {
      return records.find((r) => r.id === id) ?? null;
    },
    async listStudentRecords(studentId) {
      return records.filter((r) => r.studentId === studentId).map((r) => ({ ...r }));
    },
    async updateRecordStatus(id, status) {
      if (id === "rec-fail") throw new Error("فشل كتابة السجل");
      const r = records.find((x) => x.id === id);
      if (r) r.status = status;
    },
    async insertRevision(entry) {
      revisions.push(entry);
    },
  };

  const appealRepo: AppealRepository = {
    async resolveStudentId(userId) {
      return userId === "user-1" ? "stu-1" : userId === "user-2" ? "stu-2" : null;
    },
    async getAttendanceRecord(id) {
      const r = records.find((x) => x.id === id);
      return r
        ? { id: r.id, studentId: r.studentId, status: r.status, recordedAt: r.recordedAt }
        : null;
    },
    async getRecordCreatorId(recordId) {
      return creators[recordId] ?? null;
    },
    async listOpenAppealsForRecord(recordType, recordId) {
      return appeals.filter(
        (a) =>
          a.recordType === recordType && a.recordId === recordId && a.status === "under_review",
      );
    },
    async insertAppeal(appeal) {
      appeals.push({ ...appeal });
    },
    async getAppeal(id) {
      return appeals.find((a) => a.id === id) ?? null;
    },
    async updateAppeal(id, patch) {
      const a = appeals.find((x) => x.id === id);
      if (a) Object.assign(a, patch);
    },
    async insertCorrectionRequest(request) {
      corrections.push({ ...request });
    },
  };

  const service = createAppealService(appealRepo, recordRepo, () => NOW);
  return { service, records, appeals, corrections, revisions };
}

async function submitOk(world: ReturnType<typeof makeWorld>, recordId = "rec-1") {
  return world.service.submitAppeal({
    userId: "user-1",
    recordType: "attendance_record",
    recordId,
    reason: "سُجلت غائبًا وكنت حاضرًا",
  });
}

describe("appealService.submitAppeal", () => {
  it("يقبل اعتراضًا في المهلة على سجل يملكه الطالب", async () => {
    const world = makeWorld();
    const appeal = await submitOk(world);
    expect(appeal.status).toBe("under_review");
    expect(appeal.studentId).toBe("stu-1");
    expect(appeal.recordCreatorId).toBe("creator-1");
    expect(world.appeals).toHaveLength(1);
  });

  it("يرفض الاعتراض المتأخر عن 7 أيام", async () => {
    const world = makeWorld();
    await expect(
      world.service.submitAppeal({
        userId: "user-1",
        recordType: "attendance_record",
        recordId: "rec-late",
        reason: "متأخر",
      }),
    ).rejects.toThrow("انتهت مهلة الاعتراض");
  });

  it("يرفض الاعتراض على سجل طالب آخر", async () => {
    const world = makeWorld();
    await expect(
      world.service.submitAppeal({
        userId: "user-1",
        recordType: "attendance_record",
        recordId: "rec-2",
        reason: "ليس سجلي",
      }),
    ).rejects.toThrow("السجل لا يخصك");
  });

  it("يرفض نوع سجل غير مدعوم", async () => {
    const world = makeWorld();
    await expect(
      world.service.submitAppeal({
        userId: "user-1",
        recordType: "exam_decision",
        recordId: "rec-1",
        reason: "قرار اختبار",
      }),
    ).rejects.toThrow("غير مدعوم");
  });

  it("يرفض الاعتراض بلا سبب", async () => {
    const world = makeWorld();
    await expect(
      world.service.submitAppeal({
        userId: "user-1",
        recordType: "attendance_record",
        recordId: "rec-1",
        reason: "   ",
      }),
    ).rejects.toThrow("سبب الاعتراض مطلوب");
  });

  it("يرفض اعتراضًا ثانيًا مفتوحًا على السجل نفسه", async () => {
    const world = makeWorld();
    await submitOk(world);
    await expect(submitOk(world)).rejects.toThrow("اعتراض مفتوح");
  });
});

describe("appealService.decideAppeal", () => {
  it("القبول يغيّر السجل فعلًا ويعيد الاحتساب ويسجل التدقيق ويختم التصحيح", async () => {
    const world = makeWorld();
    const appeal = await submitOk(world);
    const decided = await world.service.decideAppeal({
      appealId: appeal.id,
      reviewerId: "reviewer-1",
      neutralReviewerIds: NEUTRAL,
      decision: "accepted",
      decisionReason: "تبيّن حضور الطالب من سجل الجلسة",
      correctedStatus: "present",
    });
    expect(decided.status).toBe("accepted");
    expect(world.records.find((r) => r.id === "rec-1")?.status).toBe("present");
    expect(world.revisions).toHaveLength(1);
    expect(world.revisions[0].oldValue).toBe("absent");
    expect(world.revisions[0].newValue).toBe("present");
    expect(world.revisions[0].reason).toContain(appeal.id);
    expect(world.corrections).toHaveLength(1);
    expect(world.corrections[0].status).toBe("applied");
    expect(world.corrections[0].oldValue).toBe("absent");
    expect(world.corrections[0].newValue).toBe("present");
    expect(world.corrections[0].appliedBy).toBe("reviewer-1");
    expect(world.corrections[0].appliedAt).not.toBeNull();
  });

  it("فشل التصحيح يبقي الاعتراض قيد المراجعة والسجل بلا تغيير وبلا ادعاء", async () => {
    const world = makeWorld();
    const appeal = await submitOk(world, "rec-fail");
    await expect(
      world.service.decideAppeal({
        appealId: appeal.id,
        reviewerId: "reviewer-1",
        neutralReviewerIds: NEUTRAL,
        decision: "accepted",
        decisionReason: "قبول رغم فشل الكتابة",
        correctedStatus: "present",
      }),
    ).rejects.toThrow("فشل كتابة السجل");
    expect(world.appeals[0].status).toBe("under_review");
    expect(world.records.find((r) => r.id === "rec-fail")?.status).toBe("absent");
    expect(world.corrections).toHaveLength(0);
    expect(world.revisions).toHaveLength(0);
  });

  it("الرفض لا يمسّ السجل", async () => {
    const world = makeWorld();
    const appeal = await submitOk(world);
    const decided = await world.service.decideAppeal({
      appealId: appeal.id,
      reviewerId: "reviewer-2",
      neutralReviewerIds: NEUTRAL,
      decision: "rejected",
      decisionReason: "لا دليل على الحضور",
    });
    expect(decided.status).toBe("rejected");
    expect(world.records.find((r) => r.id === "rec-1")?.status).toBe("absent");
    expect(world.revisions).toHaveLength(0);
    expect(world.corrections).toHaveLength(0);
  });

  it("منشئ مجهول يغلق الاعتراض مرفوضًا ولو كان القرار قبولًا", async () => {
    const world = makeWorld();
    const appeal = await submitOk(world, "rec-nocreator");
    const decided = await world.service.decideAppeal({
      appealId: appeal.id,
      reviewerId: "reviewer-1",
      neutralReviewerIds: NEUTRAL,
      decision: "accepted",
      decisionReason: "كنت سأقبل",
      correctedStatus: "present",
    });
    expect(decided.status).toBe("rejected");
    expect(decided.decisionReason).toContain("تعذّر تحديد منشئ السجل");
    expect(world.records.find((r) => r.id === "rec-nocreator")?.status).toBe("absent");
    expect(world.corrections).toHaveLength(0);
  });

  it("يرفض مراجعًا خارج الجهة المحايدة", async () => {
    const world = makeWorld();
    const appeal = await submitOk(world);
    await expect(
      world.service.decideAppeal({
        appealId: appeal.id,
        reviewerId: "outsider-1",
        neutralReviewerIds: NEUTRAL,
        decision: "rejected",
        decisionReason: "رفض",
      }),
    ).rejects.toThrow("ليس من الجهة المحايدة");
    expect(world.appeals[0].status).toBe("under_review");
  });

  it("يرفض مراجعة منشئ السجل نفسه", async () => {
    const world = makeWorld();
    const appeal = await submitOk(world);
    await expect(
      world.service.decideAppeal({
        appealId: appeal.id,
        reviewerId: "creator-1",
        neutralReviewerIds: ["creator-1", "reviewer-1"],
        decision: "rejected",
        decisionReason: "رفض",
      }),
    ).rejects.toThrow("لا يراجع منشئ السجل");
  });

  it("سبب القرار الكتابي إلزامي للرفض أيضًا", async () => {
    const world = makeWorld();
    const appeal = await submitOk(world);
    await expect(
      world.service.decideAppeal({
        appealId: appeal.id,
        reviewerId: "reviewer-1",
        neutralReviewerIds: NEUTRAL,
        decision: "rejected",
        decisionReason: "   ",
      }),
    ).rejects.toThrow("سبب القرار الكتابي مطلوب");
    expect(world.appeals[0].status).toBe("under_review");
  });
});

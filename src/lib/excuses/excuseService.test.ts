import { describe, expect, it } from "vitest";
import { validateAttachment } from "./attachment";
import {
  createExcuseService,
  type AbsenceRow,
  type Excuse,
  type ExcuseRepository,
} from "./excuseService";

function makeRepo() {
  const excuses: Excuse[] = [];
  const absences: AbsenceRow[] = [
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
      status: "present",
      occurredAt: "2026-12-30T08:00:00Z",
      termClosed: false,
    },
    {
      id: "a4",
      studentId: "st1",
      status: "absent",
      occurredAt: "2026-12-20T08:00:00Z",
      termClosed: true,
    },
  ];
  const revisions: Array<{ attendanceRecordId: string; oldValue: string; newValue: string }> = [];
  const uploads: string[] = [];
  const repo: ExcuseRepository = {
    async listExcuses() {
      return excuses.map((e) => ({ ...e }));
    },
    async insertExcuse(e) {
      excuses.push(e);
    },
    async updateExcuse(id, patch) {
      const e = excuses.find((x) => x.id === id);
      if (e) Object.assign(e, patch);
    },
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
    async getStudentDepartmentId() {
      return "d1";
    },
    async uploadAttachment(input) {
      const path = `${input.studentId}/${input.excuseId}/${input.fileName}`;
      uploads.push(path);
      return path;
    },
    async createAttachmentViewUrl(storagePath) {
      return `https://signed.example/${storagePath}`;
    },
    async logChange() {},
  };
  return { repo, absences, revisions, uploads };
}

const now = () => new Date("2027-01-01T08:00:00Z");
const base = {
  studentId: "st1",
  attendanceRecordId: "a1",
  excuseType: "مرضي",
  periodStart: "2026-12-28T00:00:00Z",
  periodEnd: "2026-12-29T23:59:59Z",
  reason: "تقرير طبي",
  attachmentRef: "medical-report.pdf",
};

describe("excuseService", () => {
  it("submits within deadline linked to real absences", async () => {
    const { repo } = makeRepo();
    const svc = createExcuseService(repo, now);
    const excuse = await svc.submitExcuse(base);
    expect(excuse.status).toBe("submitted");
    expect(excuse.attachmentRef).toBe("medical-report.pdf");
  });

  it("rejects late excuse and excuse without document", async () => {
    const { repo } = makeRepo();
    const svc = createExcuseService(repo, now);
    await expect(svc.submitExcuse({ ...base, attachmentRef: "" })).rejects.toThrow("مستند");
    const late = createExcuseService(repo, () => new Date("2027-01-20T08:00:00Z"));
    await expect(late.submitExcuse(base)).rejects.toThrow("المهلة");
  });

  it("rejects submission more than 7 days after the absence", async () => {
    const { repo } = makeRepo();
    // الغياب 2026-12-28؛ المهلة تنتهي 2027-01-04 08:00.
    const onDeadline = createExcuseService(repo, () => new Date("2027-01-04T08:00:00Z"));
    await expect(onDeadline.submitExcuse(base)).resolves.toMatchObject({ status: "submitted" });
    const pastDeadline = createExcuseService(repo, () => new Date("2027-01-04T08:00:01Z"));
    await expect(pastDeadline.submitExcuse(base)).rejects.toThrow("المهلة");
  });

  it("rejects submission on a closed term", async () => {
    const { repo } = makeRepo();
    const svc = createExcuseService(repo, now);
    await expect(svc.submitExcuse({ ...base, attendanceRecordId: "a4" })).rejects.toThrow(
      "فصل مغلق",
    );
  });

  it("rejects approval when the excuse period falls in a closed term", async () => {
    const { repo, absences } = makeRepo();
    const svc = createExcuseService(repo, now);
    const excuse = await svc.submitExcuse(base);
    absences.find((a) => a.id === "a1")!.termClosed = true;
    await expect(
      svc.reviewExcuse(excuse.id, "rev1", ["d1"], "approved", "مستند سليم"),
    ).rejects.toThrow("فصل مغلق");
    expect(absences.filter((a) => a.status === "excused")).toHaveLength(0);
  });

  it("rejection changes nothing: no conversion, no revision, rate unchanged", async () => {
    const { repo, absences, revisions } = makeRepo();
    const svc = createExcuseService(repo, now);
    const excuse = await svc.submitExcuse(base);
    expect(await svc.absenceRate("st1")).toBe(75);
    const reviewed = await svc.reviewExcuse(excuse.id, "rev1", ["d1"], "rejected", "مستند ناقص");
    expect(reviewed.status).toBe("rejected");
    expect(absences.filter((a) => a.status === "excused")).toHaveLength(0);
    expect(revisions).toHaveLength(0);
    expect(await svc.absenceRate("st1")).toBe(75);
  });

  it("listForReview shows only the reviewer's own department", async () => {
    const { repo } = makeRepo();
    const svc = createExcuseService(repo, now);
    await svc.submitExcuse(base);
    expect(await svc.listForReview(["d1"])).toHaveLength(1);
    expect(await svc.listForReview(["d2"])).toHaveLength(0);
  });

  it("stores a valid attachment file and records its metadata", async () => {
    const { repo, uploads } = makeRepo();
    const svc = createExcuseService(repo, now);
    const excuse = await svc.submitExcuse({
      ...base,
      attachmentRef: "",
      attachment: {
        fileName: "medical-report.pdf",
        mimeType: "application/pdf",
        sizeBytes: 12345,
        data: new Uint8Array([1, 2, 3]),
      },
    });
    expect(uploads).toHaveLength(1);
    expect(excuse.attachmentRef).toBe(`st1/${excuse.id}/medical-report.pdf`);
    expect(excuse.attachmentMime).toBe("application/pdf");
    expect(excuse.attachmentSizeBytes).toBe(12345);
    const url = await svc.getAttachmentViewUrl(excuse.id, ["d1"]);
    expect(url).toContain(excuse.attachmentRef);
  });

  it("rejects an oversize attachment and a disallowed type", () => {
    expect(() =>
      validateAttachment({
        fileName: "big.pdf",
        mimeType: "application/pdf",
        sizeBytes: 11 * 1024 * 1024,
      }),
    ).toThrow("الحد المسموح");
    expect(() =>
      validateAttachment({
        fileName: "run.exe",
        mimeType: "application/x-msdownload",
        sizeBytes: 100,
      }),
    ).toThrow("غير مسموح");
    expect(() =>
      validateAttachment({ fileName: "ok.png", mimeType: "image/png", sizeBytes: 500 }),
    ).not.toThrow();
  });

  it("rejects attachment view for a reviewer from another department", async () => {
    const { repo } = makeRepo();
    const svc = createExcuseService(repo, now);
    const excuse = await svc.submitExcuse(base);
    await expect(svc.getAttachmentViewUrl(excuse.id, ["d2"])).rejects.toThrow("نطاق قسم");
  });

  it("rejects attachment view for a legacy filename-only reference", async () => {
    const { repo } = makeRepo();
    const svc = createExcuseService(repo, now);
    const excuse = await svc.submitExcuse(base);
    await expect(svc.getAttachmentViewUrl(excuse.id, ["d1"])).rejects.toThrow("غير مخزّن");
  });

  it("approval converts absences to excused and updates rate", async () => {
    const { repo, absences, revisions } = makeRepo();
    const svc = createExcuseService(repo, now);
    const excuse = await svc.submitExcuse(base);
    expect(await svc.absenceRate("st1")).toBe(75);
    const reviewed = await svc.reviewExcuse(excuse.id, "rev1", ["d1"], "approved", "مستند سليم");
    expect(reviewed.status).toBe("approved");
    expect(absences.filter((a) => a.status === "excused").length).toBe(2);
    // غياب الفصل المغلق (a4) لا يمسّه الاعتماد.
    expect(absences.find((a) => a.id === "a4")?.status).toBe("absent");
    expect(await svc.absenceRate("st1")).toBe(25);
    // كل تحويل حالة مسجَّل في سجل مراجعات الحضور.
    expect(revisions.map((r) => r.attendanceRecordId)).toEqual(["a1", "a2"]);
  });

  it("blocks reviewer from another department", async () => {
    const { repo } = makeRepo();
    const svc = createExcuseService(repo, now);
    const excuse = await svc.submitExcuse(base);
    await expect(svc.reviewExcuse(excuse.id, "rev2", ["d2"], "approved", "")).rejects.toThrow(
      "نطاق قسم",
    );
  });
});

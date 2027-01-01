import { describe, expect, it } from "vitest";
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
  ];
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
    async getStudentDepartmentId() {
      return "d1";
    },
    async logChange() {},
  };
  return { repo, absences };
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

  it("approval converts absences to excused and updates rate", async () => {
    const { repo, absences } = makeRepo();
    const svc = createExcuseService(repo, now);
    const excuse = await svc.submitExcuse(base);
    expect(await svc.absenceRate("st1")).toBe(66.67);
    const reviewed = await svc.reviewExcuse(excuse.id, "rev1", ["d1"], "approved", "مستند سليم");
    expect(reviewed.status).toBe("approved");
    expect(absences.filter((a) => a.status === "excused").length).toBe(2);
    expect(await svc.absenceRate("st1")).toBe(0);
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

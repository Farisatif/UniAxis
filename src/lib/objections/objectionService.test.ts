import { describe, expect, it } from "vitest";
import {
  createObjectionService,
  type Objection,
  type ObjectionPeriod,
  type ObjectionRepository,
} from "./objectionService";

function makeRepo() {
  const objections: Objection[] = [];
  const periods: ObjectionPeriod[] = [
    {
      id: "p1",
      cycle: "2026-2027-1",
      opensAt: "2027-01-01T00:00:00Z",
      closesAt: "2027-01-10T00:00:00Z",
    },
  ];
  const changes: string[] = [];
  const corrections: string[] = [];
  const notifications: string[] = [];
  const repo: ObjectionRepository = {
    async listObjections() {
      return objections.map((o) => ({ ...o }));
    },
    async insertObjection(o) {
      objections.push(o);
    },
    async updateObjection(id, patch) {
      const o = objections.find((x) => x.id === id);
      if (o) Object.assign(o, patch);
    },
    async listPeriods() {
      return periods.map((p) => ({ ...p }));
    },
    async insertPeriod(p) {
      periods.push(p);
    },
    async getRecord(_type, recordId) {
      if (recordId === "rec1") return { ownerId: "student1", creatorId: "doctor1" };
      if (recordId === "rec2") return { ownerId: "student2", creatorId: "doctor1" };
      return null;
    },
    async requestCorrection(o) {
      corrections.push(o.recordId);
    },
    async notifyStudent(_id, title) {
      notifications.push(title);
    },
    async logChange(entry) {
      changes.push(entry.action);
    },
  };
  return { repo, objections, periods, changes, corrections, notifications };
}

const now = () => new Date("2027-01-05T00:00:00Z");
const base = {
  studentId: "student1",
  recordType: "attendance",
  recordId: "rec1",
  reason: "سُجلت غائبًا وأنا حاضر",
  reviewerCandidates: ["doctor1", "head1"],
};

describe("objectionService", () => {
  it("creates an objection in an open period and never assigns the record creator", async () => {
    const { repo, changes } = makeRepo();
    const svc = createObjectionService(repo, now);
    const objection = await svc.createObjection(base);
    expect(objection.status).toBe("under_review");
    expect(objection.reviewerId).toBe("head1");
    expect((await svc.listStudentObjections("student1")).length).toBe(1);
    expect((await svc.listReviewerQueue("head1")).length).toBe(1);
    expect(changes).toContain("objection_created");
  });

  it("rejects another student's record, duplicates, and outside the period", async () => {
    const { repo } = makeRepo();
    const svc = createObjectionService(repo, now);
    await expect(svc.createObjection({ ...base, recordId: "rec2" })).rejects.toThrow("يخص الطالب");
    await svc.createObjection(base);
    await expect(svc.createObjection(base)).rejects.toThrow("اعتراض قائم");
    const late = createObjectionService(repo, () => new Date("2027-02-01T00:00:00Z"));
    await expect(
      late.createObjection({ ...base, studentId: "student2", recordId: "rec2" }),
    ).rejects.toThrow("خارج فترة الاعتراض");
  });

  it("acceptance requests correction via the owning service, notifies, and is final", async () => {
    const { repo, corrections, notifications, changes } = makeRepo();
    const svc = createObjectionService(repo, now);
    const objection = await svc.createObjection(base);
    await expect(svc.decideObjection(objection.id, "doctor1", "accepted", "مبرر")).rejects.toThrow(
      "منشئ السجل",
    );
    const decided = await svc.decideObjection(
      objection.id,
      "head1",
      "accepted",
      "ثبت حضور الطالب بسجل القاعة",
    );
    expect(decided.status).toBe("accepted");
    expect(corrections).toEqual(["rec1"]);
    expect(notifications).toContain("قُبل اعتراضك");
    expect(changes).toContain("objection_accepted");
    await expect(svc.withdrawObjection(objection.id, "student1")).rejects.toThrow("نهائي");
    await expect(
      svc.decideObjection(objection.id, "head1", "rejected", "مبرر آخر"),
    ).rejects.toThrow("نهائي");
  });

  it("withdrawal works before decision and rejection keeps the record untouched", async () => {
    const { repo, corrections, notifications } = makeRepo();
    const svc = createObjectionService(repo, now);
    const first = await svc.createObjection(base);
    const withdrawn = await svc.withdrawObjection(first.id, "student1");
    expect(withdrawn.status).toBe("withdrawn");
    const second = await svc.createObjection(base);
    const rejected = await svc.decideObjection(second.id, "head1", "rejected", "السجل صحيح");
    expect(rejected.status).toBe("rejected");
    expect(corrections).toEqual([]);
    expect(notifications).toContain("رُفض اعتراضك");
  });

  it("reassigns on conflict of interest to another neutral reviewer", async () => {
    const { repo, changes } = makeRepo();
    const svc = createObjectionService(repo, now);
    const objection = await svc.createObjection(base);
    const reassigned = await svc.reassignReviewer(
      objection.id,
      ["doctor1", "supervisor1"],
      "admin1",
      "جهة الدراسة لها مصلحة مباشرة",
    );
    expect(reassigned.reviewerId).toBe("supervisor1");
    expect(changes).toContain("objection_reassigned");
  });
});

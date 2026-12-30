import { describe, expect, it } from "vitest";
import { createExamService, type Exam, type ExamRepository } from "./examService";

function makeRepo() {
  const exams: Exam[] = [];
  const changes: string[] = [];
  const repo: ExamRepository = {
    async listExams() {
      return exams.map((e) => ({ ...e }));
    },
    async insertExam(exam) {
      exams.push(exam);
    },
    async updateExam(id, patch) {
      const e = exams.find((x) => x.id === id);
      if (e) Object.assign(e, patch);
    },
    async listStudentCourseIds() {
      return ["c1", "c2"];
    },
    async listSectionStudentIds(sectionIds) {
      const map: Record<string, string[]> = { s1: ["st1"], s2: ["st1"], s3: ["st2"] };
      return [...new Set(sectionIds.flatMap((id) => map[id] ?? []))];
    },
    async listDepartmentCourseIds() {
      return ["c1"];
    },
    async getTermExamPeriod() {
      return null;
    },
    async countSectionStudents() {
      return 35;
    },
    async listRoomCapacities() {
      return [30];
    },
    async listRoomCommitments(roomId) {
      return roomId === "busy-room"
        ? [{ startsAt: "2027-01-10T08:00:00Z", endsAt: "2027-01-10T10:00:00Z", source: "lecture" }]
        : [];
    },
    async logChange(entry) {
      changes.push(entry.action);
    },
  };
  return { repo, exams, changes };
}

const base = {
  courseId: "c1",
  termId: "t1",
  sectionIds: ["s1"],
  examType: "final" as const,
  totalGrade: 100,
  durationMinutes: 120,
  startsAt: "2027-01-10T08:00:00Z",
  actorId: "admin1",
};

describe("examService", () => {
  it("creates and schedules an exam, shows in student and course tables, warns on capacity", async () => {
    const { repo } = makeRepo();
    const svc = createExamService(repo);
    const { exam, warning } = await svc.createExam({ ...base, roomIds: ["r1"] });
    expect(exam.endsAt).toBe("2027-01-10T10:00:00.000Z");
    expect(warning).toContain("تنبيه مبكر");
    expect((await svc.listStudentExams("st1")).length).toBe(1);
    expect((await svc.listExams({ courseId: "c1" })).length).toBe(1);
    await expect(svc.createExam(base)).rejects.toThrow("نفس النوع");
  });

  it("rejects student conflict between two exams at the same time", async () => {
    const { repo } = makeRepo();
    const svc = createExamService(repo);
    await svc.createExam(base);
    await expect(
      svc.createExam({
        ...base,
        courseId: "c2",
        sectionIds: ["s2"],
        examType: "midterm",
      }),
    ).rejects.toThrow("تعارض طالب");
    const ok = await svc.createExam({
      ...base,
      courseId: "c3",
      sectionIds: ["s3"],
      examType: "quiz",
    });
    expect(ok.exam.status).toBe("scheduled");
  });

  it("rejects room conflict with another exam and with a lecture", async () => {
    const { repo } = makeRepo();
    const svc = createExamService(repo);
    await svc.createExam({ ...base, roomIds: ["r1"] });
    await expect(
      svc.createExam({
        ...base,
        courseId: "c2",
        sectionIds: ["s3"],
        examType: "midterm",
        roomIds: ["r1"],
      }),
    ).rejects.toThrow("تعارض قاعة");
    await expect(
      svc.createExam({
        ...base,
        courseId: "c3",
        sectionIds: ["s3"],
        examType: "quiz",
        roomIds: ["busy-room"],
      }),
    ).rejects.toThrow("تعارض قاعة");
  });

  it("approves an exam and prevents free editing after approval", async () => {
    const { repo, changes } = makeRepo();
    const svc = createExamService(repo);
    const { exam } = await svc.createExam(base);
    const approved = await svc.approveExam(exam.id, "head1");
    expect(approved.status).toBe("approved");
    await expect(svc.rescheduleExam(exam.id, "2027-01-11T08:00:00Z", "admin1")).rejects.toThrow(
      "مسار اعتماد",
    );
    const moved = await svc.rescheduleExam(exam.id, "2027-01-11T08:00:00Z", "admin1", true);
    expect(moved.startsAt).toBe("2027-01-11T08:00:00Z");
    expect(changes).toContain("exam_approved");
    const reread = (await svc.listExams({ courseId: "c1" }))[0];
    expect(reread.status).toBe("approved");
  });

  it("cancels an exam recording reason and actor", async () => {
    const { repo, changes } = makeRepo();
    const svc = createExamService(repo);
    const { exam } = await svc.createExam(base);
    await expect(svc.cancelExam(exam.id, "admin1", "")).rejects.toThrow();
    const cancelled = await svc.cancelExam(exam.id, "admin1", "تأجيل رسمي");
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.cancelReason).toBe("تأجيل رسمي");
    expect(cancelled.cancelledBy).toBe("admin1");
    expect(changes).toContain("exam_cancelled");
    expect((await svc.listStudentExams("st1")).length).toBe(0);
  });
});

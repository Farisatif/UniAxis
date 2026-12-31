import { describe, expect, it } from "vitest";
import { createReportService, type ReportRepository } from "./reportService";

const repo: ReportRepository = {
  async listSections(courseId, departmentId) {
    return [
      { id: "s1", courseId: "c1", departmentId: "d1" },
      { id: "s2", courseId: "c2", departmentId: "d1" },
      { id: "s3", courseId: "c3", departmentId: "d2" },
    ]
      .filter((s) => !courseId || s.courseId === courseId)
      .filter((s) => !departmentId || s.departmentId === departmentId);
  },
  async listEnrollments() {
    return [
      { studentId: "st1", sectionId: "s1", status: "enrolled" },
      { studentId: "st2", sectionId: "s1", status: "enrolled" },
      { studentId: "st3", sectionId: "s2", status: "enrolled" },
      { studentId: "st4", sectionId: "s2", status: "withdrawn" },
    ];
  },
  async listAttendance(sectionIds) {
    return [
      { studentId: "st1", sectionId: "s1", status: "present", approved: true },
      { studentId: "st2", sectionId: "s1", status: "absent", approved: true },
      { studentId: "st1", sectionId: "s1", status: "present", approved: true },
      { studentId: "st2", sectionId: "s1", status: "absent", approved: false },
      { studentId: "st3", sectionId: "s2", status: "present", approved: true },
    ].filter((r) => sectionIds.includes(r.sectionId));
  },
  async listExams() {
    return [
      {
        id: "e1",
        courseId: "c1",
        departmentId: "d1",
        startsAt: "2027-01-10T08:00:00Z",
        status: "scheduled",
      },
      {
        id: "e2",
        courseId: "c2",
        departmentId: "d1",
        startsAt: "2027-01-09T08:00:00Z",
        status: "cancelled",
      },
    ];
  },
};

describe("reportService", () => {
  it("course attendance matches approved records only", async () => {
    const svc = createReportService(repo);
    const report = await svc.courseAttendanceReport("c1");
    expect(report.total).toBe(3);
    expect(report.present).toBe(2);
    expect(report.absent).toBe(1);
    expect(report.attendanceRate).toBe(66.67);
    expect(report.meta.inputs.courseId).toBe("c1");
    expect(report.meta.generatedAt).toBeTruthy();
  });

  it("department stats equal the sum of its courses", async () => {
    const svc = createReportService(repo);
    const stats = await svc.departmentStatsReport("d1", ["d1"]);
    expect(stats.courses).toBe(2);
    expect(stats.attendanceRecords).toBe(4);
    expect(stats.present).toBe(3);
    expect(stats.totalEnrolled).toBe(3);
  });

  it("restricts reports to the user's department scope", async () => {
    const svc = createReportService(repo);
    await expect(svc.departmentStatsReport("d2", ["d1"])).rejects.toThrow("نطاق قسم");
    await expect(svc.examScheduleReport("d2", ["d1"])).rejects.toThrow("نطاق قسم");
  });

  it("excludes unapproved records and cancelled exams", async () => {
    const svc = createReportService(repo);
    const absence = await svc.studentAbsenceReport("st2");
    expect(absence.total).toBe(1);
    expect(absence.absent).toBe(1);
    const schedule = await svc.examScheduleReport("d1", ["d1"]);
    expect(schedule.total).toBe(1);
  });
});

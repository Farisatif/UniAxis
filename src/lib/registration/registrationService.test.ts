import { describe, expect, it } from "vitest";
import {
  createRegistrationService,
  type RegistrationCourse,
  type RegistrationEnrollment,
  type RegistrationPeriod,
  type RegistrationRepository,
  type RegistrationSection,
  type WaitlistEntry,
} from "./registrationService";

const admin = { role: "admin" };
const now = new Date("2026-12-27T10:00:00Z");

function makeRepo() {
  const periods: RegistrationPeriod[] = [];
  const courses: RegistrationCourse[] = [
    {
      id: "c1",
      departmentId: "d1",
      courseCode: "CS101",
      title: "برمجة 1",
      creditHours: 3,
      academicLevel: 1,
      status: "active",
    },
    {
      id: "c2",
      departmentId: "d1",
      courseCode: "CS201",
      title: "برمجة 2",
      creditHours: 3,
      academicLevel: 2,
      status: "active",
    },
    {
      id: "c3",
      departmentId: "d1",
      courseCode: "CS301",
      title: "قواعد بيانات",
      creditHours: 16,
      academicLevel: 3,
      status: "active",
    },
  ];
  const sections: RegistrationSection[] = [
    {
      id: "s1",
      courseId: "c1",
      termId: "t1",
      sectionCode: "1",
      status: "active",
      capacity: 1,
      scheduleDay: "sunday",
      startTime: "08:00",
      endTime: "10:00",
    },
    {
      id: "s2",
      courseId: "c2",
      termId: "t1",
      sectionCode: "1",
      status: "active",
      capacity: 30,
      scheduleDay: "sunday",
      startTime: "09:00",
      endTime: "11:00",
    },
    {
      id: "s3",
      courseId: "c3",
      termId: "t1",
      sectionCode: "1",
      status: "active",
      capacity: 30,
      scheduleDay: "monday",
      startTime: "08:00",
      endTime: "10:00",
    },
    {
      id: "s0",
      courseId: "c1",
      termId: "t0",
      sectionCode: "1",
      status: "closed",
      capacity: 30,
      scheduleDay: "sunday",
      startTime: "08:00",
      endTime: "10:00",
    },
  ];
  const enrollments: RegistrationEnrollment[] = [];
  const waitlist: WaitlistEntry[] = [];
  const audits: string[] = [];
  const prerequisites: Record<string, string[]> = { c2: ["c1"] };
  const repo: RegistrationRepository = {
    async listPeriods() {
      return [...periods];
    },
    async insertPeriod(p) {
      periods.push({ ...p });
    },
    async updatePeriod(id, patch) {
      const p = periods.find((x) => x.id === id);
      if (p) Object.assign(p, patch);
    },
    async listCourses() {
      return [...courses];
    },
    async listSections() {
      return [...sections];
    },
    async listStudentEnrollments(studentId) {
      return enrollments.filter((e) => e.studentId === studentId);
    },
    async countSectionEnrollments(sectionId) {
      return enrollments.filter((e) => e.sectionId === sectionId && e.status === "enrolled").length;
    },
    async insertEnrollment(e) {
      enrollments.push({ ...e });
    },
    async updateEnrollmentStatus(id, status) {
      const e = enrollments.find((x) => x.id === id);
      if (e) e.status = status;
    },
    async listPrerequisites(courseId) {
      return prerequisites[courseId] ?? [];
    },
    async listWaitlist(sectionId) {
      return waitlist.filter((w) => w.sectionId === sectionId);
    },
    async insertWaitlist(e) {
      waitlist.push({ ...e });
    },
    async updateWaitlistStatus(id, status) {
      const w = waitlist.find((x) => x.id === id);
      if (w) w.status = status;
    },
    async logAudit(entry) {
      audits.push(entry.action);
    },
  };
  return { repo, periods, enrollments, waitlist, audits };
}

async function openPeriod(svc: ReturnType<typeof createRegistrationService>) {
  const period = await svc.createPeriod(
    {
      termId: "t1",
      startsAt: "2026-12-20T00:00:00Z",
      endsAt: "2026-12-30T00:00:00Z",
      addDropStartsAt: "2026-12-27T00:00:00Z",
      addDropEndsAt: "2027-01-03T00:00:00Z",
    },
    admin,
  );
  await svc.openPeriod(period.id, admin);
  return period;
}

describe("registrationService", () => {
  it("creates/opens/closes periods and rejects registration outside the open period", async () => {
    const { repo } = makeRepo();
    const svc = createRegistrationService(repo);
    await expect(
      svc.registerStudent({ studentId: "st1", sectionId: "s1", now }, admin),
    ).rejects.toThrow();
    const period = await openPeriod(svc);
    await svc.closePeriod(period.id, admin);
    await expect(
      svc.registerStudent({ studentId: "st1", sectionId: "s1", now }, admin),
    ).rejects.toThrow();
    await expect(
      svc.createPeriod(
        { termId: "t1", startsAt: "2026-12-20T00:00:00Z", endsAt: "2026-12-30T00:00:00Z" },
        { role: "student", studentId: "st1" },
      ),
    ).rejects.toThrow();
  });

  it("registers successfully and rejects duplicate, prerequisite, conflict, and hours overflow", async () => {
    const { repo, enrollments, audits } = makeRepo();
    const svc = createRegistrationService(repo);
    await openPeriod(svc);
    // غياب المتطلب السابق c1 قبل c2
    await expect(
      svc.registerStudent({ studentId: "st1", sectionId: "s2", now }, admin),
    ).rejects.toThrow();
    const ok = await svc.registerStudent({ studentId: "st1", sectionId: "s1", now }, admin);
    expect(ok.status).toBe("enrolled");
    // تكرار نفس المقرر
    await expect(
      svc.registerStudent({ studentId: "st1", sectionId: "s1", now }, admin),
    ).rejects.toThrow();
    // تعارض مواعيد (s2 الأحد 09-11 مع s1 الأحد 08-10) بعد اجتياز المتطلب
    enrollments.push({ id: "e0", studentId: "st1", sectionId: "s0", status: "completed" });
    await expect(
      svc.registerStudent({ studentId: "st1", sectionId: "s2", now }, admin),
    ).rejects.toThrow();
    // تجاوز الساعات: 3 + 16 > 18
    await expect(
      svc.registerStudent({ studentId: "st1", sectionId: "s3", now }, admin),
    ).rejects.toThrow();
    expect(audits).toContain("registration_enrolled");
  });

  it("waitlists when the section is full and promotes on processing", async () => {
    const { repo, enrollments } = makeRepo();
    const svc = createRegistrationService(repo);
    await openPeriod(svc);
    await svc.registerStudent({ studentId: "st1", sectionId: "s1", now }, admin);
    const waiting = await svc.registerStudent({ studentId: "st2", sectionId: "s1", now }, admin);
    expect(waiting.status).toBe("waitlisted");
    expect((await svc.processWaitlist("s1", admin)).promoted).toBeNull();
    await svc.dropCourse({ studentId: "st1", sectionId: "s1", now }, admin);
    expect((await svc.processWaitlist("s1", admin)).promoted).toBe("st2");
    expect(enrollments.some((e) => e.studentId === "st2" && e.status === "enrolled")).toBe(true);
  });

  it("add/drop only inside the add/drop window, with audit entries", async () => {
    const { repo, audits } = makeRepo();
    const svc = createRegistrationService(repo);
    await openPeriod(svc);
    const beforeAddDrop = new Date("2026-12-21T10:00:00Z");
    await svc.registerStudent({ studentId: "st1", sectionId: "s3", now: beforeAddDrop }, admin);
    await expect(
      svc.dropCourse({ studentId: "st1", sectionId: "s3", now: beforeAddDrop }, admin),
    ).rejects.toThrow();
    await svc.dropCourse({ studentId: "st1", sectionId: "s3", now }, admin);
    const added = await svc.addCourse({ studentId: "st1", sectionId: "s1", now }, admin);
    expect(added.status).toBe("enrolled");
    expect(audits).toContain("registration_dropped");
    expect(audits).toContain("registration_added");
  });

  it("lists available courses with seats and passed/registered flags, filtered", async () => {
    const { repo, enrollments } = makeRepo();
    const svc = createRegistrationService(repo);
    await openPeriod(svc);
    enrollments.push({ id: "e0", studentId: "st1", sectionId: "s0", status: "completed" });
    await svc.registerStudent({ studentId: "st1", sectionId: "s3", now }, admin);
    const all = await svc.listAvailableCourses("st1", "t1");
    expect(all.length).toBe(3);
    expect(all.find((a) => a.course.id === "c1")?.passed).toBe(true);
    expect(all.find((a) => a.course.id === "c3")?.alreadyRegistered).toBe(true);
    expect(all.find((a) => a.course.id === "c1")?.sections[0].vacantSeats).toBe(1);
    expect((await svc.listAvailableCourses("st1", "t1", { academicLevel: 2 })).length).toBe(1);
    expect((await svc.listAvailableCourses("st1", "t1", { query: "قواعد" })).length).toBe(1);
  });

  it("enforces permissions: student only own record, other roles forbidden", async () => {
    const { repo } = makeRepo();
    const svc = createRegistrationService(repo);
    await openPeriod(svc);
    const self = { role: "student", studentId: "st1" };
    const ok = await svc.registerStudent({ studentId: "st1", sectionId: "s1", now }, self);
    expect(ok.status).toBe("enrolled");
    await expect(
      svc.registerStudent({ studentId: "st2", sectionId: "s3", now }, self),
    ).rejects.toThrow();
    await expect(svc.getStudentRegistration("st2", self)).rejects.toThrow();
    await expect(
      svc.registerStudent({ studentId: "st2", sectionId: "s3", now }, { role: "doctor" }),
    ).rejects.toThrow();
    expect((await svc.getStudentRegistration("st1", self)).length).toBe(1);
  });
});

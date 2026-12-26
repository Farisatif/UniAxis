import { describe, expect, it } from "vitest";
import {
  createSectionService,
  type CourseSection,
  type Enrollment,
  type SectionRepository,
} from "./sectionService";

function makeRepo(): SectionRepository {
  const sections: CourseSection[] = [];
  const enrollments: Enrollment[] = [];
  const assignments: Array<{ sectionId: string; instructorId: string; status: string }> = [];
  return {
    async listSections() {
      return [...sections];
    },
    async getSection(id) {
      return sections.find((s) => s.id === id) ?? null;
    },
    async insertSection(s) {
      sections.push({ ...s });
    },
    async updateSection(id, patch) {
      const s = sections.find((x) => x.id === id);
      if (s) Object.assign(s, patch);
    },
    async listEnrollments(sectionId) {
      return enrollments.filter((e) => e.sectionId === sectionId);
    },
    async insertEnrollment(e) {
      enrollments.push({ ...e });
    },
    async updateEnrollment(id, status) {
      const e = enrollments.find((x) => x.id === id);
      if (e) e.status = status;
    },
    async listAssignments(sectionId) {
      return assignments
        .filter((a) => a.sectionId === sectionId)
        .map((a) => ({ instructorId: a.instructorId, status: a.status }));
    },
    async insertAssignment(sectionId, instructorId) {
      assignments.push({ sectionId, instructorId, status: "active" });
    },
    async listInstructorSections(instructorId) {
      return assignments
        .filter((a) => a.instructorId === instructorId && a.status === "active")
        .map((a) => a.sectionId);
    },
  };
}

const base = { courseId: "c1", termId: "t1", sectionCode: "A", capacity: 2 };

describe("sectionService", () => {
  it("creates a section and rejects duplicate code for same course+term", async () => {
    const svc = createSectionService(makeRepo());
    const section = await svc.createSection(base);
    expect(section.status).toBe("planned");
    await expect(svc.createSection(base)).rejects.toThrow();
  });

  it("enrolls, rejects duplicate and full section, withdraws by status", async () => {
    const svc = createSectionService(makeRepo());
    const section = await svc.createSection(base);
    await svc.enrollStudent(section.id, "s1");
    await expect(svc.enrollStudent(section.id, "s1")).rejects.toThrow();
    await svc.enrollStudent(section.id, "s2");
    await expect(svc.enrollStudent(section.id, "s3")).rejects.toThrow();
    await svc.withdrawStudent(section.id, "s1");
    expect((await svc.listSectionStudents(section.id)).length).toBe(1);
    await svc.enrollStudent(section.id, "s3");
    expect((await svc.listSectionStudents(section.id)).length).toBe(2);
  });

  it("rejects enrollment in cancelled section and edits to it", async () => {
    const svc = createSectionService(makeRepo());
    const section = await svc.createSection(base);
    await svc.updateSection(section.id, { status: "cancelled" });
    await expect(svc.enrollStudent(section.id, "s1")).rejects.toThrow();
    await expect(svc.updateSection(section.id, { capacity: 5 })).rejects.toThrow();
  });

  it("assigns instructor once and lists instructor sections", async () => {
    const svc = createSectionService(makeRepo());
    const section = await svc.createSection(base);
    await svc.assignInstructor(section.id, "i1");
    await expect(svc.assignInstructor(section.id, "i1")).rejects.toThrow();
    expect((await svc.listInstructorSections("i1")).length).toBe(1);
  });

  it("searches sections by course/term/status", async () => {
    const svc = createSectionService(makeRepo());
    await svc.createSection(base);
    await svc.createSection({ ...base, sectionCode: "B" });
    expect((await svc.searchSections({ courseId: "c1" })).length).toBe(2);
    expect((await svc.searchSections({ status: "active" })).length).toBe(0);
  });

  it("prevents same course in two sections, capacity shrink, and reports seats", async () => {
    const svc = createSectionService(makeRepo());
    const a = await svc.createSection(base);
    const b = await svc.createSection({ ...base, sectionCode: "B" });
    await svc.enrollStudent(a.id, "s1");
    await expect(svc.enrollStudent(b.id, "s1")).rejects.toThrow();
    await svc.enrollStudent(a.id, "s2");
    await expect(svc.updateSection(a.id, { capacity: 1 })).rejects.toThrow();
    expect(await svc.remainingSeats(a.id)).toBe(0);
    expect((await svc.listStudentCoursesInTerm("s1", "t1")).length).toBe(1);
  });

  it("enforces eligibility, prerequisites, conflict, course/term status, lock", async () => {
    const svc = createSectionService(makeRepo());
    await expect(svc.createSection({ ...base, courseStatus: "suspended" })).rejects.toThrow();
    await expect(svc.createSection({ ...base, termStatus: "closed" })).rejects.toThrow();
    const section = await svc.createSection(base);
    await expect(
      svc.enrollStudent(section.id, "s1", { studentAcademicStatus: "suspended" }),
    ).rejects.toThrow();
    await expect(
      svc.enrollStudent(section.id, "s1", {
        studentDepartmentId: "d1",
        courseDepartmentId: "d2",
      }),
    ).rejects.toThrow();
    await expect(
      svc.enrollStudent(section.id, "s1", { studentLevel: 1, courseLevel: 3 }),
    ).rejects.toThrow();
    await expect(
      svc.enrollStudent(section.id, "s1", { prerequisitesMet: false }),
    ).rejects.toThrow();
    await expect(
      svc.enrollStudent(section.id, "s1", { conflictingCourseName: "رياضيات" }),
    ).rejects.toThrow();
    await svc.enrollStudent(section.id, "s1", { actorId: "admin" });
    await expect(
      svc.withdrawStudent(section.id, "s1", { registrationLocked: true }),
    ).rejects.toThrow();
    await svc.withdrawStudent(section.id, "s1", {
      registrationLocked: true,
      approvalRef: "APR-1",
      reason: "طلب الطالب",
      actorId: "admin",
    });
    expect((await svc.listSectionStudents(section.id)).length).toBe(0);
  });
});

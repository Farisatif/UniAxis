import { describe, expect, it } from "vitest";
import {
  createSectionAdminService,
  type SectionAdmin,
  type SectionAdminRepository,
  type SectionEnrollment,
} from "./sectionAdmin";

interface TestRepo extends SectionAdminRepository {
  enrollments: SectionEnrollment[];
  movements: { studentId: string; fromSectionId: string; toSectionId: string }[];
  enroll(studentId: string, sectionId: string): void;
}

function makeRepo(): TestRepo {
  const sections: SectionAdmin[] = [];
  const enrollments: SectionEnrollment[] = [];
  const movements: TestRepo["movements"] = [];
  let seq = 0;
  return {
    enrollments,
    movements,
    enroll(studentId, sectionId) {
      seq += 1;
      enrollments.push({ id: `e${seq}`, studentId, sectionId, status: "enrolled" });
    },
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
    async deleteSection(id) {
      const i = sections.findIndex((x) => x.id === id);
      if (i >= 0) sections.splice(i, 1);
    },
    async countEnrollments(sectionId) {
      return enrollments.filter((e) => e.sectionId === sectionId && e.status === "enrolled").length;
    },
    async listSectionEnrollments(sectionId) {
      return enrollments.filter((e) => e.sectionId === sectionId);
    },
    async listStudentEnrollments(studentId) {
      return enrollments.filter((e) => e.studentId === studentId);
    },
    async updateEnrollmentSection(enrollmentId, sectionId) {
      const e = enrollments.find((x) => x.id === enrollmentId);
      if (e) e.sectionId = sectionId;
    },
    async logMovement(entry) {
      movements.push({ ...entry });
    },
  };
}

const base = {
  courseId: "c1",
  termId: "t1",
  sectionCode: "A",
  capacity: 30,
  roomId: "r1",
  scheduleDay: "sunday",
  startTime: "08:00",
  endTime: "10:00",
};

describe("sectionAdminService", () => {
  it("creates, lists per course, edits, deletes empty section", async () => {
    const repo = makeRepo();
    const svc = createSectionAdminService(repo);
    const section = await svc.createSection(base, "admin");
    expect((await svc.listCourseSections("c1")).length).toBe(1);
    const updated = await svc.updateSection(section.id, { capacity: 25 }, "admin");
    expect(updated.capacity).toBe(25);
    await svc.deleteSection(section.id, "admin");
    expect((await svc.listCourseSections("c1")).length).toBe(0);
  });

  it("rejects duplicate code, room/time conflict, and non-admin role", async () => {
    const repo = makeRepo();
    const svc = createSectionAdminService(repo);
    await svc.createSection(base, "admin");
    await expect(svc.createSection(base, "admin")).rejects.toThrow();
    await expect(
      svc.createSection(
        { ...base, sectionCode: "B", startTime: "09:00", endTime: "11:00" },
        "admin",
      ),
    ).rejects.toThrow();
    await expect(
      svc.createSection(
        { ...base, sectionCode: "C", roomId: "r2", startTime: "09:00", endTime: "11:00" },
        "admin",
      ),
    ).resolves.toBeDefined();
    await expect(svc.createSection({ ...base, sectionCode: "D" }, "student")).rejects.toThrow();
  });

  it("rejects deleting a section with enrolled students", async () => {
    const repo = makeRepo();
    const svc = createSectionAdminService(repo);
    const section = await svc.createSection(base, "admin");
    repo.enroll("st1", section.id);
    repo.enroll("st2", section.id);
    await expect(svc.deleteSection(section.id, "admin")).rejects.toThrow();
  });

  it("opens/closes/merges sections and reports vacant seats", async () => {
    const repo = makeRepo();
    const svc = createSectionAdminService(repo);
    const a = await svc.createSection(base, "admin");
    const b = await svc.createSection({ ...base, sectionCode: "B", roomId: "r2" }, "admin");
    expect((await svc.openRegistration(a.id, "admin")).status).toBe("active");
    expect(await svc.vacantSeats(a.id)).toBe(30);
    const merged = await svc.mergeSections(b.id, a.id, "admin");
    expect(merged.source.status).toBe("closed");
    expect((await svc.closeSection(a.id, "admin")).status).toBe("closed");
  });

  it("auto-numbers sections, validates type, and links the assigned doctor", async () => {
    const repo = makeRepo();
    const svc = createSectionAdminService(repo);
    const first = await svc.createSection(
      { courseId: "c1", termId: "t1", sectionType: "lab" },
      "admin",
    );
    const second = await svc.createSection({ courseId: "c1", termId: "t1" }, "admin");
    expect(first.sectionCode).toBe("1");
    expect(first.sectionType).toBe("lab");
    expect(second.sectionCode).toBe("2");
    expect(second.sectionType).toBe("theoretical");
    await expect(
      svc.createSection({ courseId: "c1", termId: "t1", sectionType: "online" }, "admin"),
    ).rejects.toThrow();
    const linked = await svc.assignDoctor(first.id, "doc1", "supervisor");
    expect(linked.doctorId).toBe("doc1");
  });

  it("lists enrolled students and transfers with capacity/conflict checks and logging", async () => {
    const repo = makeRepo();
    const svc = createSectionAdminService(repo);
    const source = await svc.createSection(base, "admin");
    const target = await svc.createSection(
      { ...base, sectionCode: "B", roomId: "r2", startTime: "10:00", endTime: "12:00" },
      "admin",
    );
    repo.enroll("st1", source.id);
    expect((await svc.listEnrolledStudents(source.id)).length).toBe(1);
    const moved = await svc.transferStudent(
      { studentId: "st1", fromSectionId: source.id, toSectionId: target.id },
      "admin",
    );
    expect(moved.sectionId).toBe(target.id);
    expect(repo.movements).toEqual([
      { studentId: "st1", fromSectionId: source.id, toSectionId: target.id },
    ]);
    expect((await svc.listEnrolledStudents(source.id)).length).toBe(0);
    expect((await svc.listEnrolledStudents(target.id)).length).toBe(1);
  });

  it("rejects transfer into a full section and on student time conflict", async () => {
    const repo = makeRepo();
    const svc = createSectionAdminService(repo);
    const source = await svc.createSection(base, "admin");
    const full = await svc.createSection(
      {
        ...base,
        sectionCode: "B",
        roomId: "r2",
        capacity: 1,
        startTime: "10:00",
        endTime: "12:00",
      },
      "admin",
    );
    const clash = await svc.createSection(
      { ...base, sectionCode: "C", roomId: "r3", courseId: "c2" },
      "admin",
    );
    const overlapping = await svc.createSection(
      { ...base, sectionCode: "D", roomId: "r4", startTime: "09:00", endTime: "11:00" },
      "admin",
    );
    repo.enroll("st1", source.id);
    repo.enroll("st2", full.id);
    repo.enroll("st1", clash.id);
    await expect(
      svc.transferStudent(
        { studentId: "st1", fromSectionId: source.id, toSectionId: full.id },
        "admin",
      ),
    ).rejects.toThrow();
    await expect(
      svc.transferStudent(
        { studentId: "st1", fromSectionId: source.id, toSectionId: overlapping.id },
        "admin",
      ),
    ).rejects.toThrow();
    expect(repo.movements.length).toBe(0);
  });

  it("searches/filters sections, aggregates details, and checks merge capacity", async () => {
    const repo = makeRepo();
    const svc = createSectionAdminService(repo);
    const a = await svc.createSection({ ...base, sectionType: "lab" }, "admin");
    const b = await svc.createSection(
      { ...base, sectionCode: "B", roomId: "r2", capacity: 1 },
      "admin",
    );
    repo.enroll("st1", a.id);
    repo.enroll("st2", a.id);
    repo.enroll("st3", b.id);
    expect((await svc.searchSections({ sectionType: "lab" })).length).toBe(1);
    expect((await svc.searchSections({ termId: "t1", query: "B" })).length).toBe(1);
    const details = await svc.getSectionDetails(a.id);
    expect(details.enrolledCount).toBe(2);
    expect(details.vacantSeats).toBe(28);
    await expect(svc.mergeSections(a.id, b.id, "admin")).rejects.toThrow();
  });
});

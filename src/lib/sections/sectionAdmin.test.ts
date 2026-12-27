import { describe, expect, it } from "vitest";
import {
  createSectionAdminService,
  type SectionAdmin,
  type SectionAdminRepository,
} from "./sectionAdmin";

function makeRepo(): SectionAdminRepository {
  const sections: SectionAdmin[] = [];
  const enrollments: Record<string, number> = {};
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
    async deleteSection(id) {
      const i = sections.findIndex((x) => x.id === id);
      if (i >= 0) sections.splice(i, 1);
    },
    async countEnrollments(sectionId) {
      return enrollments[sectionId] ?? 0;
    },
    _enroll: (id: string, n: number) => {
      enrollments[id] = n;
    },
  } as SectionAdminRepository & { _enroll(id: string, n: number): void };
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
    repo._enroll(section.id, 2);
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
});

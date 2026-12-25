import { describe, expect, it } from "vitest";
import { createTermService, type AcademicTerm, type TermRepository } from "./termService";

function makeRepo(): TermRepository & { terms: AcademicTerm[]; audits: string[] } {
  const terms: AcademicTerm[] = [];
  const audits: string[] = [];
  return {
    terms,
    audits,
    async listTerms() {
      return [...terms];
    },
    async getTermById(id) {
      return terms.find((t) => t.id === id) ?? null;
    },
    async insertTerm(term) {
      terms.push({ ...term });
    },
    async updateTerm(id, patch) {
      const term = terms.find((t) => t.id === id);
      if (term) Object.assign(term, patch);
    },
    async countOpenAttendanceSessions() {
      return 2;
    },
    async writeAudit(entry) {
      audits.push(entry.action);
    },
  };
}

const first = {
  academicYearId: "y2026",
  name: "الفصل الأول 2026",
  termType: "first" as const,
  startDate: "2026-09-01",
  endDate: "2026-12-31",
  registrationStart: "2026-09-01",
  registrationEnd: "2026-09-15",
  actorId: "admin",
};

describe("termService", () => {
  it("creates a planned term", async () => {
    const svc = createTermService(makeRepo());
    const term = await svc.createTerm(first);
    expect(term.status).toBe("planned");
  });

  it("rejects overlapping dates and duplicate name in the same year", async () => {
    const svc = createTermService(makeRepo());
    await svc.createTerm(first);
    await expect(
      svc.createTerm({ ...first, name: "فصل آخر", startDate: "2026-12-01", endDate: "2027-03-01" }),
    ).rejects.toThrow();
    await expect(
      svc.createTerm({ ...first, startDate: "2027-01-10", endDate: "2027-05-01" }),
    ).rejects.toThrow();
  });

  it("activating a new term closes the previous current term", async () => {
    const repo = makeRepo();
    const svc = createTermService(repo);
    const a = await svc.createTerm(first);
    const b = await svc.createTerm({
      ...first,
      name: "الفصل الثاني 2026",
      termType: "second",
      startDate: "2027-01-10",
      endDate: "2027-05-01",
      registrationStart: "2027-01-10",
      registrationEnd: "2027-01-20",
    });
    await svc.activateTerm(a.id, "admin");
    expect((await svc.getCurrentTerm())?.id).toBe(a.id);
    await svc.activateTerm(b.id, "admin");
    expect((await svc.getCurrentTerm())?.id).toBe(b.id);
    expect(repo.terms.find((t) => t.id === a.id)?.status).toBe("closed");
    expect(repo.audits).toContain("term.activated");
  });

  it("rejects operations and registration outside term dates", async () => {
    const svc = createTermService(makeRepo());
    const term = await svc.createTerm(first);
    await svc.activateTerm(term.id, "admin");
    await expect(svc.assertWithinTerm(term.id, "2027-02-01")).rejects.toThrow();
    await expect(svc.assertWithinTerm(term.id, "2026-10-01", "registration")).rejects.toThrow();
    await expect(svc.assertWithinTerm(term.id, "2026-09-10", "registration")).resolves.toBeTruthy();
  });

  it("active term dates need approval; closed term rejects edits but stays readable", async () => {
    const svc = createTermService(makeRepo());
    const term = await svc.createTerm(first);
    await svc.activateTerm(term.id, "admin");
    await expect(
      svc.updateTermDates(term.id, { endDate: "2027-01-15" }, "admin"),
    ).rejects.toThrow();
    const updated = await svc.updateTermDates(
      term.id,
      { endDate: "2027-01-15" },
      "admin",
      "قرار-12",
    );
    expect(updated.endDate).toBe("2027-01-15");
    const { openAttendanceSessions } = await svc.closeTerm(term.id, "admin");
    expect(openAttendanceSessions).toBe(2);
    await expect(
      svc.updateTermDates(term.id, { endDate: "2027-02-01" }, "admin", "قرار"),
    ).rejects.toThrow();
    await expect(svc.assertWithinTerm(term.id, "2026-10-01")).rejects.toThrow();
    const archived = await svc.archiveTerm(term.id, "admin");
    expect(archived.status).toBe("archived");
    expect((await svc.listTerms("y2026")).length).toBe(1);
  });

  it("rejects reversed registration window on create and on date update", async () => {
    const svc = createTermService(makeRepo());
    await expect(
      svc.createTerm({ ...first, registrationStart: "2026-09-15", registrationEnd: "2026-09-01" }),
    ).rejects.toThrow();
    const term = await svc.createTerm(first);
    await expect(
      svc.updateTermDates(
        term.id,
        { registrationStart: "2026-09-20", registrationEnd: "2026-09-10" },
        "admin",
      ),
    ).rejects.toThrow();
    await expect(
      svc.updateTermDates(term.id, { registrationEnd: "2027-02-01" }, "admin"),
    ).rejects.toThrow();
  });

  it("rejects single-sided registration windows", async () => {
    const svc = createTermService(makeRepo());
    await expect(svc.createTerm({ ...first, registrationEnd: undefined })).rejects.toThrow();
    await expect(svc.createTerm({ ...first, registrationStart: undefined })).rejects.toThrow();
  });
});

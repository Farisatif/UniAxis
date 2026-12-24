import { describe, expect, it } from "vitest";
import { importStudentsLive, type LiveImportRepository } from "./student-import-live";
import type { ImportedStudentRecord } from "./student-import.service";

function makeRepo(): LiveImportRepository & { persisted: ImportedStudentRecord[] } {
  const persisted: ImportedStudentRecord[] = [];
  return {
    persisted,
    async loadReferenceData() {
      return {
        reference: {
          departments: { IT: "IT" },
          majors: { IT: "IT" },
          existingStudentNumbers: ["2026009"],
        },
        departmentIdByCode: { IT: "dept-it" },
      };
    },
    async persistStudent(record) {
      persisted.push(record);
    },
  };
}

const csv = [
  "student_number,full_name,department,major,level,email,phone",
  "2026001,أحمد علي,IT,IT,1,ahmed@example.com,777000001",
  "2026009,سارة محمد,IT,IT,2,sara@example.com,777000002",
  "2026002,,IT,IT,1,,777000003",
].join("\n");

describe("importStudentsLive", () => {
  it("persists only correct rows and rejects duplicate/incomplete with reasons", async () => {
    const repo = makeRepo();
    const report = await importStudentsLive(csv, "admin", repo);
    expect(report.importedCount).toBe(1);
    expect(report.rejectedCount).toBe(2);
    expect(repo.persisted).toHaveLength(1);
    expect(repo.persisted[0].studentNumber).toBe("2026001");
    expect(repo.persisted[0].fullName).toBe("أحمد علي");
    expect(report.errorReportCsv).toContain("2026009");
    expect(report.summaryByCategory.DUPLICATE_STUDENT_NUMBER).toBe(1);
    expect(report.summaryByCategory.MISSING_REQUIRED_FIELD).toBe(1);
  });

  it("structural error persists nothing", async () => {
    const repo = makeRepo();
    const report = await importStudentsLive("a,b,c\n1,2,3", "admin", repo);
    expect(report.status).toBe("ABORTED_STRUCTURAL_ERROR");
    expect(repo.persisted).toHaveLength(0);
  });
});

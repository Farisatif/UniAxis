import { describe, expect, it } from "vitest";
import {
  previewImportValidation,
  validateImportCsv,
  type ValidationReferenceData,
} from "./data-validation.service";

const refData: ValidationReferenceData = {
  departments: {
    CS: "CS",
    "علوم الحاسوب": "CS",
    IT: "IT",
    "تقنية المعلومات": "IT",
  },
  majors: {
    SE: "SE",
    "هندسة البرمجيات": "SE",
    CYB: "CYB",
  },
  levels: [1, 2, 3, 4],
};

describe("data-validation.service", () => {
  it("accepts valid student records and produces identical counts in preview and commit modes", () => {
    const csv = [
      "\uFEFFstudent_number,full_name,department,major,level,enrollment_status,email,phone,enrollment_date",
      "20260001,أحمد محمد علي,علوم الحاسوب,هندسة البرمجيات,2,نشط,ahmed@uniaxis.edu,+967770000001,2026-09-01",
      "20260002,سارة خالد حسن,IT,CYB,3,منتظم,sara@uniaxis.edu,770000002,2026-09-02",
    ].join("\n");

    const preview = previewImportValidation(csv, "student", refData);
    const commit = validateImportCsv(csv, "student", refData, "COMMIT");

    expect(preview.mode).toBe("PREVIEW");
    expect(preview.persistedCount).toBe(0);
    expect(preview.totalRows).toBe(2);
    expect(preview.validCount).toBe(2);
    expect(preview.invalidCount).toBe(0);

    expect(commit.totalRows).toBe(preview.totalRows);
    expect(commit.validCount).toBe(preview.validCount);
    expect(commit.invalidCount).toBe(preview.invalidCount);
  });

  it("rejects missing required fields, bad formats, missing references, and unknown restricted values", () => {
    const csv = [
      "student_number,full_name,department,major,level,enrollment_status,email,phone,enrollment_date",
      ",طالب بدون رقم,CS,SE,1,نشط,a@uniaxis.edu,770000003,2026-09-01",
      "bad!,خالد عمر,UNKNOWN_DEPT,UNKNOWN_MAJOR,9,حالة غريبة,not-an-email,abc,2026-13-45",
    ].join("\n");

    const report = previewImportValidation(csv, "student", refData);

    expect(report.validCount).toBe(0);
    expect(report.invalidCount).toBe(2);
    expect(report.summaryByCategory.MISSING_REQUIRED_FIELD).toBe(1);
    expect(report.summaryByCategory.INVALID_FORMAT).toBe(4);
    expect(report.summaryByCategory.MISSING_REFERENCE).toBe(2);
    expect(report.summaryByCategory.UNKNOWN_VALUE).toBe(2);
    expect(report.errorReportCsv).toContain("fix_guidance");
    expect(report.errorReportCsv).toContain("UNKNOWN_DEPT");
    expect(report.errorReportCsv).toContain("UNKNOWN_MAJOR");
  });

  it("validates faculty records including academic degree and employee number format", () => {
    const csv = [
      "employee_number,full_name,department,academic_degree,email,phone,hire_date",
      "FAC-101,د. محمد عبدالله,علوم الحاسوب,أستاذ مساعد,moh@uniaxis.edu,771111111,2024-01-15",
      "FAC-102,د. سلمى علي,IT,درجة وهمية,salma@uniaxis.edu,772222222,2024-02-01",
    ].join("\n");

    const report = previewImportValidation(csv, "faculty", refData);

    expect(report.totalRows).toBe(2);
    expect(report.validCount).toBe(1);
    expect(report.invalidCount).toBe(1);
    expect(report.summaryByCategory.UNKNOWN_VALUE).toBe(1);
    expect(report.issues[0].field).toBe("academic_degree");
    expect(report.issues[0].invalidValue).toBe("درجة وهمية");
  });
});

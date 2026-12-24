import { describe, expect, it } from "vitest";
import { validateBeforeImportLive } from "./data-validation-live";
import type { ValidationReferenceData } from "./data-validation.service";

const dbReferenceFixture: ValidationReferenceData = {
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

describe("data-validation-live (Preview vs Commit parity proof)", () => {
  it("produces identical counts between PREVIEW and COMMIT and rejects every invalid row", async () => {
    const csvWithMixedRows = [
      "student_number,full_name,department,major,level,enrollment_status,email,phone,enrollment_date",
      "20261001,أحمد محمد علي,علوم الحاسوب,هندسة البرمجيات,2,نشط,ahmed@uniaxis.edu,+967770000001,2026-09-01",
      ",طالب بدون رقم,CS,SE,1,نشط,missing@uniaxis.edu,770000002,2026-09-01",
      "20261003,خالد عمر,قسم_وهمي,تخصص_وهمي,9,حالة_غير_معرفة,bad-email,123,2026-13-45",
      "20261004,سارة علي حسن,IT,CYB,3,منتظم,sara@uniaxis.edu,770000004,2026-09-02",
    ].join("\n");

    const preview = await validateBeforeImportLive(
      csvWithMixedRows,
      "student",
      "PREVIEW",
      dbReferenceFixture,
    );
    const commit = await validateBeforeImportLive(
      csvWithMixedRows,
      "student",
      "COMMIT",
      dbReferenceFixture,
    );

    // 1. المعاينة = الاستيراد الفعلي بالأرقام نفسها للملف ذاته
    expect(preview.totalRows).toBe(4);
    expect(commit.totalRows).toBe(preview.totalRows);
    expect(commit.validCount).toBe(preview.validCount);
    expect(commit.invalidCount).toBe(preview.invalidCount);
    expect(commit.summaryByCategory).toEqual(preview.summaryByCategory);

    // 2. لا يصل أي سجل خاطئ لقائمة السجلات الصالحة للحفظ
    expect(commit.validCount).toBe(2);
    expect(commit.invalidCount).toBe(2);
    expect(commit.validRecords.map((r) => r.identifier)).toEqual(["20261001", "20261004"]);
    expect(preview.persistedCount).toBe(0);

    // 3. تقرير الأخطاء يحتوي الصف والقيمة المخالفة وإرشاد التصحيح
    expect(commit.errorReportCsv).toContain("MISSING_REQUIRED_FIELD");
    expect(commit.errorReportCsv).toContain("MISSING_REFERENCE");
    expect(commit.errorReportCsv).toContain("قسم_وهمي");
    expect(commit.errorReportCsv).toContain("تخصص_وهمي");
    expect(commit.errorReportCsv).toContain("fix_guidance");
  });
});

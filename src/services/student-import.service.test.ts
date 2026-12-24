import { describe, expect, it } from "vitest";
import { importStudentsFromCsv, type StudentImportReferenceData } from "./student-import.service";

const referenceData: StudentImportReferenceData = {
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
    "الأمن السيبراني": "CYB",
  },
  existingStudentNumbers: ["20260001"],
};

describe("importStudentsFromCsv", () => {
  it("imports valid Arabic UTF-8 rows and creates initial accounts linked to department/major/level", () => {
    const csv = [
      "\uFEFFstudent_number,full_name,department,major,level,email,phone",
      "20260010,أحمد محمد علي,علوم الحاسوب,هندسة البرمجيات,2,ahmed@uniaxis.edu,770000001",
      "20260011,سارة خالد حسن,IT,CYB,3,sara@uniaxis.edu,770000002",
    ].join("\n");

    const report = importStudentsFromCsv(csv, referenceData);

    expect(report.status).toBe("COMPLETED");
    expect(report.totalRows).toBe(2);
    expect(report.importedCount).toBe(2);
    expect(report.rejectedCount).toBe(0);
    expect(report.importedStudents[0].fullName).toBe("أحمد محمد علي");
    expect(report.importedStudents[0].departmentCode).toBe("CS");
    expect(report.importedStudents[0].majorCode).toBe("SE");
    expect(report.importedStudents[0].level).toBe(2);
    expect(report.importedStudents[0].mustChangePassword).toBe(true);
  });

  it("rejects duplicate student numbers and invalid rows while keeping valid ones", () => {
    const csv = [
      "student_number,full_name,department,major,level,email,phone",
      "20260001,طالب مكرر,CS,SE,1,dup@uniaxis.edu,770000003",
      "20260020,,CS,SE,1,missing@uniaxis.edu,770000004",
      "20260021,خالد عمر,CS,SE,15,badlevel@uniaxis.edu,770000005",
      "20260022,منى سعيد,UNKNOWN,SE,2,baddept@uniaxis.edu,770000006",
      "20260023,يوسف ناصر,CS,SE,2,bademail,770000007",
      "20260024,ريم عبد الله,علوم الحاسوب,هندسة البرمجيات,4,reem@uniaxis.edu,770000008",
    ].join("\n");

    const report = importStudentsFromCsv(csv, referenceData);

    expect(report.status).toBe("COMPLETED");
    expect(report.importedCount).toBe(1);
    expect(report.rejectedCount).toBe(5);
    expect(report.summaryByCategory.DUPLICATE_STUDENT_NUMBER).toBe(1);
    expect(report.summaryByCategory.MISSING_REQUIRED_FIELD).toBe(1);
    expect(report.summaryByCategory.INVALID_LEVEL).toBe(1);
    expect(report.summaryByCategory.INVALID_DEPARTMENT_OR_MAJOR).toBe(1);
    expect(report.summaryByCategory.INVALID_EMAIL).toBe(1);
    expect(report.errorReportCsv).toContain("20260001");
    expect(report.errorReportCsv).toContain("error_reason");
  });

  it("aborts the whole import when required columns are missing", () => {
    const csv = ["student_number,full_name", "20260099,أحمد علي"].join("\n");

    const report = importStudentsFromCsv(csv, referenceData);

    expect(report.status).toBe("ABORTED_STRUCTURAL_ERROR");
    expect(report.importedCount).toBe(0);
    expect(report.summaryByCategory.STRUCTURAL_ERROR).toBe(1);
  });
});

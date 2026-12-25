import { describe, expect, it } from "vitest";
import {
  checkDuplicatesForImport,
  compareRecords,
  resolveDuplicateGroup,
  scanExistingDuplicates,
  type DuplicateRecordCandidate,
} from "./duplicate-detection.service";

const existingStudents: DuplicateRecordCandidate[] = [
  {
    id: "db-1",
    entityType: "student",
    identifier: "2026001",
    fullName: "أحمد محمد علي",
    dateOfBirth: "2004-05-10",
    email: "ahmed@uni.edu",
    phone: "777123456",
    related: {
      attendanceIds: ["att-1"],
      gradeIds: ["grd-1"],
      requestIds: ["req-1"],
    },
  },
  {
    id: "db-2",
    entityType: "student",
    identifier: "2026002",
    fullName: "سالم عبدالله حسن",
    dateOfBirth: "2003-08-20",
    email: "salem@uni.edu",
    phone: "777987654",
    related: {
      attendanceIds: ["att-2"],
      gradeIds: ["grd-2"],
    },
  },
];

describe("duplicate-detection.service", () => {
  it("detects confirmed duplicate on exact identifier match", () => {
    const incoming: DuplicateRecordCandidate = {
      id: "in-1",
      entityType: "student",
      identifier: "2026001",
      fullName: "أحمد م. علي",
    };

    const match = compareRecords(incoming, existingStudents[0]);
    expect(match?.confidence).toBe("confirmed");
    expect(match?.reason).toBe("exact_id");
  });

  it("detects suspected duplicate on full name + date of birth", () => {
    const incoming: DuplicateRecordCandidate = {
      id: "in-2",
      entityType: "student",
      identifier: "2026999",
      fullName: "أحمد محمد علي",
      dateOfBirth: "2004-05-10",
    };

    const match = compareRecords(incoming, existingStudents[0]);
    expect(match?.confidence).toBe("suspected");
    expect(match?.reason).toBe("name_and_dob");
  });

  it("detects suspected duplicate on email or phone with name variation", () => {
    const byEmail = compareRecords(
      {
        id: "in-3",
        entityType: "student",
        identifier: "2026888",
        fullName: "أحمد علي",
        email: "ahmed@uni.edu",
      },
      existingStudents[0],
    );
    expect(byEmail?.confidence).toBe("suspected");
    expect(byEmail?.reason).toBe("email_with_name_variation");

    const byPhone = compareRecords(
      {
        id: "in-4",
        entityType: "student",
        identifier: "2026777",
        fullName: "أحمد محمد",
        phone: "777-123-456",
      },
      existingStudents[0],
    );
    expect(byPhone?.confidence).toBe("suspected");
    expect(byPhone?.reason).toBe("phone_with_name_variation");
  });

  it("does NOT flag similar name alone as duplicate", () => {
    const match = compareRecords(
      {
        id: "in-5",
        entityType: "student",
        identifier: "2026555",
        fullName: "أحمد محمد علي",
        dateOfBirth: "2005-01-01",
        email: "other@uni.edu",
        phone: "770000000",
      },
      existingStudents[0],
    );
    expect(match).toBeNull();
  });

  it("blocks confirmed duplicates and flags suspected ones during import (including within same file)", () => {
    const incomingRows: DuplicateRecordCandidate[] = [
      // مؤكد ضد قاعدة البيانات
      {
        id: "csv-1",
        entityType: "student",
        identifier: "2026001",
        fullName: "أحمد محمد علي",
      },
      // مشتبه ضد قاعدة البيانات (نفس البريد)
      {
        id: "csv-2",
        entityType: "student",
        identifier: "2026100",
        fullName: "سالم حسن",
        email: "salem@uni.edu",
      },
      // سجل جديد نظيف
      {
        id: "csv-3",
        entityType: "student",
        identifier: "2026200",
        fullName: "محمد ناصر",
      },
      // مؤكد ضد الصف السابق في نفس الملف
      {
        id: "csv-4",
        entityType: "student",
        identifier: "2026200",
        fullName: "محمد ناصر مكرر",
      },
    ];

    const result = checkDuplicatesForImport(incomingRows, existingStudents);
    expect(result.blockedConfirmed).toHaveLength(2);
    expect(result.flaggedSuspected).toHaveLength(1);
    expect(result.allowedToImport.map((r) => r.id)).toEqual(["csv-2", "csv-3"]);
  });

  it("scans existing records into side-by-side duplicate groups", () => {
    const records: DuplicateRecordCandidate[] = [
      ...existingStudents,
      {
        id: "db-3",
        entityType: "student",
        identifier: "2026003",
        fullName: "سالم حسن",
        email: "salem@uni.edu",
      },
    ];

    const groups = scanExistingDuplicates(records);
    expect(groups).toHaveLength(1);
    expect(groups[0].records.map((r) => r.id)).toEqual(["db-2", "db-3"]);
    expect(groups[0].confidence).toBe("suspected");
  });

  it("merges related records safely and records an audit log entry with operator identity", () => {
    const recordsById: Record<string, DuplicateRecordCandidate> = {
      "db-1": existingStudents[0],
      "db-dup": {
        id: "db-dup",
        entityType: "student",
        identifier: "2026099",
        fullName: "أحمد محمد علي",
        dateOfBirth: "2004-05-10",
        related: {
          attendanceIds: ["att-9"],
          gradeIds: ["grd-9"],
          requestIds: ["req-9"],
        },
      },
    };

    const res = resolveDuplicateGroup(recordsById, {
      groupId: "DUP-0001",
      action: "merge",
      primaryRecordId: "db-1",
      secondaryRecordIds: ["db-dup"],
      decidedBy: "Dragon",
      notes: "تأكيد دمج السجل المكرر",
    });

    expect(res.primaryRecord.related?.attendanceIds).toEqual(["att-1", "att-9"]);
    expect(res.primaryRecord.related?.gradeIds).toEqual(["grd-1", "grd-9"]);
    expect(res.primaryRecord.related?.requestIds).toEqual(["req-1", "req-9"]);
    expect(res.auditEntry.decidedBy).toBe("Dragon");
    expect(res.auditEntry.action).toBe("merge");
    expect(res.auditEntry.affectedRecordIds).toEqual(["db-1", "db-dup"]);
  });
});

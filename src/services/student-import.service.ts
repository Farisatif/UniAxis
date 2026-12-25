import {
  checkDuplicatesForImport,
  type DuplicateMatch,
  type DuplicateRecordCandidate,
} from "./duplicate-detection.service";

export interface StudentImportRow {
  rowNumber: number;
  studentNumber: string;
  fullName: string;
  department: string;
  major: string;
  level: string;
  email: string;
  phone: string;
}

export interface ImportedStudentRecord {
  id: string;
  studentNumber: string;
  fullName: string;
  departmentCode: string;
  majorCode: string;
  level: number;
  email: string;
  phone: string;
  initialPassword: string;
  mustChangePassword: true;
  importedAt: string;
}

export type ImportErrorCategory =
  | "STRUCTURAL_ERROR"
  | "MISSING_REQUIRED_FIELD"
  | "INVALID_LEVEL"
  | "INVALID_DEPARTMENT_OR_MAJOR"
  | "INVALID_EMAIL"
  | "DUPLICATE_STUDENT_NUMBER";

export interface StudentImportRowError {
  rowNumber: number;
  studentNumber: string;
  category: ImportErrorCategory;
  reason: string;
  rawRow: Record<string, string>;
}

export interface StudentImportReport {
  status: "COMPLETED" | "ABORTED_STRUCTURAL_ERROR";
  totalRows: number;
  importedCount: number;
  rejectedCount: number;
  summaryByCategory: Record<ImportErrorCategory, number>;
  importedStudents: ImportedStudentRecord[];
  errors: StudentImportRowError[];
  errorReportCsv: string;
  suspectedDuplicates?: DuplicateMatch[];
}

export interface StudentImportReferenceData {
  departments: Record<string, string>;
  majors: Record<string, string>;
  existingStudentNumbers?: string[];
  initialPasswordPrefix?: string;
}

export const REQUIRED_IMPORT_HEADERS = [
  "student_number",
  "full_name",
  "department",
  "major",
  "level",
  "email",
  "phone",
] as const;

const HEADER_ALIASES: Record<string, (typeof REQUIRED_IMPORT_HEADERS)[number]> = {
  student_number: "student_number",
  "الرقم الجامعي": "student_number",
  full_name: "full_name",
  "الاسم الكامل": "full_name",
  department: "department",
  القسم: "department",
  major: "major",
  التخصص: "major",
  level: "level",
  "المستوى الدراسي": "level",
  المستوى: "level",
  email: "email",
  "البريد الإلكتروني": "email",
  phone: "phone",
  الهاتف: "phone",
  "بيانات التواصل": "phone",
};

function stripBom(input: string): string {
  return input.replace(/^\uFEFF/, "");
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }

  result.push(current.trim());
  return result;
}

function escapeCsvCell(value: string): string {
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function buildEmptySummary(): Record<ImportErrorCategory, number> {
  return {
    STRUCTURAL_ERROR: 0,
    MISSING_REQUIRED_FIELD: 0,
    INVALID_LEVEL: 0,
    INVALID_DEPARTMENT_OR_MAJOR: 0,
    INVALID_EMAIL: 0,
    DUPLICATE_STUDENT_NUMBER: 0,
  };
}

export function generateErrorReportCsv(errors: StudentImportRowError[]): string {
  const headers = [...REQUIRED_IMPORT_HEADERS, "row_number", "error_category", "error_reason"];
  const lines = [headers.join(",")];

  for (const err of errors) {
    const cells = [
      err.rawRow.student_number ?? "",
      err.rawRow.full_name ?? "",
      err.rawRow.department ?? "",
      err.rawRow.major ?? "",
      err.rawRow.level ?? "",
      err.rawRow.email ?? "",
      err.rawRow.phone ?? "",
      String(err.rowNumber),
      err.category,
      err.reason,
    ].map(escapeCsvCell);
    lines.push(cells.join(","));
  }

  return `\uFEFF${lines.join("\n")}`;
}

export function importStudentsFromCsv(
  rawCsv: string,
  ref: StudentImportReferenceData,
): StudentImportReport {
  const cleaned = stripBom(rawCsv).trim();
  const summaryByCategory = buildEmptySummary();

  if (!cleaned) {
    summaryByCategory.STRUCTURAL_ERROR = 1;
    const errors: StudentImportRowError[] = [
      {
        rowNumber: 1,
        studentNumber: "",
        category: "STRUCTURAL_ERROR",
        reason: "الملف فارغ ولا يحتوي على ترويسة الأعمدة الإلزامية.",
        rawRow: {},
      },
    ];
    return {
      status: "ABORTED_STRUCTURAL_ERROR",
      totalRows: 0,
      importedCount: 0,
      rejectedCount: 1,
      summaryByCategory,
      importedStudents: [],
      errors,
      errorReportCsv: generateErrorReportCsv(errors),
    };
  }

  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const rawHeaders = parseCsvLine(lines[0]).map((h) => h.trim());
  const normalizedHeaders = rawHeaders.map(
    (h) => HEADER_ALIASES[h] ?? HEADER_ALIASES[h.toLowerCase()],
  );

  const missingHeaders = REQUIRED_IMPORT_HEADERS.filter((req) => !normalizedHeaders.includes(req));

  if (missingHeaders.length > 0) {
    summaryByCategory.STRUCTURAL_ERROR = 1;
    const errors: StudentImportRowError[] = [
      {
        rowNumber: 1,
        studentNumber: "",
        category: "STRUCTURAL_ERROR",
        reason: `خطأ بنيوي: الأعمدة الإلزامية مفقودة: ${missingHeaders.join(", ")}`,
        rawRow: {},
      },
    ];
    return {
      status: "ABORTED_STRUCTURAL_ERROR",
      totalRows: 0,
      importedCount: 0,
      rejectedCount: 1,
      summaryByCategory,
      importedStudents: [],
      errors,
      errorReportCsv: generateErrorReportCsv(errors),
    };
  }

  const knownStudentNumbers = new Set(
    (ref.existingStudentNumbers ?? []).map((n) => n.trim().toUpperCase()),
  );
  const passwordPrefix = ref.initialPasswordPrefix ?? "UniAxis@";
  const importedStudents: ImportedStudentRecord[] = [];
  const errors: StudentImportRowError[] = [];
  const suspectedDuplicates: DuplicateMatch[] = [];
  const duplicatePool: DuplicateRecordCandidate[] = (ref.existingStudentNumbers ?? []).map(
    (num) => ({
      id: `existing_${num.trim().toUpperCase()}`,
      entityType: "student",
      identifier: num.trim().toUpperCase(),
      fullName: "",
    }),
  );

  for (let i = 1; i < lines.length; i += 1) {
    const rowNumber = i + 1;
    const values = parseCsvLine(lines[i]);
    const rawRow: Record<string, string> = {};

    normalizedHeaders.forEach((key, idx) => {
      if (key) {
        rawRow[key] = (values[idx] ?? "").trim();
      }
    });

    const studentNumber = (rawRow.student_number ?? "").toUpperCase();
    const fullName = rawRow.full_name ?? "";
    const department = rawRow.department ?? "";
    const major = rawRow.major ?? "";
    const levelRaw = rawRow.level ?? "";
    const email = rawRow.email ?? "";
    const phone = rawRow.phone ?? "";

    const reject = (category: ImportErrorCategory, reason: string) => {
      summaryByCategory[category] += 1;
      errors.push({ rowNumber, studentNumber, category, reason, rawRow });
    };

    if (!studentNumber || !fullName || !department || !major || !levelRaw || !email || !phone) {
      reject("MISSING_REQUIRED_FIELD", "يوجد حقل إلزامي فارغ في هذا الصف.");
      continue;
    }

    const incomingCandidate: DuplicateRecordCandidate = {
      id: `row_${rowNumber}`,
      entityType: "student",
      identifier: studentNumber,
      fullName,
      email,
      phone,
    };
    const dupCheck = checkDuplicatesForImport([incomingCandidate], duplicatePool);
    if (dupCheck.flaggedSuspected.length > 0) {
      suspectedDuplicates.push(...dupCheck.flaggedSuspected);
    }
    if (dupCheck.blockedConfirmed.length > 0 || knownStudentNumbers.has(studentNumber)) {
      reject(
        "DUPLICATE_STUDENT_NUMBER",
        `الرقم الجامعي "${studentNumber}" موجود مسبقاً ولا يمكن تكراره.`,
      );
      continue;
    }

    const level = Number(levelRaw);
    if (!Number.isInteger(level) || level < 1 || level > 12) {
      reject("INVALID_LEVEL", `المستوى الدراسي "${levelRaw}" غير صالح (يجب أن يكون بين 1 و 12).`);
      continue;
    }

    const departmentCode = ref.departments[department] ?? ref.departments[department.toUpperCase()];
    const majorCode = ref.majors[major] ?? ref.majors[major.toUpperCase()];
    if (!departmentCode || !majorCode) {
      reject(
        "INVALID_DEPARTMENT_OR_MAJOR",
        `القسم "${department}" أو التخصص "${major}" غير معتمد في النظام.`,
      );
      continue;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      reject("INVALID_EMAIL", `البريد الإلكتروني "${email}" غير صالح.`);
      continue;
    }

    knownStudentNumbers.add(studentNumber);
    duplicatePool.push(incomingCandidate);
    importedStudents.push({
      id: `stu_${studentNumber}`,
      studentNumber,
      fullName,
      departmentCode,
      majorCode,
      level,
      email,
      phone,
      initialPassword: `${passwordPrefix}${studentNumber}`,
      mustChangePassword: true,
      importedAt: new Date().toISOString(),
    });
  }

  return {
    status: "COMPLETED",
    totalRows: lines.length - 1,
    importedCount: importedStudents.length,
    rejectedCount: errors.length,
    summaryByCategory,
    importedStudents,
    errors,
    errorReportCsv: generateErrorReportCsv(errors),
    suspectedDuplicates,
  };
}

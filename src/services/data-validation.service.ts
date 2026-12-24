export type ImportEntityType = "student" | "faculty";

export type ValidationErrorCategory =
  "MISSING_REQUIRED_FIELD" | "INVALID_FORMAT" | "MISSING_REFERENCE" | "UNKNOWN_VALUE";

export interface ValidationReferenceData {
  departments: Record<string, string>;
  majors: Record<string, string>;
  levels?: number[];
  academicDegrees?: string[];
  enrollmentStatuses?: string[];
}

export interface ValidationIssue {
  rowNumber: number;
  field: string;
  invalidValue: string;
  category: ValidationErrorCategory;
  reason: string;
  fixGuidance: string;
}

export interface ValidatedRecord {
  rowNumber: number;
  entityType: ImportEntityType;
  identifier: string;
  fullName: string;
  departmentCode: string;
  majorCode?: string;
  level?: number;
  academicDegree?: string;
  enrollmentStatus?: string;
  email?: string;
  phone?: string;
  dateValue?: string;
}

export interface DataValidationReport {
  mode: "PREVIEW" | "COMMIT";
  entityType: ImportEntityType;
  persistedCount: number;
  totalRows: number;
  validCount: number;
  invalidCount: number;
  summaryByCategory: Record<ValidationErrorCategory, number>;
  validRecords: ValidatedRecord[];
  issues: ValidationIssue[];
  errorReportCsv: string;
}

export const DEFAULT_ALLOWED_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export const DEFAULT_ALLOWED_DEGREES = [
  "بكالوريوس",
  "ماجستير",
  "دكتوراه",
  "أستاذ مساعد",
  "أستاذ مشارك",
  "أستاذ",
  "bachelor",
  "master",
  "phd",
];
export const DEFAULT_ALLOWED_ENROLLMENT_STATUSES = [
  "نشط",
  "منتظم",
  "مؤجل",
  "منسحب",
  "موقوف",
  "متخرج",
  "active",
  "enrolled",
  "deferred",
  "withdrawn",
  "suspended",
  "graduated",
];

const HEADER_ALIASES: Record<string, string> = {
  student_number: "identifier",
  "الرقم الجامعي": "identifier",
  employee_number: "identifier",
  faculty_number: "identifier",
  "الرقم الوظيفي": "identifier",
  full_name: "full_name",
  "الاسم الكامل": "full_name",
  الاسم: "full_name",
  department: "department",
  القسم: "department",
  major: "major",
  التخصص: "major",
  level: "level",
  المستوى: "level",
  "المستوى الدراسي": "level",
  degree: "academic_degree",
  academic_degree: "academic_degree",
  "الدرجة العلمية": "academic_degree",
  status: "enrollment_status",
  enrollment_status: "enrollment_status",
  "حالة القيد": "enrollment_status",
  email: "email",
  "البريد الإلكتروني": "email",
  phone: "phone",
  الهاتف: "phone",
  birth_date: "date",
  hire_date: "date",
  enrollment_date: "date",
  date: "date",
  التاريخ: "date",
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?\d{7,15}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const STUDENT_ID_REGEX = /^[A-Z0-9]{4,20}$/;
const FACULTY_ID_REGEX = /^[A-Z0-9-]{3,20}$/;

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

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return false;
  }
  return parsed.toISOString().slice(0, 10) === value;
}

function emptySummary(): Record<ValidationErrorCategory, number> {
  return {
    MISSING_REQUIRED_FIELD: 0,
    INVALID_FORMAT: 0,
    MISSING_REFERENCE: 0,
    UNKNOWN_VALUE: 0,
  };
}

export function generateValidationErrorReportCsv(issues: ValidationIssue[]): string {
  const headers = [
    "row_number",
    "field",
    "invalid_value",
    "error_category",
    "error_reason",
    "fix_guidance",
  ];
  const lines = [headers.join(",")];

  for (const issue of issues) {
    const cells = [
      String(issue.rowNumber),
      issue.field,
      issue.invalidValue,
      issue.category,
      issue.reason,
      issue.fixGuidance,
    ].map(escapeCsvCell);
    lines.push(cells.join(","));
  }

  return `\uFEFF${lines.join("\n")}`;
}

export function validateImportCsv(
  rawCsv: string,
  entityType: ImportEntityType,
  ref: ValidationReferenceData,
  mode: "PREVIEW" | "COMMIT" = "PREVIEW",
): DataValidationReport {
  const cleaned = stripBom(rawCsv).trim();
  const summaryByCategory = emptySummary();

  if (!cleaned) {
    return {
      mode,
      entityType,
      persistedCount: 0,
      totalRows: 0,
      validCount: 0,
      invalidCount: 0,
      summaryByCategory,
      validRecords: [],
      issues: [],
      errorReportCsv: generateValidationErrorReportCsv([]),
    };
  }

  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const rawHeaders = parseCsvLine(lines[0]).map((h) => h.trim());
  const normalizedHeaders = rawHeaders.map(
    (h) => HEADER_ALIASES[h] ?? HEADER_ALIASES[h.toLowerCase()] ?? h.toLowerCase(),
  );

  const allowedLevels = new Set(ref.levels ?? DEFAULT_ALLOWED_LEVELS);
  const allowedDegrees = new Set(
    (ref.academicDegrees ?? DEFAULT_ALLOWED_DEGREES).map((d) => d.trim().toLowerCase()),
  );
  const allowedStatuses = new Set(
    (ref.enrollmentStatuses ?? DEFAULT_ALLOWED_ENROLLMENT_STATUSES).map((s) =>
      s.trim().toLowerCase(),
    ),
  );

  const validRecords: ValidatedRecord[] = [];
  const issues: ValidationIssue[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const rowNumber = i + 1;
    const values = parseCsvLine(lines[i]);
    const row: Record<string, string> = {};

    normalizedHeaders.forEach((key, idx) => {
      row[key] = (values[idx] ?? "").trim();
    });

    const rowIssues: ValidationIssue[] = [];
    const addIssue = (
      field: string,
      invalidValue: string,
      category: ValidationErrorCategory,
      reason: string,
      fixGuidance: string,
    ) => {
      summaryByCategory[category] += 1;
      rowIssues.push({ rowNumber, field, invalidValue, category, reason, fixGuidance });
    };

    const identifier = (row.identifier ?? "").toUpperCase();
    const fullName = row.full_name ?? "";
    const department = row.department ?? "";
    const major = row.major ?? "";
    const levelRaw = row.level ?? "";
    const degreeRaw = row.academic_degree ?? "";
    const statusRaw = row.enrollment_status ?? "";
    const email = row.email ?? "";
    const phone = row.phone ?? "";
    const dateValue = row.date ?? "";

    // 1. الحقول الإلزامية
    if (!identifier) {
      const idLabel = entityType === "student" ? "الرقم الجامعي" : "الرقم الوظيفي";
      addIssue(
        "identifier",
        "",
        "MISSING_REQUIRED_FIELD",
        `الصف ${rowNumber}: حقل ${idLabel} مفقود.`,
        `أدخل ${idLabel} وفق النمط المعتمد ثم أعد الاستيراد.`,
      );
    } else {
      const idRegex = entityType === "student" ? STUDENT_ID_REGEX : FACULTY_ID_REGEX;
      if (!idRegex.test(identifier)) {
        const idLabel = entityType === "student" ? "الرقم الجامعي" : "الرقم الوظيفي";
        addIssue(
          "identifier",
          identifier,
          "INVALID_FORMAT",
          `الصف ${rowNumber}: صيغة ${idLabel} "${identifier}" غير مطابقة للنمط المعتمد.`,
          "استخدم أحرفاً إنجليزية كبيرة وأرقاماً فقط (من 4 إلى 20 خانة للطلاب، أو 3 إلى 20 مع شرطة اختيارية للدكاترة).",
        );
      }
    }

    if (!fullName) {
      addIssue(
        "full_name",
        "",
        "MISSING_REQUIRED_FIELD",
        `الصف ${rowNumber}: حقل الاسم الكامل مفقود.`,
        "أدخل الاسم الكامل للسجل ثم أعد رفع الملف.",
      );
    }

    // 2. سلامة العلاقات (القسم، التخصص، المستوى المرجعي)
    let departmentCode = "";
    if (!department) {
      addIssue(
        "department",
        "",
        "MISSING_REQUIRED_FIELD",
        `الصف ${rowNumber}: حقل القسم مفقود.`,
        "أدخل رمز القسم أو اسمه المعتمد في النظام.",
      );
    } else {
      departmentCode = ref.departments[department] ?? ref.departments[department.toUpperCase()];
      if (!departmentCode) {
        addIssue(
          "department",
          department,
          "MISSING_REFERENCE",
          `الصف ${rowNumber}: القسم "${department}" غير موجود في النظام.`,
          "استبدل اسم/رمز القسم بقيمة مطابقة لإحدى الأقسام المعرفة في UniAxis.",
        );
      }
    }

    let majorCode: string | undefined;
    if (major) {
      majorCode = ref.majors[major] ?? ref.majors[major.toUpperCase()];
      if (!majorCode) {
        addIssue(
          "major",
          major,
          "MISSING_REFERENCE",
          `الصف ${rowNumber}: التخصص "${major}" غير موجود في النظام.`,
          "استبدل اسم/رمز التخصص بتخصص معتمد مسجل في قاعدة بيانات النظام.",
        );
      }
    }

    // 3. القيم المقيدة (المستوى، الدرجة العلمية، حالة القيد)
    let level: number | undefined;
    if (levelRaw) {
      const parsedLevel = Number(levelRaw);
      if (!Number.isInteger(parsedLevel) || !allowedLevels.has(parsedLevel)) {
        addIssue(
          "level",
          levelRaw,
          "UNKNOWN_VALUE",
          `الصف ${rowNumber}: المستوى الدراسي "${levelRaw}" غير معرف ضمن المستويات المعتمدة.`,
          `استخدم رقماً صحيحاً من القائمة المعتمدة (${Array.from(allowedLevels).join(", ")}).`,
        );
      } else {
        level = parsedLevel;
      }
    }

    if (degreeRaw && !allowedDegrees.has(degreeRaw.toLowerCase())) {
      addIssue(
        "academic_degree",
        degreeRaw,
        "UNKNOWN_VALUE",
        `الصف ${rowNumber}: الدرجة العلمية "${degreeRaw}" غير معرفة ضمن القائمة المعتمدة.`,
        "اختر درجة علمية معتمدة مثل: بكالوريوس، ماجستير، دكتوراه، أستاذ مساعد، أستاذ مشارك، أستاذ.",
      );
    }

    if (statusRaw && !allowedStatuses.has(statusRaw.toLowerCase())) {
      addIssue(
        "enrollment_status",
        statusRaw,
        "UNKNOWN_VALUE",
        `الصف ${rowNumber}: حالة القيد "${statusRaw}" غير معرفة ضمن القائمة المعتمدة.`,
        "اختر حالة معتمدة مثل: نشط، منتظم، مؤجل، منسحب، موقوف، متخرج.",
      );
    }

    // 4. صيغ البيانات (البريد، الهاتف، التاريخ)
    if (email && !EMAIL_REGEX.test(email)) {
      addIssue(
        "email",
        email,
        "INVALID_FORMAT",
        `الصف ${rowNumber}: صيغة البريد الإلكتروني "${email}" غير صحيحة.`,
        "أدخل بريداً إلكترونياً بصيغة صحيحة مثل name@uniaxis.edu.",
      );
    }

    if (phone && !PHONE_REGEX.test(phone.replace(/[\s-]/g, ""))) {
      addIssue(
        "phone",
        phone,
        "INVALID_FORMAT",
        `الصف ${rowNumber}: صيغة رقم الهاتف "${phone}" غير صحيحة.`,
        "أدخل رقم هاتف مكوناً من 7 إلى 15 رقماً فقط (مع علامة + اختيارية في البداية).",
      );
    }

    if (dateValue && !isValidIsoDate(dateValue)) {
      addIssue(
        "date",
        dateValue,
        "INVALID_FORMAT",
        `الصف ${rowNumber}: صيغة التاريخ "${dateValue}" غير صحيحة.`,
        "أدخل التاريخ بصيغة YYYY-MM-DD صحيحة (مثال: 2026-09-01).",
      );
    }

    if (rowIssues.length > 0) {
      issues.push(...rowIssues);
    } else {
      validRecords.push({
        rowNumber,
        entityType,
        identifier,
        fullName,
        departmentCode,
        ...(majorCode ? { majorCode } : {}),
        ...(level !== undefined ? { level } : {}),
        ...(degreeRaw ? { academicDegree: degreeRaw } : {}),
        ...(statusRaw ? { enrollmentStatus: statusRaw } : {}),
        ...(email ? { email } : {}),
        ...(phone ? { phone } : {}),
        ...(dateValue ? { dateValue } : {}),
      });
    }
  }

  return {
    mode,
    entityType,
    persistedCount: 0,
    totalRows: lines.length - 1,
    validCount: validRecords.length,
    invalidCount: lines.length - 1 - validRecords.length,
    summaryByCategory,
    validRecords,
    issues,
    errorReportCsv: generateValidationErrorReportCsv(issues),
  };
}

/** وضع الفحص التمهيدي (المعاينة قبل الاستيراد) — لا يحفظ أي سجل في قاعدة البيانات */
export function previewImportValidation(
  rawCsv: string,
  entityType: ImportEntityType,
  ref: ValidationReferenceData,
): DataValidationReport {
  return validateImportCsv(rawCsv, entityType, ref, "PREVIEW");
}

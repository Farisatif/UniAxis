import crypto from "crypto";
import { getAdminClient } from "@/lib/supabase/admin";
import { hashPassword } from "@/lib/auth/password";
import { normalizeEmail } from "@/lib/auth/rateLimit";
import { internalError, validationError } from "@/lib/errors/app-error";

export interface DoctorImportRowError {
  row: number;
  employeeNumber: string;
  email: string;
  reason: string;
  category:
    | "MISSING_FIELD"
    | "INVALID_EMAIL"
    | "INVALID_DEGREE"
    | "DEPARTMENT_NOT_FOUND"
    | "DUPLICATE_EMPLOYEE_NUMBER"
    | "DUPLICATE_EMAIL"
    | "DATABASE_ERROR";
}

export interface ImportedDoctorSummary {
  row: number;
  userId: string;
  employeeNumber: string;
  fullName: string;
  email: string;
  department: string;
  academicDegree: string;
  specialization: string;
}

export interface DoctorImportReport {
  status: "success" | "partial" | "failed";
  totalRows: number;
  importedCount: number;
  rejectedCount: number;
  imported: ImportedDoctorSummary[];
  errors: DoctorImportRowError[];
  errorsCsv: string;
}

export const REQUIRED_COLUMNS = [
  "employee_number",
  "full_name",
  "department",
  "academic_degree",
  "specialization",
  "email",
  "phone",
] as const;

export const ALLOWED_ACADEMIC_DEGREES = new Set([
  "أستاذ",
  "أستاذ مشارك",
  "أستاذ مساعد",
  "مدرس",
  "محاضر",
  "professor",
  "associate professor",
  "assistant professor",
  "lecturer",
]);

const DOCTOR_ROLE_NAMES = new Set([
  "doctor",
  "faculty",
  "instructor",
  "teacher",
  "دكتور",
  "هيئة التدريس",
  "عضو هيئة تدريس",
]);

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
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

export function parseCsv(content: string): { headers: string[]; rows: Record<string, string>[] } {
  const clean = content
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  const lines = clean.split("\n").filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };

  const headers = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = (values[idx] ?? "").trim();
    });
    rows.push(row);
  }

  return { headers, rows };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildErrorsCsv(errors: DoctorImportRowError[]): string {
  const header = "row,employee_number,email,category,reason";
  const body = errors.map((e) =>
    [
      escapeCsvCell(e.row),
      escapeCsvCell(e.employeeNumber),
      escapeCsvCell(e.email),
      escapeCsvCell(e.category),
      escapeCsvCell(e.reason),
    ].join(","),
  );
  return "\uFEFF" + [header, ...body].join("\n");
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function importDoctorsFromCsv(params: {
  actorId: string;
  csvContent: string;
  defaultPassword?: string;
}): Promise<DoctorImportReport> {
  const { headers, rows } = parseCsv(params.csvContent);
  const missingCols = REQUIRED_COLUMNS.filter((c) => !headers.includes(c));

  if (missingCols.length > 0) {
    throw validationError([
      {
        field: "file",
        code: "MISSING_COLUMNS",
        message: `أعمدة إلزامية مفقودة في الملف: ${missingCols.join(", ")}`,
      },
    ]);
  }

  const supabase = getAdminClient();

  const { data: departments, error: deptErr } = await supabase
    .from("academic_departments")
    .select("id, name");
  if (deptErr) throw internalError(undefined, deptErr);

  const deptByName = new Map<string, { id: string; name: string }>();
  for (const d of departments ?? []) {
    deptByName.set(String(d.name).trim().toLowerCase(), {
      id: String(d.id),
      name: String(d.name),
    });
  }

  const { data: roles, error: roleErr } = await supabase.from("roles").select("id, name");
  if (roleErr) throw internalError(undefined, roleErr);

  const doctorRole = (roles ?? []).find(
    (r) =>
      DOCTOR_ROLE_NAMES.has(String(r.name).trim().toLowerCase()) ||
      DOCTOR_ROLE_NAMES.has(String(r.name).trim()),
  );

  const { data: existingUsers, error: usersErr } = await supabase.from("users").select("id, email");
  if (usersErr) throw internalError(undefined, usersErr);

  const existingEmails = new Set((existingUsers ?? []).map((u) => normalizeEmail(String(u.email))));

  const { data: existingEmployees } = await supabase
    .from("faculty_profiles")
    .select("employee_number");

  const existingEmpNumbers = new Set(
    (existingEmployees ?? []).map((e) =>
      String(e.employee_number ?? "")
        .trim()
        .toLowerCase(),
    ),
  );

  const imported: ImportedDoctorSummary[] = [];
  const errors: DoctorImportRowError[] = [];
  const seenEmpInFile = new Set<string>();
  const seenEmailInFile = new Set<string>();

  for (let i = 0; i < rows.length; i++) {
    const rowNum = i + 2; // +1 header, +1 1-based index
    const r = rows[i];

    const employeeNumber = r.employee_number ?? "";
    const fullName = r.full_name ?? "";
    const departmentName = r.department ?? "";
    const academicDegree = r.academic_degree ?? "";
    const specialization = r.specialization ?? "";
    const rawEmail = r.email ?? "";
    const email = rawEmail ? normalizeEmail(rawEmail) : "";
    const phone = r.phone ?? "";

    if (
      !employeeNumber ||
      !fullName ||
      !departmentName ||
      !academicDegree ||
      !specialization ||
      !email
    ) {
      errors.push({
        row: rowNum,
        employeeNumber,
        email,
        category: "MISSING_FIELD",
        reason:
          "أحد الحقول الإلزامية فارغ (الرقم الوظيفي، الاسم، القسم، الدرجة العلمية، التخصص، أو البريد).",
      });
      continue;
    }

    if (!isValidEmail(email)) {
      errors.push({
        row: rowNum,
        employeeNumber,
        email,
        category: "INVALID_EMAIL",
        reason: "صيغة البريد الإلكتروني غير صحيحة.",
      });
      continue;
    }

    if (!ALLOWED_ACADEMIC_DEGREES.has(academicDegree.trim().toLowerCase())) {
      errors.push({
        row: rowNum,
        employeeNumber,
        email,
        category: "INVALID_DEGREE",
        reason: `الدرجة العلمية غير معرّفة: ${academicDegree}`,
      });
      continue;
    }

    const dept = deptByName.get(departmentName.trim().toLowerCase());
    if (!dept) {
      errors.push({
        row: rowNum,
        employeeNumber,
        email,
        category: "DEPARTMENT_NOT_FOUND",
        reason: `القسم الأكاديمي غير موجود في النظام: ${departmentName}`,
      });
      continue;
    }

    const empKey = employeeNumber.trim().toLowerCase();
    if (existingEmpNumbers.has(empKey) || seenEmpInFile.has(empKey)) {
      errors.push({
        row: rowNum,
        employeeNumber,
        email,
        category: "DUPLICATE_EMPLOYEE_NUMBER",
        reason: `الرقم الوظيفي مسجّل مسبقاً أو مكرر في الملف: ${employeeNumber}`,
      });
      continue;
    }

    if (existingEmails.has(email) || seenEmailInFile.has(email)) {
      errors.push({
        row: rowNum,
        employeeNumber,
        email,
        category: "DUPLICATE_EMAIL",
        reason: `البريد الإلكتروني مسجّل مسبقاً أو مكرر في الملف: ${email}`,
      });
      continue;
    }

    const newUserId = crypto.randomUUID();
    const initialPassword = params.defaultPassword ?? `UniAxis@${employeeNumber}`;
    const passwordHash = await hashPassword(initialPassword);

    const { error: createUserErr } = await supabase.from("users").insert({
      id: newUserId,
      email,
      full_name: fullName,
      password_hash: passwordHash,
      status: "active",
    });

    if (createUserErr) {
      errors.push({
        row: rowNum,
        employeeNumber,
        email,
        category: "DATABASE_ERROR",
        reason: "فشل إنشاء حساب المستخدم في قاعدة البيانات.",
      });
      continue;
    }

    if (doctorRole) {
      await supabase.from("user_roles").insert({
        user_id: newUserId,
        role_id: String(doctorRole.id),
      });
    }

    await supabase.from("user_departments").insert({
      user_id: newUserId,
      department_id: dept.id,
    });

    await supabase.from("faculty_profiles").insert({
      user_id: newUserId,
      employee_number: employeeNumber,
      academic_degree: academicDegree,
      specialization,
      phone,
    });

    await supabase.from("audit_logs").insert({
      id: crypto.randomUUID(),
      actor_id: params.actorId,
      action: "DOCTOR_IMPORTED",
      entity_type: "user",
      entity_id: newUserId,
      occurred_at: new Date().toISOString(),
      result: "SUCCESS",
    });

    existingEmpNumbers.add(empKey);
    seenEmpInFile.add(empKey);
    existingEmails.add(email);
    seenEmailInFile.add(email);

    imported.push({
      row: rowNum,
      userId: newUserId,
      employeeNumber,
      fullName,
      email,
      department: dept.name,
      academicDegree,
      specialization,
    });
  }

  const importedCount = imported.length;
  const rejectedCount = errors.length;
  const status: DoctorImportReport["status"] =
    importedCount > 0 && rejectedCount === 0
      ? "success"
      : importedCount > 0 && rejectedCount > 0
        ? "partial"
        : "failed";

  return {
    status,
    totalRows: rows.length,
    importedCount,
    rejectedCount,
    imported,
    errors,
    errorsCsv: buildErrorsCsv(errors),
  };
}

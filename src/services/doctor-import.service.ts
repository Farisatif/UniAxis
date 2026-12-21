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
  instructorId: string;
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

const PAGE_SIZE = 1000;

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

function generateSecureInitialPassword(): string {
  return crypto.randomBytes(18).toString("base64url");
}

async function fetchAllRows<T>(
  supabase: ReturnType<typeof getAdminClient>,
  table: string,
  columns: string,
): Promise<T[]> {
  const all: T[] = [];
  let from = 0;

  while (true) {
    const to = from + PAGE_SIZE - 1;
    const query = supabase.from(table).select(columns);
    const result =
      typeof (query as unknown as { range?: unknown }).range === "function"
        ? await (
            query as unknown as {
              range: (a: number, b: number) => Promise<{ data: T[] | null; error: unknown }>;
            }
          ).range(from, to)
        : await (query as unknown as Promise<{ data: T[] | null; error: unknown }>);

    if (result.error) {
      throw internalError(undefined, result.error);
    }

    const batch = result.data ?? [];
    all.push(...batch);

    if (
      batch.length < PAGE_SIZE ||
      typeof (query as unknown as { range?: unknown }).range !== "function"
    ) {
      break;
    }
    from += PAGE_SIZE;
  }

  return all;
}

async function rollbackUserCreation(
  supabase: ReturnType<typeof getAdminClient>,
  userId: string,
  instructorId: string | null,
): Promise<void> {
  if (instructorId) {
    await supabase.from("instructors").delete().eq("id", instructorId);
  }
  await supabase.from("user_departments").delete().eq("user_id", userId);
  await supabase.from("user_roles").delete().eq("user_id", userId);
  await supabase.from("users").delete().eq("id", userId);
}

export async function importDoctorsFromCsv(params: {
  actorId: string;
  csvContent: string;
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

  const departments = await fetchAllRows<{ id: string; name: string }>(
    supabase,
    "academic_departments",
    "id, name",
  );

  const deptByName = new Map<string, { id: string; name: string }>();
  for (const d of departments) {
    deptByName.set(String(d.name).trim().toLowerCase(), {
      id: String(d.id),
      name: String(d.name),
    });
  }

  const roles = await fetchAllRows<{ id: string; name: string }>(supabase, "roles", "id, name");
  const doctorRole = roles.find(
    (r) =>
      DOCTOR_ROLE_NAMES.has(String(r.name).trim().toLowerCase()) ||
      DOCTOR_ROLE_NAMES.has(String(r.name).trim()),
  );

  if (!doctorRole) {
    throw validationError([
      {
        field: "role",
        code: "DOCTOR_ROLE_MISSING",
        message: "دور هيئة التدريس (doctor/faculty/instructor) غير موجود في جدول roles.",
      },
    ]);
  }

  const existingUsers = await fetchAllRows<{ id: string; email: string }>(
    supabase,
    "users",
    "id, email",
  );
  const existingEmails = new Set(existingUsers.map((u) => normalizeEmail(String(u.email))));

  const existingInstructors = await fetchAllRows<{ id: string; employee_number: string }>(
    supabase,
    "instructors",
    "id, employee_number",
  );
  const existingEmpNumbers = new Set(
    existingInstructors.map((i) =>
      String(i.employee_number ?? "")
        .trim()
        .toLowerCase(),
    ),
  );

  const imported: ImportedDoctorSummary[] = [];
  const errors: DoctorImportRowError[] = [];
  const seenEmpInFile = new Set<string>();
  const seenEmailInFile = new Set<string>();

  for (let i = 0; i < rows.length; i++) {
    const rowNum = i + 2;
    const r = rows[i];

    const employeeNumber = r.employee_number ?? "";
    const fullName = r.full_name ?? "";
    const departmentName = r.department ?? "";
    const academicDegree = r.academic_degree ?? "";
    const specialization = r.specialization ?? "";
    const rawEmail = r.email ?? "";
    const email = rawEmail ? normalizeEmail(rawEmail) : "";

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
    const newInstructorId = crypto.randomUUID();
    const passwordHash = await hashPassword(generateSecureInitialPassword());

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

    const { error: roleInsertErr } = await supabase.from("user_roles").insert({
      user_id: newUserId,
      role_id: String(doctorRole.id),
    });

    if (roleInsertErr) {
      await rollbackUserCreation(supabase, newUserId, null);
      errors.push({
        row: rowNum,
        employeeNumber,
        email,
        category: "DATABASE_ERROR",
        reason: "فشل ربط دور هيئة التدريس وتم التراجع عن إنشاء الحساب.",
      });
      continue;
    }

    const { error: deptInsertErr } = await supabase.from("user_departments").insert({
      user_id: newUserId,
      department_id: dept.id,
    });

    if (deptInsertErr) {
      await rollbackUserCreation(supabase, newUserId, null);
      errors.push({
        row: rowNum,
        employeeNumber,
        email,
        category: "DATABASE_ERROR",
        reason: "فشل ربط الدكتور بالقسم الأكاديمي وتم التراجع عن إنشاء الحساب.",
      });
      continue;
    }

    const { error: instructorInsertErr } = await supabase.from("instructors").insert({
      id: newInstructorId,
      user_id: newUserId,
      employee_number: employeeNumber,
      academic_status: "active",
    });

    if (instructorInsertErr) {
      await rollbackUserCreation(supabase, newUserId, null);
      errors.push({
        row: rowNum,
        employeeNumber,
        email,
        category: "DATABASE_ERROR",
        reason: "فشل حفظ سجل الدكتور في جدول instructors وتم التراجع عن إنشاء الحساب.",
      });
      continue;
    }

    const { error: auditErr } = await supabase.from("audit_logs").insert({
      id: crypto.randomUUID(),
      actor_id: params.actorId,
      action: "DOCTOR_IMPORTED",
      entity_type: "instructor",
      entity_id: newInstructorId,
      occurred_at: new Date().toISOString(),
      result: "SUCCESS",
    });

    if (auditErr) {
      await rollbackUserCreation(supabase, newUserId, newInstructorId);
      errors.push({
        row: rowNum,
        employeeNumber,
        email,
        category: "DATABASE_ERROR",
        reason: "فشل تسجيل العملية في سجل التدقيق وتم التراجع عن إنشاء الحساب.",
      });
      continue;
    }

    existingEmpNumbers.add(empKey);
    seenEmpInFile.add(empKey);
    existingEmails.add(email);
    seenEmailInFile.add(email);

    imported.push({
      row: rowNum,
      userId: newUserId,
      instructorId: newInstructorId,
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

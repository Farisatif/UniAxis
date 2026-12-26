/**
 * خدمة التصدير — مهمة Zeref «خدمة الاستيراد والتصدير» (26 ديسمبر 2026،
 * حصة عبدالرحمن الوصابي — مشتركة مع Abduisalam nasser).
 *
 * النطاق من نص المهمة الحي §3.4: تصدير قوائم الطلاب والدكاترة والمقررات
 * Excel/CSV مقيدًا بالصلاحيات ونطاق القسم، و§3.1: قوالب استيراد موثقة
 * لكل كيان. الاستيراد نفسه قائم أصلًا (طلاب: student-import.service +
 * student-import-live، دكاترة: doctor-import.service — PR #52) ولم يُلمس
 * هنا؛ هذه الخدمة تسد فجوة التصدير وقالب المقررات الغائب.
 *
 * قواعد ثابتة:
 * - التصدير لحظة التوليد من جداول Supabase الحية عبر عميل service_role
 *   الخادمي نفسه (getAdminClient)، بأعمدة بيضاء صريحة: لا كلمات مرور
 *   ولا أي عمود خارج قائمة الكيان يخرج في الملف أبدًا.
 * - نطاق القسم: المدير كل الأقسام؛ رئيس القسم/المشرف أقسامه فقط
 *   (نفس DepartmentScope لشاشة الدكاترة). طلب قسم خارج النطاق 403
 *   صريح، لا ملف فارغ صامت.
 * - كل تصدير يُسجَّل في audit_logs قبل تسليم الملف؛ فشل التسجيل يوقف
 *   التصدير (رفض مغلق) لأن قبول المهمة: «عمليات مقيدة ومسجلة».
 * - ترويسات الملف المصدَّر هي ترويسات قالب الاستيراد نفسها حيث وجدت،
 *   فيصلح الملف المصدَّر أساسًا لإعادة الاستيراد بعد التعديل.
 * - لا شاشات ولا بيانات حقيقية في القوالب (صف مثال واحد موسوم).
 */

import crypto from "crypto";
import * as XLSX from "xlsx";
import { scopeAllowsDepartment, type DepartmentScope } from "@/lib/doctors/screen";
import { forbidden, internalError, validationError } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export type ExportEntity = "students" | "doctors" | "courses";
export type ExportFormat = "csv" | "xlsx";

export const EXPORT_ENTITIES: readonly ExportEntity[] = ["students", "doctors", "courses"];

export function isExportEntity(value: string): value is ExportEntity {
  return (EXPORT_ENTITIES as readonly string[]).includes(value);
}

export function parseExportFormat(raw: string | null): ExportFormat {
  if (raw === null || raw === "" || raw === "csv") return "csv";
  if (raw === "xlsx") return "xlsx";
  throw validationError([
    {
      field: "format",
      code: "INVALID",
      message: "الصيغة المعتمدة للتصدير هي csv أو xlsx فقط.",
    },
  ]);
}

/** أعمدة التصدير البيضاء لكل كيان — ترتيبها هو ترتيب أعمدة الملف. */
export const EXPORT_COLUMNS: Record<ExportEntity, readonly string[]> = {
  students: [
    "student_number",
    "full_name",
    "department",
    "major",
    "level",
    "email",
    "phone",
    "academic_status",
  ],
  doctors: [
    "employee_number",
    "full_name",
    "department",
    "academic_degree",
    "specialization",
    "email",
    "phone",
    "academic_status",
  ],
  courses: [
    "course_code",
    "title",
    "title_en",
    "department",
    "credit_hours",
    "course_type",
    "academic_level",
    "status",
  ],
};

/** مفتاح الفرز الحتمي لكل كيان حتى يطابق التصديرُ البياناتِ صفًا بصف. */
const SORT_KEYS: Record<ExportEntity, string> = {
  students: "student_number",
  doctors: "employee_number",
  courses: "course_code",
};

export type ExportCell = string | number | null;

export interface ExportRow {
  /** قسم الصف لتصفية النطاق — داخلي، لا يخرج في الملف. */
  departmentId: string | null;
  values: Record<string, ExportCell>;
}

export interface ExportAuditEntry {
  exportId: string;
  actorId: string;
  entity: ExportEntity;
  format: ExportFormat;
  rowCount: number;
  departmentId: string | null;
}

export interface ExportRepository {
  list(entity: ExportEntity): Promise<ExportRow[]>;
  recordAudit(entry: ExportAuditEntry): Promise<void>;
}

export interface ExportResult {
  exportId: string;
  entity: ExportEntity;
  format: ExportFormat;
  rowCount: number;
  fileName: string;
  contentType: string;
  body: string | Buffer;
}

// ---------------------------------------------------------------------------
// بناء الملفات (نقي — قابل للاختبار دون قاعدة)
// ---------------------------------------------------------------------------

/**
 * حماية من حقن الصيغ في جداول البيانات: خلية تبدأ بـ = أو + أو - أو @
 * تُسبق بعلامة اقتباس مفردة فلا تُنفَّذ صيغة عند فتح الملف.
 */
function guardFormulaCell(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

function escapeCsvCell(value: ExportCell): string {
  if (value === null || value === undefined) return "";
  const text = guardFormulaCell(String(value));
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** CSV بترميز UTF-8 مع BOM حتى تظهر العربية سليمة في Excel. */
export function buildExportCsv(entity: ExportEntity, rows: ExportRow[]): string {
  const columns = EXPORT_COLUMNS[entity];
  const lines = [columns.join(",")];
  for (const row of rows) {
    lines.push(columns.map((column) => escapeCsvCell(row.values[column] ?? null)).join(","));
  }
  return "\uFEFF" + lines.join("\n") + "\n";
}

/** XLSX حقيقي بمكتبة xlsx القائمة نفسها المستعملة في استيراد الطلاب. */
export function buildExportXlsx(entity: ExportEntity, rows: ExportRow[]): Buffer {
  const columns = EXPORT_COLUMNS[entity];
  const aoa: Array<Array<string | number>> = [[...columns]];
  for (const row of rows) {
    aoa.push(
      columns.map((column) => {
        const value = row.values[column] ?? null;
        if (value === null) return "";
        return typeof value === "number" ? value : guardFormulaCell(value);
      }),
    );
  }
  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, entity);
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/** تصفية نطاق القسم: صف بلا قسم لا يراه إلا المدير (نطاق «الكل»). */
export function filterRowsByScope(rows: ExportRow[], scope: DepartmentScope): ExportRow[] {
  return rows.filter((row) => scopeAllowsDepartment(scope, row.departmentId));
}

export function sortExportRows(entity: ExportEntity, rows: ExportRow[]): ExportRow[] {
  const key = SORT_KEYS[entity];
  return [...rows].sort((a, b) =>
    String(a.values[key] ?? "").localeCompare(String(b.values[key] ?? ""), "ar", {
      numeric: true,
    }),
  );
}

// ---------------------------------------------------------------------------
// قوالب الاستيراد §3.1 (توثيق + ملف قابل للتنزيل لكل كيان)
// ---------------------------------------------------------------------------

/**
 * حدود ملف الاستيراد المعتمدة في التوثيق. ملحوظة صادقة: مسارا
 * الاستيراد القائمان لا يفرضان بعد حد الحجم/الصفوف برمجيًا — دين
 * موثق في docs/IMPORT_EXPORT.md، والقيم هنا هي المرجع عند فرضه.
 */
export const IMPORT_LIMITS = {
  maxFileSizeBytes: 5 * 1024 * 1024,
  maxRows: 5000,
  formats: ["csv", "xlsx"] as const,
} as const;

export interface ImportTemplateColumn {
  name: string;
  required: boolean;
  acceptedValues: string;
}

export interface ImportTemplate {
  entity: ExportEntity;
  columns: ImportTemplateColumn[];
  exampleRow: Record<string, string>;
}

export const IMPORT_TEMPLATES: Record<ExportEntity, ImportTemplate> = {
  students: {
    entity: "students",
    columns: [
      { name: "student_number", required: true, acceptedValues: "رقم جامعي فريد غير مكرر" },
      { name: "full_name", required: true, acceptedValues: "الاسم الكامل" },
      { name: "department", required: true, acceptedValues: "رمز القسم أو اسمه كما في النظام" },
      { name: "major", required: true, acceptedValues: "رمز التخصص أو اسمه كما في النظام" },
      { name: "level", required: true, acceptedValues: "عدد صحيح 1–4" },
      { name: "email", required: true, acceptedValues: "بريد إلكتروني صحيح وفريد" },
      { name: "phone", required: true, acceptedValues: "رقم هاتف" },
    ],
    exampleRow: {
      student_number: "20260001",
      full_name: "أحمد محمد علي (مثال)",
      department: "تقنية المعلومات",
      major: "تقنية المعلومات",
      level: "1",
      email: "ahmed@uniaxis.edu",
      phone: "770000001",
    },
  },
  doctors: {
    entity: "doctors",
    columns: [
      { name: "employee_number", required: true, acceptedValues: "رقم وظيفي فريد غير مكرر" },
      { name: "full_name", required: true, acceptedValues: "الاسم الكامل" },
      { name: "department", required: true, acceptedValues: "اسم القسم كما في النظام" },
      {
        name: "academic_degree",
        required: true,
        acceptedValues: "أستاذ / أستاذ مشارك / أستاذ مساعد / مدرس / محاضر",
      },
      { name: "specialization", required: true, acceptedValues: "التخصص العلمي" },
      { name: "email", required: true, acceptedValues: "بريد إلكتروني صحيح وفريد" },
      { name: "phone", required: true, acceptedValues: "رقم هاتف" },
    ],
    exampleRow: {
      employee_number: "DOC-1001",
      full_name: "د. أحمد علي محمد (مثال)",
      department: "تقنية المعلومات",
      academic_degree: "أستاذ مشارك",
      specialization: "الذكاء الاصطناعي",
      email: "ahmed.ali@uniaxis.edu",
      phone: "777123456",
    },
  },
  courses: {
    entity: "courses",
    columns: [
      { name: "course_code", required: true, acceptedValues: "رمز مقرر فريد على مستوى الجامعة" },
      { name: "title", required: true, acceptedValues: "اسم المقرر بالعربية" },
      { name: "title_en", required: false, acceptedValues: "اسم المقرر بالإنجليزية" },
      { name: "department", required: true, acceptedValues: "رمز القسم المالك أو اسمه" },
      { name: "credit_hours", required: true, acceptedValues: "عدد صحيح 1–6" },
      {
        name: "course_type",
        required: false,
        acceptedValues: "theory / practical / combined (الافتراضي theory)",
      },
      { name: "academic_level", required: true, acceptedValues: "عدد صحيح 1–4" },
      {
        name: "status",
        required: false,
        acceptedValues: "active / suspended / cancelled (الافتراضي active)",
      },
    ],
    exampleRow: {
      course_code: "IT101",
      title: "مقدمة في تقنية المعلومات (مثال)",
      title_en: "Introduction to Information Technology",
      department: "تقنية المعلومات",
      credit_hours: "3",
      course_type: "theory",
      academic_level: "1",
      status: "active",
    },
  },
};

export function buildTemplateCsv(entity: ExportEntity): string {
  const template = IMPORT_TEMPLATES[entity];
  const header = template.columns.map((column) => column.name).join(",");
  const example = template.columns
    .map((column) => escapeCsvCell(template.exampleRow[column.name] ?? ""))
    .join(",");
  return "\uFEFF" + header + "\n" + example + "\n";
}

export function buildTemplateXlsx(entity: ExportEntity): Buffer {
  const template = IMPORT_TEMPLATES[entity];
  const aoa = [
    template.columns.map((column) => column.name),
    template.columns.map((column) => template.exampleRow[column.name] ?? ""),
  ];
  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, `${entity}-template`);
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

// ---------------------------------------------------------------------------
// تنفيذ التصدير
// ---------------------------------------------------------------------------

export interface ExportRequest {
  entity: ExportEntity;
  format: ExportFormat;
  actorId: string;
  scope: DepartmentScope;
  /** تصفية اختيارية لقسم واحد — يجب أن يكون داخل نطاق المنفّذ. */
  departmentId?: string | null;
  /** لحظة التوليد لاسم الملف — قابلة للحقن في الاختبارات. */
  now?: Date;
}

export async function exportEntity(
  request: ExportRequest,
  repo: ExportRepository = createSupabaseExportRepository(),
): Promise<ExportResult> {
  const departmentId = request.departmentId?.trim() ? request.departmentId.trim() : null;
  if (departmentId && !scopeAllowsDepartment(request.scope, departmentId)) {
    throw forbidden("لا يمكنك تصدير بيانات قسم خارج نطاق قسمك.");
  }

  const allRows = await repo.list(request.entity);
  let rows = filterRowsByScope(allRows, request.scope);
  if (departmentId) {
    rows = rows.filter((row) => row.departmentId === departmentId);
  }
  rows = sortExportRows(request.entity, rows);

  const exportId = crypto.randomUUID();
  // التسجيل قبل التسليم: تصدير غير مسجل لا يخرج (رفض مغلق).
  await repo.recordAudit({
    exportId,
    actorId: request.actorId,
    entity: request.entity,
    format: request.format,
    rowCount: rows.length,
    departmentId,
  });

  const stamp = (request.now ?? new Date()).toISOString().slice(0, 10);
  const fileName = `${request.entity}-export-${stamp}.${request.format}`;
  if (request.format === "xlsx") {
    return {
      exportId,
      entity: request.entity,
      format: request.format,
      rowCount: rows.length,
      fileName,
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      body: buildExportXlsx(request.entity, rows),
    };
  }
  return {
    exportId,
    entity: request.entity,
    format: request.format,
    rowCount: rows.length,
    fileName,
    contentType: "text/csv; charset=utf-8",
    body: buildExportCsv(request.entity, rows),
  };
}

// ---------------------------------------------------------------------------
// المستودع الحي (Supabase) — قراءة مجمّعة بصفحات حتى لا يُقتطع التصدير
// صامتًا عند حد الصفحة الافتراضي، وتجميع بنفس نمط قائمة الدكاترة.
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

const PAGE_SIZE = 1000;

async function fetchAllRows(
  supabase: ReturnType<typeof getAdminClient>,
  table: string,
  columns: string,
): Promise<Row[]> {
  const all: Row[] = [];
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw internalError(undefined, error);
    const batch = (data ?? []) as unknown as Row[];
    all.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return all;
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

interface ReferenceData {
  departmentNameById: Map<string, string>;
  departmentIdByUser: Map<string, string>;
  userById: Map<string, Row>;
}

async function loadReferenceData(
  supabase: ReturnType<typeof getAdminClient>,
): Promise<ReferenceData> {
  const [departments, memberships, users] = await Promise.all([
    fetchAllRows(supabase, "academic_departments", "id, code, name"),
    fetchAllRows(supabase, "user_departments", "user_id, department_id"),
    // أعمدة بيضاء فقط: password_hash لا يُقرأ أصلًا في مسار التصدير.
    fetchAllRows(supabase, "users", "id, full_name, email, phone"),
  ]);
  const departmentNameById = new Map<string, string>();
  for (const row of departments) {
    departmentNameById.set(String(row.id), textOrNull(row.name) ?? textOrNull(row.code) ?? "");
  }
  const departmentIdByUser = new Map<string, string>();
  for (const row of memberships) {
    const userId = String(row.user_id);
    if (!departmentIdByUser.has(userId)) {
      departmentIdByUser.set(userId, String(row.department_id));
    }
  }
  const userById = new Map(users.map((row) => [String(row.id), row]));
  return { departmentNameById, departmentIdByUser, userById };
}

export function createSupabaseExportRepository(
  supabase: ReturnType<typeof getAdminClient> = getAdminClient(),
): ExportRepository {
  return {
    async list(entity) {
      const refs = await loadReferenceData(supabase);

      if (entity === "students") {
        // select("*") مع قائمة بيضاء للإخراج: أعمدة مثل specialization
        // (ترحيل 15) قد لا تكون مطبقة في كل بيئة، وغيابها يخرج فارغًا
        // بدل إفشال التصدير كله. لا عمود خارج EXPORT_COLUMNS يخرج.
        const students = await fetchAllRows(supabase, "students", "*");
        return students.map((row) => {
          const user = refs.userById.get(String(row.user_id));
          const departmentId = refs.departmentIdByUser.get(String(row.user_id)) ?? null;
          return {
            departmentId,
            values: {
              student_number: textOrNull(row.student_number) ?? "",
              full_name: textOrNull(user?.full_name) ?? "",
              department: departmentId ? (refs.departmentNameById.get(departmentId) ?? "") : "",
              major: textOrNull(row.specialization) ?? "",
              level: numberOrNull(row.academic_level),
              email: textOrNull(user?.email) ?? "",
              phone: textOrNull(user?.phone) ?? "",
              academic_status: textOrNull(row.academic_status) ?? "",
            },
          };
        });
      }

      if (entity === "doctors") {
        const instructors = await fetchAllRows(
          supabase,
          "instructors",
          "id, user_id, employee_number, specialization, academic_degree, academic_status",
        );
        return instructors.map((row) => {
          const user = refs.userById.get(String(row.user_id));
          const departmentId = refs.departmentIdByUser.get(String(row.user_id)) ?? null;
          return {
            departmentId,
            values: {
              employee_number: textOrNull(row.employee_number) ?? "",
              full_name: textOrNull(user?.full_name) ?? "",
              department: departmentId ? (refs.departmentNameById.get(departmentId) ?? "") : "",
              academic_degree: textOrNull(row.academic_degree) ?? "",
              specialization: textOrNull(row.specialization) ?? "",
              email: textOrNull(user?.email) ?? "",
              phone: textOrNull(user?.phone) ?? "",
              academic_status: textOrNull(row.academic_status) ?? "",
            },
          };
        });
      }

      // المقررات: أسماء الأعمدة حسب خدمة المقررات المعتمدة
      // (course_code/title — supabase/13_courses.sql) مع قبول
      // code/name احتياطًا إن اختلف مخطط البيئة، دون إخراج أي عمود آخر.
      const courses = await fetchAllRows(supabase, "courses", "*");
      return courses.map((row) => {
        const departmentId = textOrNull(row.department_id);
        return {
          departmentId,
          values: {
            course_code: textOrNull(row.course_code) ?? textOrNull(row.code) ?? "",
            title: textOrNull(row.title) ?? textOrNull(row.name) ?? "",
            title_en: textOrNull(row.title_en) ?? "",
            department: departmentId ? (refs.departmentNameById.get(departmentId) ?? "") : "",
            credit_hours: numberOrNull(row.credit_hours),
            course_type: textOrNull(row.course_type) ?? "",
            academic_level: numberOrNull(row.academic_level),
            status: textOrNull(row.status) ?? "",
          },
        };
      });
    },

    async recordAudit(entry) {
      const { error } = await supabase.from("audit_logs").insert({
        id: crypto.randomUUID(),
        actor_id: entry.actorId,
        // الصيغة داخل اسم الإجراء: لا عمود بيانات وصفية في audit_logs،
        // وعدد الصفوف يُعاد في ترويسة الاستجابة X-Export-Row-Count.
        action: `${entry.entity}.exported.${entry.format}`,
        entity_type: entry.entity,
        entity_id: entry.exportId,
        occurred_at: new Date().toISOString(),
        result: "success",
      });
      if (error) {
        throw internalError("تعذّر تسجيل عملية التصدير في سجل الأنشطة — لم يُسلَّم الملف.", error);
      }
    },
  };
}

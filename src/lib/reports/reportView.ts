/**
 * منطق عرض التقارير — مهمة «التقارير» (1 يناير 2027).
 *
 * الواجهة فوق خدمة التقارير المعتمدة (PR #89) كما هي: لا تعديل
 * لمنطق حساب الأرقام في الخادم، والتقارير الخمسة التي تدعمها
 * الخدمة فعليًا هي الكتالوج كله (حضور مقرر، غياب طالب، قوائم
 * شعب، جداول اختبارات، إحصاءات قسم). ما لا تدعمه الخدمة — نطاق
 * تاريخ، سجل محاضرات دكتور، إحصاءات طلبات — لا يُخترع هنا؛
 * الترويسة الرسمية تصرّح أن النطاق هو السجلات المعتمدة كلها
 * وتاريخ التوليد من meta الخدمة.
 *
 * هذا الملف نقي بلا شبكة ولا تخزين: تشكيل المخرجات إلى ملخص
 * وجدول عربي، CSV بترميز يقرأ العربية، وقوالب شخصية وآخر
 * معايير وتقارير حديثة كتحويلات قائمة قابلة للاختبار (التخزين
 * نفسه في الشاشة، محلي لصاحبه فقط).
 */

export type ReportType =
  "course-attendance" | "student-absence" | "section-lists" | "exam-schedule" | "department-stats";

export type ReportParam = "course" | "student" | "department";

export interface ReportDef {
  type: ReportType;
  title: string;
  description: string;
  param: ReportParam;
}

export const REPORT_DEFS: readonly ReportDef[] = [
  {
    type: "course-attendance",
    title: "حضور مقرر",
    description: "حاضر وغائب ومتأخر ومعذور ونسبتا الحضور والغياب من سجلات معتمدة.",
    param: "course",
  },
  {
    type: "student-absence",
    title: "غياب طالب",
    description: "مجموع سجلات الطالب المعتمدة وغيابه ونسبة الغياب عبر شعبه.",
    param: "student",
  },
  {
    type: "section-lists",
    title: "قوائم شعب قسم",
    description: "عدد المسجلين فعليًا في كل شعبة من شعب القسم ومجموعهم.",
    param: "department",
  },
  {
    type: "exam-schedule",
    title: "جداول اختبارات قسم",
    description: "اختبارات مقررات القسم غير الملغاة مرتبة زمنيًا.",
    param: "department",
  },
  {
    type: "department-stats",
    title: "إحصاءات قسم",
    description: "ملخص القسم: مقررات وشعب ومسجلون وحضور، وتفصيل كل مقرر.",
    param: "department",
  },
];

export const reportDef = (type: string): ReportDef | null =>
  REPORT_DEFS.find((d) => d.type === type) ?? null;

export interface ReportSummaryItem {
  label: string;
  value: string;
}

export interface GeneratedReport {
  type: ReportType;
  title: string;
  generatedAt: string;
  scopeLabel: string;
  inputsLabel: string;
  summary: ReportSummaryItem[];
  table: { columns: string[]; rows: Array<Array<string | number>> } | null;
  empty: boolean;
}

type Row = Record<string, unknown>;

const num = (row: Row, key: string): number =>
  typeof row[key] === "number" ? (row[key] as number) : 0;
const str = (row: Row, key: string): string =>
  typeof row[key] === "string" ? (row[key] as string) : "";
const rowsOf = (row: Row, key: string): Row[] =>
  Array.isArray(row[key]) ? (row[key] as Row[]) : [];
const pct = (value: number): string => `${value}%`;

/** تشكيل مخرجات الخدمة الخام إلى عرض عربي موحد للشاشة والتصدير والطباعة. */
export function shapeReport(
  type: ReportType,
  data: Row,
  labels: { scopeLabel: string; inputsLabel: string },
): GeneratedReport {
  const def = reportDef(type) as ReportDef;
  const meta = (data.meta ?? {}) as Row;
  const base = {
    type,
    title: def.title,
    generatedAt: str(meta, "generatedAt"),
    scopeLabel: labels.scopeLabel,
    inputsLabel: labels.inputsLabel,
  };
  switch (type) {
    case "course-attendance":
      return {
        ...base,
        empty: num(data, "total") === 0,
        summary: [
          { label: "إجمالي السجلات المعتمدة", value: String(num(data, "total")) },
          { label: "حاضر", value: String(num(data, "present")) },
          { label: "غائب", value: String(num(data, "absent")) },
          { label: "متأخر", value: String(num(data, "late")) },
          { label: "معذور", value: String(num(data, "excused")) },
          { label: "نسبة الحضور", value: pct(num(data, "attendanceRate")) },
          { label: "نسبة الغياب", value: pct(num(data, "absenceRate")) },
        ],
        table: null,
      };
    case "student-absence":
      return {
        ...base,
        empty: num(data, "total") === 0,
        summary: [
          { label: "إجمالي السجلات المعتمدة", value: String(num(data, "total")) },
          { label: "غياب", value: String(num(data, "absent")) },
          { label: "نسبة الغياب", value: pct(num(data, "absenceRate")) },
        ],
        table: null,
      };
    case "section-lists": {
      const sections = rowsOf(data, "sections");
      return {
        ...base,
        empty: sections.length === 0,
        summary: [
          { label: "الشعب", value: String(sections.length) },
          { label: "إجمالي المسجلين فعليًا", value: String(num(data, "totalEnrolled")) },
        ],
        table: {
          columns: ["الشعبة", "المقرر", "المسجلون فعليًا"],
          rows: sections.map((s) => [str(s, "sectionId"), str(s, "courseId"), num(s, "enrolled")]),
        },
      };
    }
    case "exam-schedule": {
      const exams = rowsOf(data, "exams");
      return {
        ...base,
        empty: exams.length === 0,
        summary: [{ label: "الاختبارات غير الملغاة", value: String(num(data, "total")) }],
        table: {
          columns: ["المقرر", "يبدأ في", "الحالة"],
          rows: exams.map((e) => [str(e, "courseId"), str(e, "startsAt"), str(e, "status")]),
        },
      };
    }
    case "department-stats": {
      const perCourse = rowsOf(data, "perCourse");
      return {
        ...base,
        empty: num(data, "sections") === 0,
        summary: [
          { label: "المقررات", value: String(num(data, "courses")) },
          { label: "الشعب", value: String(num(data, "sections")) },
          { label: "إجمالي المسجلين فعليًا", value: String(num(data, "totalEnrolled")) },
          { label: "سجلات الحضور المعتمدة", value: String(num(data, "attendanceRecords")) },
          { label: "حاضر", value: String(num(data, "present")) },
          { label: "غائب", value: String(num(data, "absent")) },
          { label: "نسبة الحضور", value: pct(num(data, "attendanceRate")) },
          { label: "نسبة الغياب", value: pct(num(data, "absenceRate")) },
        ],
        table: {
          columns: ["المقرر", "السجلات", "حاضر", "غائب", "نسبة الحضور", "نسبة الغياب"],
          rows: perCourse.map((c) => [
            str(c, "courseId"),
            num(c, "total"),
            num(c, "present"),
            num(c, "absent"),
            pct(num(c, "attendanceRate")),
            pct(num(c, "absenceRate")),
          ]),
        },
      };
    }
  }
}

const csvCell = (value: string | number): string => {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** CSV عربي: BOM لقراءة Excel للعربية، وترويسة رسمية قبل الأرقام. */
export function buildCsv(report: GeneratedReport): string {
  const lines: string[][] = [
    ["UniAxis — نظام إدارة الجامعة"],
    [report.title],
    ["النطاق", report.scopeLabel],
    ["المعايير", report.inputsLabel],
    ["تاريخ التوليد", report.generatedAt],
    [],
    ...report.summary.map((item) => [item.label, item.value]),
  ];
  if (report.table) {
    lines.push([], report.table.columns, ...report.table.rows.map((r) => r.map(String)));
  }
  return "\uFEFF" + lines.map((line) => line.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** صفوف التصدير الجدولي (XLSX) بنفس محتوى CSV. */
export function exportRows(report: GeneratedReport): string[][] {
  const lines: string[][] = [
    ["UniAxis — نظام إدارة الجامعة"],
    [report.title],
    ["النطاق", report.scopeLabel],
    ["المعايير", report.inputsLabel],
    ["تاريخ التوليد", report.generatedAt],
    [],
    ...report.summary.map((item) => [item.label, item.value]),
  ];
  if (report.table) {
    lines.push([], report.table.columns, ...report.table.rows.map((r) => r.map(String)));
  }
  return lines;
}

/** اسم ملف واضح: نوع التقرير وتاريخ توليده. */
export function exportFileName(type: ReportType, generatedAt: string, ext: "csv" | "xlsx"): string {
  const day = generatedAt.slice(0, 10) || "report";
  return `uniaxis-${type}-${day}.${ext}`;
}

/* قوالب شخصية وآخر تقارير — تحويلات نقية، التخزين محلي في الشاشة. */

export interface ReportTemplate {
  id: string;
  name: string;
  type: ReportType;
  params: Record<string, string>;
  createdAt: string;
}

export interface RecentReport {
  type: ReportType;
  params: Record<string, string>;
  at: string;
}

const isTemplate = (value: unknown): value is ReportTemplate => {
  if (typeof value !== "object" || value === null) return false;
  const t = value as Row;
  return (
    typeof t.id === "string" &&
    typeof t.name === "string" &&
    typeof t.type === "string" &&
    reportDef(t.type) !== null &&
    typeof t.params === "object" &&
    t.params !== null
  );
};

export function parseTemplates(raw: string | null): ReportTemplate[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isTemplate) : [];
  } catch {
    return [];
  }
}

export function upsertTemplate(
  list: readonly ReportTemplate[],
  template: ReportTemplate,
): ReportTemplate[] {
  const rest = list.filter((t) => t.id !== template.id);
  return [...rest, template];
}

export function renameTemplate(
  list: readonly ReportTemplate[],
  id: string,
  name: string,
): ReportTemplate[] {
  return list.map((t) => (t.id === id ? { ...t, name } : t));
}

export function deleteTemplate(list: readonly ReportTemplate[], id: string): ReportTemplate[] {
  return list.filter((t) => t.id !== id);
}

/** تطبيق قالب بنسخة: تعديل المعايير قبل التوليد لا يمس الأصل. */
export function applyTemplate(template: ReportTemplate): {
  type: ReportType;
  params: Record<string, string>;
} {
  return { type: template.type, params: { ...template.params } };
}

export function parseRecent(raw: string | null): RecentReport[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is RecentReport =>
        typeof r === "object" &&
        r !== null &&
        typeof (r as Row).type === "string" &&
        reportDef((r as Row).type as string) !== null &&
        typeof (r as Row).params === "object",
    );
  } catch {
    return [];
  }
}

export function pushRecent(
  list: readonly RecentReport[],
  entry: RecentReport,
  max = 5,
): RecentReport[] {
  const key = (r: RecentReport) => `${r.type}:${JSON.stringify(r.params)}`;
  return [entry, ...list.filter((r) => key(r) !== key(entry))].slice(0, max);
}

import * as XLSX from "xlsx";
import { describe, expect, it, vi } from "vitest";
import { REQUIRED_COLUMNS } from "./doctor-import.service";
import { REQUIRED_IMPORT_HEADERS } from "./student-import.service";
import {
  buildExportCsv,
  buildTemplateCsv,
  exportEntity,
  IMPORT_TEMPLATES,
  parseExportFormat,
  type ExportAuditEntry,
  type ExportRepository,
  type ExportRow,
} from "./export.service";

/**
 * اختبارات خدمة التصدير (§3.5): تصدير مطابق للبيانات لحظة التوليد،
 * تقييد نطاق القسم، رفض قسم خارج النطاق، تسجيل التدقيق قبل التسليم
 * وإيقاف التصدير عند فشله، وقوالب مطابقة لترويسات الاستيراد القائمة.
 */

const DEPT_IT = "dept-it";
const DEPT_CS = "dept-cs";

function studentRow(number: string, departmentId: string | null): ExportRow {
  return {
    departmentId,
    values: {
      student_number: number,
      full_name: `طالب ${number}`,
      department: departmentId === DEPT_IT ? "تقنية المعلومات" : "علوم الحاسوب",
      major: "تقنية المعلومات",
      level: 2,
      email: `s${number}@uniaxis.edu`,
      phone: "770000000",
      academic_status: "active",
    },
  };
}

function makeRepo(rows: ExportRow[]): ExportRepository & { audits: ExportAuditEntry[] } {
  const audits: ExportAuditEntry[] = [];
  return {
    audits,
    list: vi.fn(async () => rows),
    recordAudit: vi.fn(async (entry: ExportAuditEntry) => {
      audits.push(entry);
    }),
  };
}

describe("تصدير مطابق لحظة التوليد", () => {
  it("CSV يطابق الصفوف والأعمدة حرفيًا مع BOM وفرز برقم الطالب", async () => {
    const repo = makeRepo([studentRow("20260002", DEPT_IT), studentRow("20260001", DEPT_IT)]);
    const result = await exportEntity(
      {
        entity: "students",
        format: "csv",
        actorId: "actor-1",
        scope: { kind: "all" },
        now: new Date("2026-12-26T12:00:00Z"),
      },
      repo,
    );
    expect(result.fileName).toBe("students-export-2026-12-26.csv");
    expect(result.rowCount).toBe(2);
    expect(result.body).toBe(
      "\uFEFF" +
        "student_number,full_name,department,major,level,email,phone,academic_status\n" +
        "20260001,طالب 20260001,تقنية المعلومات,تقنية المعلومات,2,s20260001@uniaxis.edu,770000000,active\n" +
        "20260002,طالب 20260002,تقنية المعلومات,تقنية المعلومات,2,s20260002@uniaxis.edu,770000000,active\n",
    );
  });

  it("XLSX يُقرأ راجعًا بنفس الترويسات والصفوف", async () => {
    const repo = makeRepo([
      {
        departmentId: DEPT_IT,
        values: {
          course_code: "IT101",
          title: "مقدمة تقنية المعلومات",
          title_en: "Intro to IT",
          department: "تقنية المعلومات",
          credit_hours: 3,
          course_type: "theory",
          academic_level: 1,
          status: "active",
        },
      },
    ]);
    const result = await exportEntity(
      { entity: "courses", format: "xlsx", actorId: "actor-1", scope: { kind: "all" } },
      repo,
    );
    const workbook = XLSX.read(result.body as Buffer, { type: "buffer" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as unknown[][];
    expect(aoa[0]).toEqual([
      "course_code",
      "title",
      "title_en",
      "department",
      "credit_hours",
      "course_type",
      "academic_level",
      "status",
    ]);
    expect(aoa[1]).toEqual([
      "IT101",
      "مقدمة تقنية المعلومات",
      "Intro to IT",
      "تقنية المعلومات",
      3,
      "theory",
      1,
      "active",
    ]);
  });

  it("يهرّب الفواصل وعلامات الاقتباس ويحرس حقن الصيغ", () => {
    const csv = buildExportCsv("doctors", [
      {
        departmentId: DEPT_IT,
        values: {
          employee_number: "DOC-1",
          full_name: '=HYPERLINK("x")',
          department: "تقنية, المعلومات",
          academic_degree: "أستاذ",
          specialization: 'قال "نعم"',
          email: "d@uniaxis.edu",
          phone: "+967770000000",
          academic_status: "active",
        },
      },
    ]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain(`"تقنية, المعلومات"`);
    expect(csv).toContain(`"قال ""نعم"""`);
    expect(csv).toContain(`'+967770000000`);
  });

  it("قائمة فارغة تصدّر الترويسات فقط بلا صفوف مختلقة", async () => {
    const repo = makeRepo([]);
    const result = await exportEntity(
      { entity: "doctors", format: "csv", actorId: "actor-1", scope: { kind: "all" } },
      repo,
    );
    expect(result.rowCount).toBe(0);
    expect(result.body).toBe(
      "\uFEFFemployee_number,full_name,department,academic_degree,specialization,email,phone,academic_status\n",
    );
  });
});

describe("تقييد الصلاحيات ونطاق القسم", () => {
  it("المشرف يرى قسمه فقط، وصف بلا قسم لا يخرج له", async () => {
    const repo = makeRepo([
      studentRow("20260001", DEPT_IT),
      studentRow("20260002", DEPT_CS),
      studentRow("20260003", null),
    ]);
    const result = await exportEntity(
      {
        entity: "students",
        format: "csv",
        actorId: "sup-1",
        scope: { kind: "departments", departmentIds: [DEPT_IT] },
      },
      repo,
    );
    expect(result.rowCount).toBe(1);
    expect(result.body).toContain("20260001");
    expect(result.body).not.toContain("20260002");
    expect(result.body).not.toContain("20260003");
  });

  it("طلب قسم خارج النطاق يُرفض 403 قبل قراءة البيانات", async () => {
    const repo = makeRepo([studentRow("20260001", DEPT_CS)]);
    await expect(
      exportEntity(
        {
          entity: "students",
          format: "csv",
          actorId: "sup-1",
          scope: { kind: "departments", departmentIds: [DEPT_IT] },
          departmentId: DEPT_CS,
        },
        repo,
      ),
    ).rejects.toMatchObject({ httpStatus: 403 });
    expect(repo.list).not.toHaveBeenCalled();
    expect(repo.audits).toHaveLength(0);
  });

  it("تصفية قسم داخل النطاق تعمل للمدير والمشرف", async () => {
    const repo = makeRepo([studentRow("20260001", DEPT_IT), studentRow("20260002", DEPT_CS)]);
    const result = await exportEntity(
      {
        entity: "students",
        format: "csv",
        actorId: "admin-1",
        scope: { kind: "all" },
        departmentId: DEPT_CS,
      },
      repo,
    );
    expect(result.rowCount).toBe(1);
    expect(result.body).toContain("20260002");
  });

  it("صيغة غير معتمدة تُرفض قبل أي عمل", () => {
    expect(parseExportFormat(null)).toBe("csv");
    expect(parseExportFormat("xlsx")).toBe("xlsx");
    expect(() => parseExportFormat("pdf")).toThrowError(
      expect.objectContaining({ httpStatus: 422 }),
    );
  });
});

describe("التسجيل في سجل الأنشطة", () => {
  it("كل تصدير يُسجَّل بالمنفّذ والكيان والصيغة وعدد الصفوف", async () => {
    const repo = makeRepo([studentRow("20260001", DEPT_IT)]);
    const result = await exportEntity(
      { entity: "students", format: "xlsx", actorId: "actor-9", scope: { kind: "all" } },
      repo,
    );
    expect(repo.audits).toHaveLength(1);
    expect(repo.audits[0]).toMatchObject({
      exportId: result.exportId,
      actorId: "actor-9",
      entity: "students",
      format: "xlsx",
      rowCount: 1,
      departmentId: null,
    });
  });

  it("فشل التسجيل يوقف التصدير فلا يخرج ملف غير مسجل", async () => {
    const repo: ExportRepository = {
      list: async () => [studentRow("20260001", DEPT_IT)],
      recordAudit: async () => {
        throw new Error("audit down");
      },
    };
    await expect(
      exportEntity(
        { entity: "students", format: "csv", actorId: "actor-1", scope: { kind: "all" } },
        repo,
      ),
    ).rejects.toThrow("audit down");
  });
});

describe("قوالب الاستيراد §3.1", () => {
  it("قالب الطلاب يطابق ترويسات الاستيراد القائمة حرفيًا", () => {
    expect(IMPORT_TEMPLATES.students.columns.map((c) => c.name)).toEqual([
      ...REQUIRED_IMPORT_HEADERS,
    ]);
    expect(buildTemplateCsv("students").split("\n")[0]).toBe(
      "\uFEFF" + REQUIRED_IMPORT_HEADERS.join(","),
    );
  });

  it("قالب الدكاترة يطابق أعمدة الاستيراد القائمة حرفيًا", () => {
    expect(IMPORT_TEMPLATES.doctors.columns.map((c) => c.name)).toEqual([...REQUIRED_COLUMNS]);
  });

  it("قالب المقررات الجديد بأعمدة إلزامية وقيم مقبولة وصف مثال موسوم", () => {
    const template = IMPORT_TEMPLATES.courses;
    expect(template.columns.filter((c) => c.required).map((c) => c.name)).toEqual([
      "course_code",
      "title",
      "department",
      "credit_hours",
      "academic_level",
    ]);
    for (const column of template.columns) {
      expect(column.acceptedValues.length).toBeGreaterThan(0);
    }
    const csv = buildTemplateCsv("courses");
    expect(csv).toContain("course_code,title,title_en,department,credit_hours");
    expect(csv).toContain("(مثال)");
  });
});

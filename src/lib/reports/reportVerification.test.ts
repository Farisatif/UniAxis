import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { scopeFromActor } from "@/lib/api/departmentIsolation";
import { createReportsGenerateHandler } from "@/lib/api/reports";
import { createReportService, percent, type ReportRepository } from "./reportService";
import { buildCsv, exportRows, parseRecent, parseTemplates, shapeReport } from "./reportView";

/**
 * اختبار التقارير — طبقة تحقق ببيانات مرجعية محسوبة يدويًا
 * (مهمة «اختبار التقارير»، 1 يناير 2027). كل قيمة متوقعة هنا
 * حُسبت باليد قبل التنفيذ من الجدول المرجعي التالي، لا من
 * مخرجات الخدمة:
 *
 * القسم D1: مقرر C1 بشعبتين S1 وS2، مقرر C2 بشعبة S3،
 * مقرر C3 بشعبة S4 فارغة تمامًا. قسم آخر D2: مقرر C9 شعبة S9.
 *
 * حضور معتمد: S1 حاضر4 متأخر1 غائب2 معذور1 (=8)،
 * S2 حاضر2 غائب1 (=3) فيكون C1: إجمالي11 حاضر6 متأخر1
 * غائب3 معذور1، نسبة حضور (6+1)/11=63.64٪، غياب 3/11=27.27٪.
 * S3 حاضر1 متأخر1 غائب1 معذور1 (=4): حضور 2/4=50٪ غياب 25٪.
 * C3 صفر سجلات: النسبتان 0. القسم D1: إجمالي15 حاضر7 متأخر2
 * غائب4 معذور2؛ الحضور الصحيح بتعريف تقرير المقرر
 * (حاضر+متأخر)/إجمالي = 9/15 = 60٪، والغياب 4/15 = 26.67٪.
 * سجل غياب غير معتمد للطالب st-A في S3 لا يُحتسب.
 * الطالب st-A معتمدًا: حاضر وغائب في S1، متأخر في S3،
 * غائب في S9 (قسم آخر) = إجمالي4 غياب2 نسبة 50٪.
 *
 * تسجيلات: S1 مسجل3 منسحب1 مكتمل1، S2 مسجل2،
 * S3 مسجل1 ملغي1، S4 صفر؛ قوائم D1 = [3,2,1,0] مجموعها 6.
 *
 * اختبارات D1: مجدول 2027-01-15 (C1)، مجدول 2027-02-01 (C2)،
 * ملغي 2027-01-01، مسودة 2027-03-01، مكتمل 2026-12-01.
 * المتوقع: استبعاد الملغي فقط وترتيب زمني تصاعدي للباقي
 * الأربعة (المسودة والمكتمل داخلان بتصميم الخدمة الحالي).
 */
const rec = (sectionId: string, status: string, studentId = "st-x", approved = true) => ({
  studentId,
  sectionId,
  status,
  approved,
});
const repeat = (n: number, row: ReturnType<typeof rec>) =>
  Array.from({ length: n }, () => ({ ...row }));

const referenceRepo: ReportRepository = {
  async listSections(courseId, departmentId) {
    return [
      { id: "S1", courseId: "C1", departmentId: "D1" },
      { id: "S2", courseId: "C1", departmentId: "D1" },
      { id: "S3", courseId: "C2", departmentId: "D1" },
      { id: "S4", courseId: "C3", departmentId: "D1" },
      { id: "S9", courseId: "C9", departmentId: "D2" },
    ]
      .filter((s) => !courseId || s.courseId === courseId)
      .filter((s) => !departmentId || s.departmentId === departmentId);
  },
  async listEnrollments(sectionIds) {
    return [
      ...repeat(3, { studentId: "a", sectionId: "S1", status: "enrolled" } as never),
      { studentId: "b", sectionId: "S1", status: "withdrawn" },
      { studentId: "c", sectionId: "S1", status: "completed" },
      ...repeat(2, { studentId: "d", sectionId: "S2", status: "enrolled" } as never),
      { studentId: "e", sectionId: "S3", status: "enrolled" },
      { studentId: "f", sectionId: "S3", status: "cancelled" },
    ].filter((e) => sectionIds.includes(e.sectionId));
  },
  async listAttendance(sectionIds) {
    return [
      rec("S1", "present", "st-A"),
      ...repeat(3, rec("S1", "present")),
      rec("S1", "late"),
      rec("S1", "absent", "st-A"),
      rec("S1", "absent"),
      rec("S1", "excused"),
      ...repeat(2, rec("S2", "present")),
      rec("S2", "absent"),
      rec("S3", "present"),
      rec("S3", "late", "st-A"),
      rec("S3", "absent"),
      rec("S3", "excused"),
      rec("S3", "absent", "st-A", false),
      rec("S9", "absent", "st-A"),
      rec("S9", "present"),
    ].filter((r) => sectionIds.includes(r.sectionId));
  },
  async listExams(departmentId) {
    return [
      {
        id: "e2",
        courseId: "C2",
        departmentId: "D1",
        startsAt: "2027-02-01T08:00:00Z",
        status: "scheduled",
      },
      {
        id: "e1",
        courseId: "C1",
        departmentId: "D1",
        startsAt: "2027-01-15T08:00:00Z",
        status: "scheduled",
      },
      {
        id: "e3",
        courseId: "C1",
        departmentId: "D1",
        startsAt: "2027-01-01T08:00:00Z",
        status: "cancelled",
      },
      {
        id: "e4",
        courseId: "C2",
        departmentId: "D1",
        startsAt: "2027-03-01T08:00:00Z",
        status: "draft",
      },
      {
        id: "e5",
        courseId: "C1",
        departmentId: "D1",
        startsAt: "2026-12-01T08:00:00Z",
        status: "completed",
      },
      {
        id: "e9",
        courseId: "C9",
        departmentId: "D2",
        startsAt: "2027-01-20T08:00:00Z",
        status: "scheduled",
      },
    ].filter((e) => !departmentId || e.departmentId === departmentId);
  },
};

const svc = () => createReportService(referenceRepo);

describe("بيانات مرجعية: متوقع يدوي مقابل فعلي", () => {
  it("حضور مقرر C1: مجاميع ونسب مطابقة للحساب اليدوي", async () => {
    const r = await svc().courseAttendanceReport("C1");
    expect(r).toMatchObject({
      total: 11,
      present: 6,
      late: 1,
      absent: 3,
      excused: 1,
      attendanceRate: 63.64,
      absenceRate: 27.27,
    });
    expect(r.present + r.late + r.absent + r.excused).toBe(r.total);
  });

  it("مقرر فارغ C3: أصفار صريحة بلا قسمة على صفر", async () => {
    const r = await svc().courseAttendanceReport("C3");
    expect(r).toMatchObject({ total: 0, present: 0, absent: 0, attendanceRate: 0, absenceRate: 0 });
    const shaped = shapeReport("course-attendance", r as never, {
      scopeLabel: "قسم D1",
      inputsLabel: "مقرر C3",
    });
    expect(shaped.empty).toBe(true);
  });

  it("غياب طالب: المعتمد فقط، وعبر الأقسام كلها", async () => {
    const r = await svc().studentAbsenceReport("st-A");
    expect(r).toMatchObject({ total: 4, absent: 2, absenceRate: 50 });
    const none = await svc().studentAbsenceReport("st-unknown");
    expect(none).toMatchObject({ total: 0, absent: 0, absenceRate: 0 });
  });

  it("قوائم شعب: المسجل فعليًا فقط وشعبة فارغة بصفر", async () => {
    const r = await svc().sectionListsReport("D1", ["D1"]);
    expect(r.sections.map((s) => [s.sectionId, s.enrolled])).toEqual([
      ["S1", 3],
      ["S2", 2],
      ["S3", 1],
      ["S4", 0],
    ]);
    expect(r.totalEnrolled).toBe(6);
  });

  it("جداول اختبارات: الملغي مستبعد والترتيب زمني والمسودة والمكتمل داخلان", async () => {
    const r = await svc().examScheduleReport("D1", ["D1"]);
    expect(r.total).toBe(4);
    expect(r.exams.map((e) => e.id)).toEqual(["e5", "e1", "e2", "e4"]);
  });

  it("إحصاءات قسم: المجاميع تساوي مجموع المقررات", async () => {
    const r = await svc().departmentStatsReport("D1", ["D1"]);
    expect(r).toMatchObject({
      courses: 3,
      sections: 4,
      totalEnrolled: 6,
      attendanceRecords: 15,
      present: 7,
      absent: 4,
      absenceRate: 26.67,
    });
    expect(r.perCourse.map((c) => [c.courseId, c.total, c.attendanceRate])).toEqual([
      ["C1", 11, 63.64],
      ["C2", 4, 50],
      ["C3", 0, 0],
    ]);
  });

  it("عيب معروف RPT-01: نسبة حضور القسم تستبعد المتأخر خلافًا لتقرير المقرر", async () => {
    const r = await svc().departmentStatsReport("D1", ["D1"]);
    // المتوقع بتعريف تقرير المقرر (حاضر+متأخر)/إجمالي = 9/15 = 60.
    // الفعلي الحالي present/total = 7/15 = 46.67. يُثبَّت هنا
    // كعيب موثق في docs/REPORTS_TESTING.md لا كسلوك مرغوب؛
    // إصلاحه في مهمة خدمة التقارير المالكة، وعندها ينقلب هذا
    // الاختبار إلى 60.
    expect(r.attendanceRate).toBe(46.67);
    expect(r.attendanceRate).not.toBe(60);
  });

  it("تقريب النسب: حدود ثلث وثمن وصفر وكامل", () => {
    expect(percent(1, 3)).toBe(33.33);
    expect(percent(2, 3)).toBe(66.67);
    expect(percent(1, 8)).toBe(12.5);
    expect(percent(0, 0)).toBe(0);
    expect(percent(5, 5)).toBe(100);
    expect(percent(0, 7)).toBe(0);
  });

  it("عيب معروف RPT-02: حالة حضور مجهولة تدخل الإجمالي بلا خانة", async () => {
    const repo: ReportRepository = {
      ...referenceRepo,
      async listAttendance() {
        return [rec("S1", "present"), rec("S1", "mystery-status")];
      },
    };
    const r = await createReportService(repo).courseAttendanceReport("C1");
    expect(r.total).toBe(2);
    // مجموع الخانات 1 لا 2: سجل مجهول يضيع من التفصيل بصمت.
    expect(r.present + r.late + r.absent + r.excused).toBe(1);
  });

  it("فجوة معروفة RPT-06: تسجيل مكرر لنفس الطالب يُعدّ مرتين", async () => {
    const repo: ReportRepository = {
      ...referenceRepo,
      async listEnrollments() {
        return [
          { studentId: "dup", sectionId: "S1", status: "enrolled" },
          { studentId: "dup", sectionId: "S1", status: "enrolled" },
        ];
      },
    };
    const r = await createReportService(repo).sectionListsReport("D1", ["D1"]);
    // الخدمة تعدّ الصفوف؛ منع التكرار معتمد على قيد قاعدة
    // بيانات غير موجود في ملفات supabase الحالية.
    expect(r.sections[0].enrolled).toBe(2);
  });
});

const handlerDeps = {
  authorize: async () => scopeFromActor("user-1", ["supervisor"], ["D1", "D-empty"]),
  grants: async () => new Set(["reports:view", "reports:export"]),
  service: () => createReportService(referenceRepo),
  listDepartments: async () => [
    { id: "D1", label: "تقنية المعلومات" },
    { id: "D-empty", label: "قسم فارغ" },
  ],
  listCourses: async () => [{ id: "C1", label: "قواعد البيانات", departmentId: "D1" }],
  listStudents: async () => [],
  studentInfo: async () => null,
  ownedCourseIds: async () => [],
};
const req = (path: string) => new NextRequest(`http://localhost${path}`, { method: "GET" });
const ctx = { params: Promise.resolve({}) };

describe("مرشحات وتصدير عبر المسار", () => {
  it("قسم فارغ داخل النطاق: نتيجة فارغة صريحة لا خطأ", async () => {
    const res = await createReportsGenerateHandler(handlerDeps)(
      req("/api/reports/generate?type=section-lists&departmentId=D-empty"),
      ctx,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.empty).toBe(true);
    expect(body.data.summary).toContainEqual({ label: "إجمالي المسجلين فعليًا", value: "0" });
  });

  it("فجوة معروفة RPT-03: معاملا فترة from/to يُتجاهلان بصمت", async () => {
    const handler = createReportsGenerateHandler(handlerDeps);
    const plain = await (
      await handler(req("/api/reports/generate?type=course-attendance&courseId=C1"), ctx)
    ).json();
    const ranged = await (
      await handler(
        req(
          "/api/reports/generate?type=course-attendance&courseId=C1&from=2027-01-01&to=2027-01-07",
        ),
        ctx,
      )
    ).json();
    // الخدمة بلا نطاق تاريخ بحدود معلنة، لكن تجاهل المعامل
    // بصمت بدل رفضه قد يوهم بتصفية فترة لم تحدث.
    expect(ranged.data.summary).toEqual(plain.data.summary);
  });

  it("صيغة تصدير غير مدعومة pdf تُرفض 422", async () => {
    const res = await createReportsGenerateHandler(handlerDeps)(
      req("/api/reports/generate?type=course-attendance&courseId=C1&format=pdf"),
      ctx,
    );
    expect(res.status).toBe(422);
  });

  it("CSV يطابق الملخص والجدول المعروضين حرفيًا مع BOM واقتباس", async () => {
    const data = await svc().sectionListsReport("D1", ["D1"]);
    const shaped = shapeReport("section-lists", data as never, {
      scopeLabel: 'قسم "تقنية", المعلومات',
      inputsLabel: "القسم: D1\nكل السجلات المعتمدة",
    });
    const csv = buildCsv(shaped);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"قسم ""تقنية"", المعلومات"');
    expect(csv).toContain('"القسم: D1\nكل السجلات المعتمدة"');
    for (const item of shaped.summary) expect(csv).toContain(`${item.label},${item.value}`);
    expect(csv).toContain("الشعبة,المقرر,المسجلون فعليًا");
    expect(csv).toContain("S1,C1,3");
    expect(csv).toContain("S4,C3,0");
    expect(exportRows(shaped).flat()).toContain("S4");
  });

  it("عيب معروف RPT-05: خلية CSV تبدأ بـ= لا تُعقّم من حقن الصيغ", () => {
    const shaped = shapeReport(
      "student-absence",
      { total: 1, absent: 1, absenceRate: 100, meta: { generatedAt: "2027-01-01" } } as never,
      { scopeLabel: "=2+2", inputsLabel: "طالب" },
    );
    // الفعلي الحالي يمرر الصيغة كما هي إلى Excel.
    expect(buildCsv(shaped)).toContain("النطاق,=2+2");
  });

  it("XLSX: ملف سليم يُقرأ راجعًا بنفس أرقام التقرير", async () => {
    const res = await createReportsGenerateHandler(handlerDeps)(
      req("/api/reports/generate?type=section-lists&departmentId=D1&format=xlsx"),
      ctx,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("spreadsheetml");
    expect(res.headers.get("content-disposition")).toContain("uniaxis-section-lists-");
    const buffer = Buffer.from(await res.arrayBuffer());
    expect(buffer.subarray(0, 2).toString()).toBe("PK");
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });
    const flat = rows.flat().map(String);
    expect(flat).toContain("قوائم شعب قسم");
    expect(flat).toContain("S1");
    expect(flat).toContain("6");
  });

  it("قوالب وآخر تقارير: بيانات تالفة تعود فارغة بلا انهيار", () => {
    expect(parseTemplates("{not json")).toEqual([]);
    expect(parseTemplates('[{"id":1}]')).toEqual([]);
    expect(parseRecent("nope")).toEqual([]);
    expect(parseRecent('[{"type":"unknown","params":{}}]')).toEqual([]);
  });

  it("طباعة: قواعد @page وترقيم وإخفاء تنقل موجودة، ولا شعار", () => {
    const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
    const page = readFileSync(join(process.cwd(), "src/app/reports/page.tsx"), "utf8");
    expect(css).toContain("@media print");
    expect(css).toContain("@page");
    expect(css).toContain("counter(page)");
    expect(css).toContain("page-break-inside: avoid");
    expect(page).toContain("print:hidden");
    expect(page).toContain("report-print");
    expect(page).toContain("window.print()");
    // فجوة موثقة RPT-07: الترويسة نصية بلا شعار جامعة/نظام.
    expect(page).not.toMatch(/<img|next\/image/);
  });
});

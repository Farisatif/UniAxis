import { describe, expect, it } from "vitest";
import {
  applyTemplate,
  buildCsv,
  deleteTemplate,
  exportFileName,
  parseRecent,
  parseTemplates,
  pushRecent,
  renameTemplate,
  REPORT_DEFS,
  shapeReport,
  upsertTemplate,
  type ReportTemplate,
} from "./reportView";

/**
 * اختبارات منطق عرض التقارير — مهمة «التقارير» (1 يناير 2027):
 * تشكيل مخرجات خدمة التقارير المعتمدة (PR #89) إلى ملخص وجدول
 * عربي، تصدير CSV سليم العربية، قوالب شخصية وآخر معايير وتقارير
 * حديثة — كلها منطق نقي بلا شبكة.
 */
describe("reportView", () => {
  it("الكتالوج يطابق تقارير الخدمة الخمسة فقط", () => {
    expect(REPORT_DEFS.map((d) => d.type)).toEqual([
      "course-attendance",
      "student-absence",
      "section-lists",
      "exam-schedule",
      "department-stats",
    ]);
  });

  it("حضور مقرر: ملخص بإجماليات ونسب، وفراغ صريح عند صفر سجلات", () => {
    const shaped = shapeReport(
      "course-attendance",
      {
        meta: { inputs: { courseId: "c1" }, generatedAt: "2027-01-01T05:00:00.000Z" },
        total: 3,
        present: 2,
        absent: 1,
        late: 0,
        excused: 0,
        attendanceRate: 66.67,
        absenceRate: 33.33,
      },
      { scopeLabel: "قسم تقنية المعلومات", inputsLabel: "مقرر: قواعد البيانات" },
    );
    expect(shaped.empty).toBe(false);
    expect(shaped.summary).toContainEqual({ label: "إجمالي السجلات المعتمدة", value: "3" });
    expect(shaped.summary).toContainEqual({ label: "نسبة الحضور", value: "66.67%" });
    expect(shaped.generatedAt).toBe("2027-01-01T05:00:00.000Z");

    const empty = shapeReport(
      "course-attendance",
      {
        meta: { inputs: { courseId: "c1" }, generatedAt: "2027-01-01T05:00:00.000Z" },
        total: 0,
        present: 0,
        absent: 0,
        late: 0,
        excused: 0,
        attendanceRate: 0,
        absenceRate: 0,
      },
      { scopeLabel: "قسم", inputsLabel: "مقرر" },
    );
    expect(empty.empty).toBe(true);
  });

  it("قوائم شعب وجداول اختبارات وإحصاءات قسم: جداول تفصيلية", () => {
    const lists = shapeReport(
      "section-lists",
      {
        meta: { inputs: { departmentId: "d1" }, generatedAt: "2027-01-01T05:00:00.000Z" },
        sections: [{ sectionId: "s1", courseId: "c1", enrolled: 30 }],
        totalEnrolled: 30,
      },
      { scopeLabel: "قسم تقنية المعلومات", inputsLabel: "القسم: تقنية المعلومات" },
    );
    expect(lists.table?.rows).toEqual([["s1", "c1", 30]]);
    expect(lists.summary).toContainEqual({ label: "إجمالي المسجلين فعليًا", value: "30" });

    const exams = shapeReport(
      "exam-schedule",
      {
        meta: { inputs: { departmentId: "d1" }, generatedAt: "2027-01-01T05:00:00.000Z" },
        exams: [
          {
            id: "e1",
            courseId: "c1",
            departmentId: "d1",
            startsAt: "2027-01-10T08:00:00.000Z",
            status: "scheduled",
          },
        ],
        total: 1,
      },
      { scopeLabel: "قسم", inputsLabel: "القسم" },
    );
    expect(exams.table?.rows[0][0]).toBe("c1");
    expect(exams.empty).toBe(false);
  });

  it("CSV عربي بـBOM وترويسة رسمية واقتباس سليم، واسم ملف واضح", () => {
    const shaped = shapeReport(
      "student-absence",
      {
        meta: { inputs: { studentId: "st1" }, generatedAt: "2027-01-01T05:00:00.000Z" },
        total: 10,
        absent: 2,
        absenceRate: 20,
      },
      { scopeLabel: 'قسم "تقنية"', inputsLabel: "طالب: أحمد" },
    );
    const csv = buildCsv(shaped);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("UniAxis");
    expect(csv).toContain("غياب طالب");
    expect(csv).toContain('"قسم ""تقنية"""');
    expect(exportFileName("student-absence", "2027-01-01T05:00:00.000Z", "csv")).toBe(
      "uniaxis-student-absence-2027-01-01.csv",
    );
  });

  it("القوالب الشخصية: حفظ وتطبيق بنسخة وإعادة تسمية وحذف دون مساس بالأصل", () => {
    const template: ReportTemplate = {
      id: "t1",
      name: "حضور شهري",
      type: "department-stats",
      params: { departmentId: "d1" },
      createdAt: "2027-01-01T05:00:00.000Z",
    };
    let list = upsertTemplate([], template);
    list = upsertTemplate(list, { ...template, name: "حضور قسمي" });
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe("حضور قسمي");

    const applied = applyTemplate(list[0]);
    applied.params.departmentId = "d2";
    expect(list[0].params.departmentId).toBe("d1");

    list = renameTemplate(list, "t1", "اسم جديد");
    expect(list[0].name).toBe("اسم جديد");
    expect(deleteTemplate(list, "t1")).toEqual([]);
    expect(parseTemplates("not-json")).toEqual([]);
    expect(parseTemplates(JSON.stringify(list))).toEqual(list);
  });

  it("آخر التقارير: الأحدث أولًا بلا تكرار وبحد أقصى", () => {
    let recent = pushRecent([], { type: "exam-schedule", params: { departmentId: "d1" }, at: "1" });
    recent = pushRecent(recent, { type: "section-lists", params: { departmentId: "d1" }, at: "2" });
    recent = pushRecent(recent, { type: "exam-schedule", params: { departmentId: "d1" }, at: "3" });
    expect(recent.map((r) => r.type)).toEqual(["exam-schedule", "section-lists"]);
    expect(recent[0].at).toBe("3");
    expect(parseRecent(null)).toEqual([]);
  });
});

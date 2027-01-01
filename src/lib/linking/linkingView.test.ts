import { describe, expect, it } from "vitest";
import {
  parseImport,
  planBatchLinking,
  rollbackTargets,
  unlinkedEligible,
  type LinkingData,
} from "./linkingView";

/**
 * بيانات مرجعية: قسم D1 مستوى 2، مقرران مستحقان C2 (متطلبه C1)
 * وC3، شعبتان لكل مقرر بسعة 2. أربعة طلاب نشطون اجتازوا C1،
 * وخامس لم يجتز، وسادس موقوف أكاديميًا.
 */
function fixture(): LinkingData {
  const students = ["S1", "S2", "S3", "S4", "S5", "S6"].map((n, i) => ({
    id: `st-${n}`,
    studentNumber: `2026${100 + i}`,
    name: `طالب ${n}`,
    departmentId: "D1",
    level: 2,
    academicStatus: n === "S6" ? "suspended" : "active",
  }));
  return {
    students,
    courses: [
      {
        id: "C1",
        code: "CS101",
        title: "أساسيات",
        departmentId: "D1",
        level: 1,
        creditHours: 3,
        status: "active",
        prerequisiteIds: [],
      },
      {
        id: "C2",
        code: "CS201",
        title: "هياكل بيانات",
        departmentId: "D1",
        level: 2,
        creditHours: 3,
        status: "active",
        prerequisiteIds: ["C1"],
      },
      {
        id: "C3",
        code: "CS202",
        title: "قواعد بيانات",
        departmentId: "D1",
        level: 2,
        creditHours: 3,
        status: "active",
        prerequisiteIds: [],
      },
    ],
    sections: [
      { id: "sec-C1", courseId: "C1", termId: "T0", code: "A", capacity: 40, status: "active" },
      { id: "sec-C2a", courseId: "C2", termId: "T1", code: "A", capacity: 3, status: "active" },
      { id: "sec-C2b", courseId: "C2", termId: "T1", code: "B", capacity: 3, status: "active" },
      { id: "sec-C3a", courseId: "C3", termId: "T1", code: "A", capacity: 3, status: "active" },
      { id: "sec-C3b", courseId: "C3", termId: "T1", code: "B", capacity: 3, status: "active" },
    ],
    enrollments: ["S1", "S2", "S3", "S4", "S6"].map((n) => ({
      id: `en-${n}-C1`,
      studentId: `st-${n}`,
      sectionId: "sec-C1",
      status: "completed",
    })),
  };
}

describe("ربط الطلاب بالمقررات — 3.6", () => {
  it("دفعة كاملة بتوزيع متوازن على الشعب بسعتها وملخص قبل التنفيذ", () => {
    const plan = planBatchLinking(fixture(), { departmentId: "D1", level: 2, termId: "T1" });
    // 4 مؤهلون كليًا + S5 لمقرر واحد = 9 روابط موزعة بتوازن على الشعب.
    expect(plan.summary).toMatchObject({ students: 6, courses: 2, sections: 4, links: 9 });
    for (const load of plan.summary.sectionLoads)
      expect(load.load).toBeLessThanOrEqual(load.capacity ?? Infinity);
    const c2 = plan.summary.sectionLoads.filter((l) => l.courseCode === "CS201").map((l) => l.load);
    expect(Math.max(...c2) - Math.min(...c2)).toBeLessThanOrEqual(1);
  });

  it("استبعاد من لم يجتز متطلبًا والموقوف أكاديميًا مع سبب لكلٍّ", () => {
    const plan = planBatchLinking(fixture(), { departmentId: "D1", level: 2, termId: "T1" });
    const s5 = plan.excluded.find((e) => e.studentNumber === "2026104" && e.courseCode === "CS201");
    expect(s5?.reason).toContain("لم يجتز المتطلب السابق");
    const s6 = plan.excluded.filter((e) => e.studentNumber === "2026105");
    expect(s6).toHaveLength(2);
    expect(s6[0].reason).toContain("موقوف أكاديميًا");
    // S5 يُربط بـCS202 الذي لا متطلب له رغم استبعاده من CS201.
    expect(plan.assignments.some((a) => a.studentId === "st-S5" && a.courseId === "C3")).toBe(true);
  });

  it("استيراد صفوف خاطئة ومكررة: الصحيحة تمر والخاطئة بأسباب", () => {
    const text = [
      "2026100,CS201",
      "2026100,CS201",
      "9999999,CS201",
      "2026101,XX999",
      "سطر بلا فاصلة",
      "2026104,CS201",
      "2026101,CS202",
    ].join("\n");
    const rows = parseImport(fixture(), text, "T1");
    expect(rows.filter((r) => r.ok)).toHaveLength(2);
    const reasons = rows.filter((r) => !r.ok).map((r) => r.reason ?? "");
    expect(reasons.some((r) => r.includes("مكرر"))).toBe(true);
    expect(reasons.some((r) => r.includes("رقم طالب غير موجود"))).toBe(true);
    expect(reasons.some((r) => r.includes("رمز مقرر غير موجود"))).toBe(true);
    expect(reasons.some((r) => r.includes("صيغة غير صحيحة"))).toBe(true);
    expect(reasons.some((r) => r.includes("لم يجتز المتطلب"))).toBe(true);
  });

  it("تراجع عن عملية جماعية يلغي روابطها وحدها واستعادة الحالة", () => {
    const data = fixture();
    const plan = planBatchLinking(data, { departmentId: "D1", level: 2, termId: "T1" });
    const created = plan.assignments.map((a, i) => ({
      id: `op-${i}`,
      studentId: a.studentId,
      sectionId: a.sectionId,
      status: "enrolled",
    }));
    const preExisting = {
      id: "pre-1",
      studentId: "st-S1",
      sectionId: "sec-C3a",
      status: "enrolled",
    };
    const targets = rollbackTargets(
      [...data.enrollments, ...created, preExisting],
      created.map((c) => c.id),
    );
    expect(targets).toHaveLength(9);
    expect(targets).not.toContain("pre-1");
    // بعد التراجع لا روابط مفعّلة من العملية، والمستحقون غير مرتبطين.
    const after: LinkingData = {
      ...data,
      enrollments: [...data.enrollments, ...created.map((c) => ({ ...c, status: "cancelled" }))],
    };
    expect(unlinkedEligible(after, "D1", 2, "T1").map((s) => s.studentNumber)).toContain("2026100");
  });

  it("حد الساعات يمنع تجاوز الحد الأقصى", () => {
    const plan = planBatchLinking(fixture(), {
      departmentId: "D1",
      level: 2,
      termId: "T1",
      maxHours: 3,
    });
    expect(plan.assignments.filter((a) => a.studentId === "st-S1")).toHaveLength(1);
    expect(plan.excluded.some((e) => e.reason.includes("الحد الأقصى للساعات"))).toBe(true);
  });
});

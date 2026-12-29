import { describe, expect, it } from "vitest";
import {
  allocationSummary,
  detectExamConflicts,
  examsInPeriod,
  formatCountdown,
  incompleteExams,
  includedCounts,
  nearestExam,
  validateAllocations,
  filterExams,
  isDuplicateExam,
  joinExams,
  proposedConflicts,
  validateExamForm,
  deriveExamType,
  examTitleWithType,
  type ApiExam,
} from "./examView";

const base: ApiExam = {
  id: "e1",
  section_id: "s1",
  title: "اختبار نصفي",
  starts_at: "2026-12-31T10:00:00+03:00",
  ends_at: "2026-12-31T12:00:00+03:00",
  status: "scheduled",
  room_id: "r1",
  instructor_id: "d1",
  student_ids: ["st1"],
};

describe("كشف تعارضات الاختبارات", () => {
  it("قاعة ودكتور وطالب عند التداخل", () => {
    const other = {
      ...base,
      id: "e2",
      section_id: "s2",
      starts_at: "2026-12-31T11:00:00+03:00",
      ends_at: "2026-12-31T13:00:00+03:00",
    };
    const conflicts = detectExamConflicts([base, other]);
    expect(conflicts.get("e1")?.sort()).toEqual(["doctor", "room", "student"]);
    expect(conflicts.get("e2")?.sort()).toEqual(["doctor", "room", "student"]);
  });
  it("التجاور والملغي ليسا تعارضًا", () => {
    const adjacent = {
      ...base,
      id: "e2",
      starts_at: base.ends_at,
      ends_at: "2026-12-31T14:00:00+03:00",
    };
    const cancelled = { ...base, id: "e3", status: "cancelled" as const };
    expect(detectExamConflicts([base, adjacent, cancelled]).size).toBe(0);
  });
  it("شعبة نفسها تعارض طالب ولو اختلفت القاعة والدكتور", () => {
    const other = { ...base, id: "e2", room_id: "r2", instructor_id: "d2", student_ids: [] };
    expect(detectExamConflicts([base, other]).get("e1")).toEqual(["student"]);
  });
  it("تحذير مقترح وتكرار ممنوع", () => {
    expect(proposedConflicts([base], { ...base, id: "new" })).toContain("room");
    expect(isDuplicateExam([base], { ...base, exam_type: "midterm" })).toBe(true);
    expect(isDuplicateExam([base], { ...base, exam_type: "midterm" }, "e1")).toBe(false);
  });
});

describe("ربط وتصفية وتحقق", () => {
  const rows = joinExams(
    [
      base,
      {
        ...base,
        id: "e2",
        section_id: "s2",
        title: "اختبار نهائي",
        room_id: "r2",
        instructor_id: "d2",
        student_ids: [],
      },
    ],
    [
      { id: "s1", section_code: "101", course_id: "c1" },
      { id: "s2", section_code: "102", course_id: "c1" },
    ],
    [{ id: "c1", course_code: "IT101", title: "برمجة" }],
  );
  it("يربط الأسماء والمدة ويصفّي ويبحث", () => {
    expect(rows[0].courseLabel).toContain("IT101");
    expect(rows[0].durationMinutes).toBe(120);
    expect(filterExams(rows, { examType: "final" })).toHaveLength(1);
    expect(filterExams(rows, { query: "برمجة" })).toHaveLength(2);
    expect(filterExams(rows, { onlyConflicts: true })).toHaveLength(0);
  });
  it("يرفض نموذجًا ناقصًا ونهاية قبل البدء ودرجة خارج النطاق", () => {
    const errors = validateExamForm({
      section_id: "",
      title: "",
      exam_type: "midterm",
      starts_at: "2026-12-31T12:00",
      ends_at: "2026-12-31T10:00",
      status: "scheduled",
      room_id: "",
      instructor_id: "",
      total_score: "0",
      instructions: "",
    });
    expect(Object.keys(errors).sort()).toEqual(["ends_at", "section_id", "title", "total_score"]);
  });
});

describe("النوع ضمن العنوان الحي", () => {
  it("يشتق النوع من العنوان ويحفظه فيه دون عمود exam_type", () => {
    expect(deriveExamType("اختبار نهائي — برمجة")).toBe("final");
    expect(deriveExamType("Midterm Exam")).toBe("midterm");
    expect(deriveExamType("اختبار قصير")).toBe("quiz");
    expect(deriveExamType("اختبار برمجة")).toBeNull();
    expect(examTitleWithType("برمجة", "final")).toBe("اختبار نهائي: برمجة");
    expect(examTitleWithType("اختبار نهائي: برمجة", "final")).toBe("اختبار نهائي: برمجة");
    expect(examTitleWithType("", "quiz")).toBe("اختبار قصير");
    expect(joinExams([base], [], [])[0].exam_type).toBe("midterm");
  });
});

describe("توزيع القاعات وعدّادات 3.3/3.4", () => {
  const rooms = [
    { id: "r1", name: "قاعة 101", capacity: 30 },
    { id: "r2", name: "معمل 2", capacity: 20 },
  ];
  const allocations = [
    { exam_id: "e1", section_id: "s1", room_id: "r1", allocated_students: 30 },
    { exam_id: "e1", section_id: "s1", room_id: "r2", allocated_students: 15 },
  ];
  it("ملخص توزيع بسعة كل قاعة والمتبقي والتغطية", () => {
    const summary = allocationSummary("e1", allocations, rooms, 45);
    expect(summary.roomCount).toBe(2);
    expect(summary.totalAllocated).toBe(45);
    expect(summary.totalCapacity).toBe(50);
    expect(summary.remainingSeats).toBe(5);
    expect(summary.uncovered).toBe(0);
    expect(summary.rooms[0]).toMatchObject({ capacity: 30, allocated: 30, remaining: 0 });
  });
  it("يمنع تجاوز سعة قاعة وتكرارها وتجاوز المشمولين", () => {
    expect(
      validateAllocations([{ exam_id: "e1", room_id: "r1", allocated_students: 31 }], rooms, 45),
    ).toEqual([expect.stringContaining("يتجاوز سعة")]);
    expect(validateAllocations([...allocations, allocations[0]], rooms, 45)).toContain(
      "القاعة مكررة في التوزيع نفسه.",
    );
    expect(validateAllocations(allocations, rooms, 40)).toEqual([
      expect.stringContaining("يتجاوز عدد المشمولين"),
    ]);
    expect(validateAllocations(allocations, rooms, 45)).toEqual([]);
  });
  it("تعارض قاعة عبر قاعات التوزيع المتعددة", () => {
    const a = { ...base, room_id: null, room_ids: ["r2"] };
    const b = {
      ...base,
      id: "e2",
      section_id: "s2",
      room_id: "r2",
      instructor_id: "d2",
      student_ids: [],
    };
    expect(detectExamConflicts([a, b]).get("e1")).toEqual(["room"]);
  });
  const rows = joinExams(
    [
      base,
      {
        ...base,
        id: "e2",
        section_id: "s2",
        starts_at: "2027-01-05T10:00:00+03:00",
        ends_at: "2027-01-05T12:00:00+03:00",
        room_id: null,
        instructor_id: null,
        total_score: null,
        status: "draft" as const,
      },
    ],
    [
      { id: "s1", section_code: "101", course_id: "c1" },
      { id: "s2", section_code: "102", course_id: "c1" },
    ],
    [{ id: "c1", course_code: "IT101", title: "برمجة" }],
  );
  it("عدّادات مشمولين وأقرب اختبار وعدّاد تنازلي", () => {
    expect(includedCounts(rows, { s1: 45, s2: 20 })).toEqual({
      exams: 2,
      sections: 2,
      students: 65,
      scheduled: 1,
    });
    const nearest = nearestExam(rows, new Date("2026-12-30T10:00:00+03:00"));
    expect(nearest?.row.id).toBe("e1");
    expect(formatCountdown(nearest!.msUntil)).toContain("يوم");
    expect(formatCountdown(90 * 60000)).toBe("بعد 1 ساعة و30 دقيقة");
  });
  it("ناقص الجدولة بأسبابه وفترة الطباعة", () => {
    const incomplete = incompleteExams(rows, allocations, { s1: 50, s2: 20 });
    expect(incomplete.map((x) => x.row.id)).toEqual(["e1", "e2"]);
    expect(incomplete[0].reasons).toContain("التوزيع يغطي 45 من 50 طالبًا");
    expect(incomplete[1].reasons).toEqual(
      expect.arrayContaining(["بلا قاعة", "بلا دكتور", "بلا درجة كلية", "مسودة غير منشورة"]),
    );
    expect(examsInPeriod(rows, "2027-01-01", "2027-01-31").map((r) => r.id)).toEqual(["e2"]);
  });
});

import { describe, expect, it } from "vitest";
import {
  detectExamConflicts,
  filterExams,
  isDuplicateExam,
  joinExams,
  proposedConflicts,
  validateExamForm,
  type ApiExam,
} from "./examView";

const base: ApiExam = {
  id: "e1",
  section_id: "s1",
  exam_type: "midterm",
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
    expect(isDuplicateExam([base], base)).toBe(true);
    expect(isDuplicateExam([base], base, "e1")).toBe(false);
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
        exam_type: "final",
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
      exam_type: "midterm",
      starts_at: "2026-12-31T12:00",
      ends_at: "2026-12-31T10:00",
      status: "scheduled",
      room_id: "",
      instructor_id: "",
      total_score: "0",
      instructions: "",
    });
    expect(Object.keys(errors).sort()).toEqual(["ends_at", "section_id", "total_score"]);
  });
});

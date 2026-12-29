import { describe, expect, it } from "vitest";
import {
  filterSections,
  isDuplicateSection,
  joinSections,
  occupancy,
  sectionsOverview,
  validateSectionForm,
} from "./sectionView";

const courses = [
  { id: "c1", department_id: "d1", course_code: "CS101", title: "برمجة" },
  { id: "c2", department_id: "d2", course_code: "MA101", title: "رياضيات" },
];
const depts = [
  { id: "d1", name: "حاسوب" },
  { id: "d2", name: "رياضيات" },
];
const sections = [
  {
    id: "s1",
    course_id: "c1",
    term_id: "t1",
    section_code: "A",
    status: "active",
    capacity: 40,
    enrolled_count: 38,
  },
  {
    id: "s2",
    course_id: "c1",
    term_id: "t1",
    section_code: "B",
    status: "active",
    capacity: 40,
    enrolled_count: 45,
  },
  {
    id: "s3",
    course_id: "c2",
    term_id: "t2",
    section_code: "A",
    status: "suspended",
    capacity: null,
    enrolled_count: null,
  },
];
const rows = joinSections(sections, courses, depts);

describe("الشعب: ربط وفلاتر مركبة", () => {
  it("يربط الشعبة بمقررها وقسمها", () => {
    expect(rows[0].departmentLabel).toBe("حاسوب");
    expect(rows[0].courseLabel).toContain("CS101");
  });
  it("فلاتر قسم ومقرر وفصل وحالة معًا", () => {
    expect(
      filterSections(rows, { departmentId: "d1", courseId: "c1", termId: "t1", status: "active" }),
    ).toHaveLength(2);
    expect(filterSections(rows, { departmentId: "d2", status: "active" })).toHaveLength(0);
    expect(filterSections(rows, { query: "رياضيات" })).toHaveLength(1);
  });
});
describe("الشعب: إشغال الطاقة", () => {
  it("قرب الطاقة وتجاوزها وغيابها", () => {
    expect(occupancy(38, 40)).toEqual({ level: "near", percent: 95, remaining: 2 });
    expect(occupancy(45, 40).level).toBe("over");
    expect(occupancy(10, 40)).toEqual({ level: "ok", percent: 25, remaining: 30 });
    expect(occupancy(null, null).level).toBe("unknown");
  });
  it("ملخص يعد القريبة والمتجاوزة", () => {
    expect(sectionsOverview(rows)).toEqual({ total: 3, active: 2, nearOrOver: 2 });
  });
});
describe("الشعب: تكرار وتحقق", () => {
  it("يمنع تكرار الرمز لنفس مقرر وفصل ويسمح بفصل آخر", () => {
    expect(
      isDuplicateSection(sections, { course_id: "c1", term_id: "t1", section_code: " a " }),
    ).toBe(true);
    expect(
      isDuplicateSection(sections, { course_id: "c1", term_id: "t2", section_code: "A" }),
    ).toBe(false);
    expect(
      isDuplicateSection(sections, { course_id: "c1", term_id: "t1", section_code: "A" }, "s1"),
    ).toBe(false);
  });
  it("طاقة موجبة فقط", () => {
    expect(
      validateSectionForm({ course_id: "c1", section_code: "A", capacity: "0" }).capacity,
    ).toBeTruthy();
    expect(validateSectionForm({ course_id: "c1", section_code: "A", capacity: "40" })).toEqual({});
    expect(validateSectionForm({ course_id: "", section_code: "", capacity: "" })).toHaveProperty(
      "course_id",
    );
  });
});

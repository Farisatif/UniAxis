import { describe, expect, it } from "vitest";
import {
  detectConflicts,
  filterSchedules,
  formConflicts,
  joinSchedules,
  overlaps,
  validateScheduleForm,
  type ApiSchedule,
} from "./scheduleView";

const base: ApiSchedule = {
  id: "l1",
  section_id: "s1",
  instructor_id: "d1",
  room_id: "r1",
  starts_at: "2026-12-29T08:00:00",
  ends_at: "2026-12-29T09:30:00",
  status: "scheduled",
};

describe("كشف تعارضي القاعة والدكتور", () => {
  it("تعارض قاعة عند التداخل في القاعة نفسها", () => {
    const other = {
      ...base,
      id: "l2",
      instructor_id: "d2",
      starts_at: "2026-12-29T09:00:00",
      ends_at: "2026-12-29T10:00:00",
    };
    const c = detectConflicts([base, other]);
    expect(c.get("l1")).toEqual({ room: true, doctor: false });
    expect(c.get("l2")).toEqual({ room: true, doctor: false });
  });

  it("تعارض دكتور عند التداخل للدكتور نفسه في قاعتين", () => {
    const other = {
      ...base,
      id: "l2",
      room_id: "r2",
      starts_at: "2026-12-29T09:00:00",
      ends_at: "2026-12-29T10:00:00",
    };
    const c = detectConflicts([base, other]);
    expect(c.get("l1")).toEqual({ room: false, doctor: true });
  });

  it("التجاور والملغاة لا يصنعان تعارضًا", () => {
    const adjacent = {
      ...base,
      id: "l2",
      starts_at: "2026-12-29T09:30:00",
      ends_at: "2026-12-29T11:00:00",
    };
    const cancelled = { ...base, id: "l3", status: "cancelled" };
    expect(overlaps(base, adjacent)).toBe(false);
    const c = detectConflicts([base, adjacent, cancelled]);
    expect(c.get("l1")).toEqual({ room: false, doctor: false });
    expect(c.get("l3")).toEqual({ room: false, doctor: false });
  });
});

describe("الربط والتصفية والبحث", () => {
  const rows = joinSchedules(
    [
      base,
      {
        ...base,
        id: "l2",
        section_id: "s2",
        room_id: "r2",
        instructor_id: "d2",
        starts_at: "2026-12-30T10:00:00",
        ends_at: "2026-12-30T11:00:00",
      },
    ],
    [
      { id: "s1", course_id: "c1", term_id: "t1", section_code: "A" },
      { id: "s2", course_id: "c2", term_id: "t2", section_code: "B" },
    ],
    [
      { id: "c1", course_code: "IT101", title: "برمجة" },
      { id: "c2", course_code: "IT202", title: "شبكات" },
    ],
    [
      { id: "r1", name: "قاعة 101" },
      { id: "r2", name: "معمل 2" },
    ],
    [
      { id: "d1", full_name: "د. أحمد" },
      { id: "d2", full_name: "د. سارة" },
    ],
  );

  it("يربط الأسماء والفصل من الشعبة", () => {
    expect(rows[0].courseLabel).toContain("برمجة");
    expect(rows[0].roomLabel).toBe("قاعة 101");
    expect(rows[0].doctorLabel).toBe("د. أحمد");
    expect(rows[0].termId).toBe("t1");
  });

  it("يصفّي بالقاعة والدكتور والشعبة والفصل ويبحث نصيًا", () => {
    const none = {
      query: "",
      roomId: null,
      instructorId: null,
      sectionId: null,
      termId: null,
      weekday: null,
    };
    expect(filterSchedules(rows, { ...none, roomId: "r2" }).map((r) => r.id)).toEqual(["l2"]);
    expect(filterSchedules(rows, { ...none, instructorId: "d1" }).map((r) => r.id)).toEqual(["l1"]);
    expect(filterSchedules(rows, { ...none, sectionId: "s2" }).map((r) => r.id)).toEqual(["l2"]);
    expect(filterSchedules(rows, { ...none, termId: "t1" }).map((r) => r.id)).toEqual(["l1"]);
    expect(filterSchedules(rows, { ...none, query: "سارة" }).map((r) => r.id)).toEqual(["l2"]);
    expect(filterSchedules(rows, { ...none, query: "شبكات" }).map((r) => r.id)).toEqual(["l2"]);
  });
});

describe("تحقق النموذج وتعارضه", () => {
  it("يرفض انتهاءً قبل البدء وشعبة غائبة", () => {
    const errors = validateScheduleForm({
      section_id: "",
      instructor_id: "",
      room_id: "",
      starts_at: "2026-12-29T10:00",
      ends_at: "2026-12-29T09:00",
      status: "scheduled",
    });
    expect(errors.section_id).toBeTruthy();
    expect(errors.ends_at).toBeTruthy();
  });

  it("يحذّر من تعارض قاعة النموذج مع القائم", () => {
    const c = formConflicts([base], {
      section_id: "s9",
      instructor_id: "d9",
      room_id: "r1",
      starts_at: "2026-12-29T09:00",
      ends_at: "2026-12-29T10:00",
      status: "scheduled",
    });
    expect(c).toEqual({ room: true, doctor: false });
  });
});

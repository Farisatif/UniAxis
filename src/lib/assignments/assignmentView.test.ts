import { describe, expect, it } from "vitest";
import {
  assignmentsCsv,
  buildAssignmentNotification,
  departmentDistribution,
  doctorSchedule,
  isApprovedActive,
  joinAssignments,
  maxWeeklyHours,
  needByCourse,
  rankCandidates,
  uncoveredSections,
  validateProposal,
  workloadOf,
  type AssignmentRow,
  type CourseRef,
  type DoctorRef,
  type LectureRef,
  type SectionRef,
} from "./assignmentView";

const doctor = (id: string, patch: Partial<DoctorRef> = {}): DoctorRef => ({
  id,
  user_id: `u-${id}`,
  name: `دكتور ${id}`,
  employee_number: id,
  specialization: "تقنية المعلومات",
  academic_degree: "أستاذ مساعد",
  contract_type: "full_time",
  max_weekly_hours: null,
  academic_status: "active",
  department_id: "dept-it",
  department_name: "تقنية المعلومات",
  ...patch,
});
const course = (id: string, patch: Partial<CourseRef> = {}): CourseRef => ({
  id,
  department_id: "dept-it",
  department_name: "تقنية المعلومات",
  code: id.toUpperCase(),
  title: `مقرر ${id}`,
  credit_hours: 3,
  specialization: "تقنية المعلومات",
  ...patch,
});
const section = (id: string, courseId: string, patch: Partial<SectionRef> = {}): SectionRef => ({
  id,
  course_id: courseId,
  term_id: "term-1",
  term_name: "الفصل الأول",
  section_code: id.toUpperCase(),
  status: "active",
  ...patch,
});
const assignment = (
  id: string,
  doctorId: string,
  sectionId: string,
  patch: Partial<AssignmentRow> = {},
): AssignmentRow => ({
  id,
  instructor_id: doctorId,
  section_id: sectionId,
  assignment_type: "primary",
  status: "active",
  approval_status: "approved",
  weekly_hours: null,
  override_reason: null,
  change_reason: null,
  proposed_by: null,
  approved_by: null,
  approved_at: null,
  replaces_assignment_id: null,
  created_at: null,
  ...patch,
});

const doctors = [doctor("d1"), doctor("d2", { specialization: "رياضيات" })];
const courses = [course("c1"), course("c2", { credit_hours: 4 })];
const sections = [section("s1", "c1"), section("s2", "c1"), section("s3", "c2")];

describe("تكليف الدكاترة — احتياج وتغطية", () => {
  it("كل شعبة بلا تكليف معتمد ظاهرة غير مغطاة، والمقترح لا يغطيها", () => {
    const rows = [
      assignment("a1", "d1", "s1"),
      assignment("a2", "d1", "s2", { approval_status: "pending" }),
    ];
    const uncovered = uncoveredSections(sections, rows, courses, "term-1");
    expect(uncovered.map((u) => u.section.id)).toEqual(["s2", "s3"]);
    expect(uncovered[0].pendingCount).toBe(1);
    expect(uncovered[0].departmentName).toBe("تقنية المعلومات");
    expect(needByCourse(uncovered)).toEqual([
      expect.objectContaining({ courseId: "c1", uncoveredCount: 1 }),
      expect.objectContaining({ courseId: "c2", uncoveredCount: 1 }),
    ]);
    expect(isApprovedActive(rows[1])).toBe(false);
  });

  it("توزيع القسم يعدّ المغطاة وغير المغطاة وبانتظار الاعتماد", () => {
    const rows = [
      assignment("a1", "d1", "s1"),
      assignment("a2", "d1", "s2", { approval_status: "pending" }),
    ];
    expect(departmentDistribution(sections, rows, courses, "term-1")).toEqual([
      {
        departmentId: "dept-it",
        departmentName: "تقنية المعلومات",
        total: 3,
        covered: 1,
        uncovered: 2,
        pending: 1,
      },
    ]);
  });
});

describe("العبء والحد الأقصى", () => {
  it("الحد حسب الدرجة والتعاقد والحد الصريح يسبق", () => {
    expect(maxWeeklyHours(doctor("x"))).toBe(16);
    expect(maxWeeklyHours(doctor("x", { academic_degree: "أستاذ" }))).toBe(12);
    expect(maxWeeklyHours(doctor("x", { academic_degree: "أستاذ مشارك" }))).toBe(14);
    expect(maxWeeklyHours(doctor("x", { contract_type: "part_time" }))).toBe(8);
    expect(maxWeeklyHours(doctor("x", { max_weekly_hours: 6 }))).toBe(6);
  });

  it("العبء من المعتمد فقط ويتحدث بعد الإلغاء والاستبدال", () => {
    const rows = [
      assignment("a1", "d1", "s1"),
      assignment("a2", "d1", "s3", { approval_status: "pending" }),
    ];
    expect(workloadOf(doctors[0], rows, sections, courses, "term-1").hours).toBe(3);
    const cancelled = rows.map((a) =>
      a.id === "a1" ? { ...a, status: "cancelled", approval_status: "cancelled" } : a,
    );
    expect(workloadOf(doctors[0], cancelled, sections, courses, "term-1").hours).toBe(0);
    const replaced = [...cancelled, assignment("a3", "d2", "s1", { replaces_assignment_id: "a1" })];
    expect(workloadOf(doctors[1], replaced, sections, courses, "term-1").hours).toBe(3);
    expect(
      uncoveredSections(sections, replaced, courses, "term-1").map((u) => u.section.id),
    ).toEqual(["s2", "s3"]);
  });

  it("منع تجاوز الحد دون سبب موثق، والسماح به مع السبب", () => {
    const busy = doctor("d1", { max_weekly_hours: 5 });
    const rows = [assignment("a1", "d1", "s1")]; // 3 ساعات
    const base = {
      doctors: [busy, doctors[1]],
      sections,
      courses,
      assignments: rows,
      lectures: [] as LectureRef[],
    };
    const denied = validateProposal({ ...base, proposal: { doctorId: "d1", sectionId: "s3" } }); // +4 = 7 > 5
    expect(denied.ok).toBe(false);
    expect(denied.errors.join(" ")).toContain("تجاوز الحد الأقصى");
    const allowed = validateProposal({
      ...base,
      proposal: {
        doctorId: "d1",
        sectionId: "s3",
        overrideReason: "استثناء معتمد من رئيس القسم لعدم توفر بديل",
      },
    });
    expect(allowed.ok).toBe(true);
    expect(allowed.workloadAfter).toBe(7);
  });
});

describe("الترشيح والإسناد اليدوي", () => {
  it("المطابق تخصصًا والأقل عبئًا أولًا مع أسباب ظاهرة", () => {
    const ranked = rankCandidates({
      section: sections[0],
      course: courses[0],
      doctors,
      assignments: [],
      sections,
      courses,
    });
    expect(ranked[0].doctor.id).toBe("d1");
    expect(ranked[0].specializationMatch).toBe(true);
    expect(ranked[0].reasons.join(" ")).toContain("تخصص مطابق");
  });

  it("إسناد يدوي مخالف للترشيح يحتاج سبب تجاوز موثقًا", () => {
    const base = {
      doctors,
      sections,
      courses,
      assignments: [] as AssignmentRow[],
      lectures: [] as LectureRef[],
    };
    const denied = validateProposal({ ...base, proposal: { doctorId: "d2", sectionId: "s1" } });
    expect(denied.ok).toBe(false);
    expect(denied.errors.join(" ")).toContain("سبب تجاوز");
    const allowed = validateProposal({
      ...base,
      proposal: {
        doctorId: "d2",
        sectionId: "s1",
        overrideReason: "خبرة سابقة بالمقرر في جامعة أخرى موثقة",
      },
    });
    expect(allowed.ok).toBe(true);
  });

  it("الموقوف والتكرار والتغطية القائمة والتعارض الزمني رفض قاطع", () => {
    const lectures: LectureRef[] = [
      {
        id: "l1",
        section_id: "s1",
        instructor_id: null,
        room_id: null,
        starts_at: "2027-01-04T08:00:00+03:00",
        ends_at: "2027-01-04T10:00:00+03:00",
        status: "scheduled",
      },
      {
        id: "l2",
        section_id: "s3",
        instructor_id: "d1",
        room_id: null,
        starts_at: "2027-01-04T09:00:00+03:00",
        ends_at: "2027-01-04T11:00:00+03:00",
        status: "scheduled",
      },
    ];
    const conflict = validateProposal({
      doctors,
      sections,
      courses,
      lectures,
      assignments: [assignment("a9", "d1", "s3")],
      proposal: { doctorId: "d1", sectionId: "s1", overrideReason: "سبب" },
    });
    expect(conflict.ok).toBe(false);
    expect(conflict.errors.join(" ")).toContain("تعارض زمني");

    const suspended = validateProposal({
      doctors: [doctor("d1", { academic_status: "suspended" })],
      sections,
      courses,
      lectures: [],
      assignments: [],
      proposal: { doctorId: "d1", sectionId: "s1", overrideReason: "سبب" },
    });
    expect(suspended.ok).toBe(false);

    const covered = validateProposal({
      doctors,
      sections,
      courses,
      lectures: [],
      assignments: [assignment("a1", "d2", "s1")],
      proposal: { doctorId: "d1", sectionId: "s1", overrideReason: "سبب" },
    });
    expect(covered.ok).toBe(false);
    expect(covered.errors.join(" ")).toContain("مغطاة");
  });
});

describe("الاعتماد والإخطار والجدول والتصدير", () => {
  it("لا جدول للدكتور قبل الاعتماد، وإخطار فوري عند الاعتماد", () => {
    const pending = assignment("a1", "d1", "s1", { approval_status: "pending" });
    const joinedPending = joinAssignments([pending], doctors, sections, courses, []);
    expect(doctorSchedule("d1", "term-1", joinedPending)).toEqual([]);
    const approved = { ...pending, approval_status: "approved" };
    const joined = joinAssignments([approved], doctors, sections, courses, []);
    expect(doctorSchedule("d1", "term-1", joined)).toHaveLength(1);
    const notification = buildAssignmentNotification({
      doctor: doctors[0],
      course: courses[0],
      section: sections[0],
      kind: "approved",
      at: "2026-12-30T19:00:00+03:00",
    });
    expect(notification).toMatchObject({
      recipient_id: "u-d1",
      type: "doctor_assignment_approved",
    });
    expect(notification?.body).toContain("مقرر c1");
  });

  it("CSV يحمل الدكتور والمقرر وحالة الاعتماد والأسباب", () => {
    const joined = joinAssignments(
      [assignment("a1", "d1", "s1", { override_reason: "سبب موثق" })],
      doctors,
      sections,
      courses,
      [],
    );
    const csv = assignmentsCsv(joined);
    expect(csv).toContain("دكتور d1");
    expect(csv).toContain("معتمد");
    expect(csv).toContain("سبب موثق");
  });
});

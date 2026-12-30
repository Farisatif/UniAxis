import { describe, expect, it } from "vitest";
import {
  computeSupervisorDashboard,
  roleMayAccessSupervisorDashboard,
  type SupervisorDashboardInput,
} from "./dashboard";

/** 2026-12-26 13:00 بتوقيت عدن = 10:00 UTC. */
const NOW = new Date("2026-12-26T10:00:00Z");

function baseInput(overrides: Partial<SupervisorDashboardInput> = {}): SupervisorDashboardInput {
  return {
    scopeDepartmentIds: ["dept-it"],
    departments: [
      { id: "dept-it", name: "تقنية المعلومات" },
      { id: "dept-cs", name: "علوم الحاسوب" },
    ],
    courses: [
      { id: "c1", department_id: "dept-it", name: "برمجة 1" },
      { id: "c2", department_id: "dept-it", name: "نظم معلومات إدارية" },
      { id: "c9", department_id: "dept-cs", name: "مقرر قسم آخر" },
    ],
    courseSections: [
      { id: "s1", course_id: "c1", section_code: "A", status: "active" },
      { id: "s2", course_id: "c2", section_code: "A", status: "active" },
      { id: "s9", course_id: "c9", section_code: "A", status: "active" },
    ],
    students: [
      { id: "st1", user_id: "u1", academic_level: "المستوى الأول" },
      { id: "st2", user_id: "u2", academic_level: "المستوى الأول" },
      { id: "st3", user_id: "u3", academic_level: "المستوى الثاني" },
      { id: "st9", user_id: "u9", academic_level: "المستوى الأول" },
    ],
    userDepartments: [
      { user_id: "u1", department_id: "dept-it" },
      { user_id: "u2", department_id: "dept-it" },
      { user_id: "u3", department_id: "dept-it" },
      { user_id: "u9", department_id: "dept-cs" },
    ],
    lectures: [
      { id: "l1", section_id: "s1" },
      { id: "l2", section_id: "s2" },
      { id: "l9", section_id: "s9" },
    ],
    attendanceSessions: [
      { id: "as1", lecture_id: "l1" },
      { id: "as2", lecture_id: "l2" },
      { id: "as9", lecture_id: "l9" },
    ],
    attendanceRecords: [
      { id: "r1", session_id: "as1", student_id: "st1", status: "present" },
      { id: "r2", session_id: "as1", student_id: "st2", status: "absent" },
      { id: "r3", session_id: "as2", student_id: "st1", status: "late" },
      { id: "r4", session_id: "as2", student_id: "st3", status: "present" },
      { id: "r9", session_id: "as9", student_id: "st9", status: "present" },
    ],
    exams: [
      {
        id: "e1",
        section_id: "s1",
        title: "اختبار نهائي",
        starts_at: "2026-12-27T06:00:00Z",
      },
      {
        id: "e2",
        section_id: "s2",
        title: "اختبار نصفي",
        starts_at: "2026-12-20T06:00:00Z",
      },
      {
        id: "e9",
        section_id: "s9",
        title: "اختبار نهائي",
        starts_at: "2026-12-27T06:00:00Z",
      },
    ],
    rooms: [
      { id: "room1", department_id: "dept-it", name: "قاعة 101" },
      { id: "room9", department_id: "dept-cs", name: "قاعة أخرى" },
    ],
    roomBookings: [
      { id: "b1", room_id: "room1", status: "pending", starts_at: "2026-12-27T05:00:00Z" },
      { id: "b2", room_id: "room1", status: "approved", starts_at: "2026-12-27T07:00:00Z" },
      { id: "b9", room_id: "room9", status: "pending", starts_at: "2026-12-27T05:00:00Z" },
    ],
    attendanceAppeals: [
      { id: "ap1", attendance_record_id: "r2", status: "submitted" },
      { id: "ap2", attendance_record_id: "r1", status: "approved" },
      { id: "ap9", attendance_record_id: "r9", status: "submitted" },
    ],
    absenceExcuses: [{ id: "ex1", attendance_record_id: "r2", status: "under_review" }],
    now: NOW,
    ...overrides,
  };
}

describe("computeSupervisorDashboard", () => {
  it("مؤشرات مقيّدة بقسم المشرف فقط — لا تسريب من قسم آخر", () => {
    const result = computeSupervisorDashboard(baseInput());
    expect(result.scope.departmentNames).toEqual(["تقنية المعلومات"]);
    expect(result.indicators.students).toBe(3);
    expect(result.indicators.sections).toBe(2);
    expect(result.indicators.courses).toBe(2);
    // حاضر+متأخر = 3 من 4 سجلات داخل القسم (سجل القسم الآخر مستبعد).
    expect(result.indicators.attendancePercent).toBe(75);
    expect(result.indicators.upcomingExams).toBe(1);
    expect(result.indicators.pendingBookings).toBe(1);
    expect(result.indicators.openObjections).toBe(1);
    expect(result.exams?.upcoming[0]?.courseName).toBe("برمجة 1");
    expect(result.bookings?.pending[0]?.roomLabel).toBe("قاعة 101");
  });

  it("رسوم من القيم الحقيقية وتنبيه انخفاض الحضور دون 75%", () => {
    const result = computeSupervisorDashboard(baseInput());
    expect(result.charts.attendanceByCourse).toEqual([
      { label: "برمجة 1", value: 50 },
      { label: "نظم معلومات إدارية", value: 100 },
    ]);
    expect(result.charts.studentsByLevel).toEqual([
      { label: "المستوى الأول", value: 2 },
      { label: "المستوى الثاني", value: 1 },
    ]);
    expect(result.charts.sectionsByStatus).toEqual([{ label: "active", value: 2 }]);
    expect(result.alerts?.lowAttendanceCourses).toEqual([{ courseName: "برمجة 1", percent: 50 }]);
    // انخفاض 1 + حجوزات 1 + اعتراضات 1 + أعذار 1
    expect(result.alerts?.total).toBe(4);
  });

  it("فشل استعلام جدول = قسم غير متاح (null) لا صفر مختلق", () => {
    const result = computeSupervisorDashboard(
      baseInput({ exams: null, roomBookings: null, attendanceRecords: null }),
    );
    expect(result.indicators.upcomingExams).toBeNull();
    expect(result.indicators.pendingBookings).toBeNull();
    expect(result.indicators.attendancePercent).toBeNull();
    expect(result.indicators.openObjections).toBeNull();
    expect(result.sections.exams).toBe("unavailable");
    expect(result.sections.bookings).toBe("unavailable");
    // بقية المؤشرات تعمل من مصادرها السليمة.
    expect(result.indicators.students).toBe(3);
    expect(result.indicators.courses).toBe(2);
  });

  it("فراغ حقيقي = صفر بحالة empty يختلف عن غير المتاح", () => {
    const result = computeSupervisorDashboard(
      baseInput({
        courses: [],
        courseSections: [],
        students: [],
        userDepartments: [],
        lectures: [],
        attendanceSessions: [],
        attendanceRecords: [],
        exams: [],
        rooms: [],
        roomBookings: [],
        attendanceAppeals: [],
        absenceExcuses: [],
      }),
    );
    expect(result.indicators.students).toBe(0);
    expect(result.indicators.courses).toBe(0);
    expect(result.indicators.attendancePercent).toBeNull();
    expect(result.sections.exams).toBe("empty");
    expect(result.sections.indicators).toBe("empty");
    expect(result.alerts?.total).toBe(0);
  });

  it("مشرف بلا قسم مرتبط: نطاق فارغ صراحة، لا بيانات أقسام أخرى", () => {
    const result = computeSupervisorDashboard(baseInput({ scopeDepartmentIds: [] }));
    expect(result.indicators.students).toBe(0);
    expect(result.indicators.courses).toBe(0);
    expect(result.indicators.sections).toBe(0);
    expect(result.indicators.upcomingExams).toBe(0);
    expect(result.indicators.pendingBookings).toBe(0);
    expect(result.indicators.openObjections).toBe(0);
  });

  it("مدير النظام يرى كل الأقسام", () => {
    const result = computeSupervisorDashboard(baseInput({ scopeDepartmentIds: null }));
    expect(result.indicators.students).toBe(4);
    expect(result.indicators.courses).toBe(3);
    expect(result.indicators.upcomingExams).toBe(2);
    expect(result.indicators.pendingBookings).toBe(2);
    expect(result.indicators.openObjections).toBe(2);
  });

  it("بوابة الدور: المشرف والمدير فقط", () => {
    expect(roleMayAccessSupervisorDashboard(["supervisor"])).toBe(true);
    expect(roleMayAccessSupervisorDashboard(["admin"])).toBe(true);
    expect(roleMayAccessSupervisorDashboard(["head"])).toBe(false);
    expect(roleMayAccessSupervisorDashboard(["doctor"])).toBe(false);
    expect(roleMayAccessSupervisorDashboard(["student"])).toBe(false);
    expect(roleMayAccessSupervisorDashboard([])).toBe(false);
  });
});

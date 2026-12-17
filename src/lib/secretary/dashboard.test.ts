import { describe, expect, it } from "vitest";
import {
  computeSecretaryDashboard,
  roleMayAccessSecretaryDashboard,
  type SecretaryDashboardInput,
} from "./dashboard";

/** 2026-12-17 13:00 بتوقيت عدن = 10:00 UTC. */
const NOW = new Date("2026-12-17T10:00:00Z");
const TODAY = "2026-12-17";

function baseInput(overrides: Partial<SecretaryDashboardInput> = {}): SecretaryDashboardInput {
  return {
    absenceExcuses: [],
    attendanceAppeals: [],
    lectures: [],
    attendanceSessions: [],
    courseSections: [],
    courses: [],
    rooms: [],
    academicTerms: [],
    studentsCount: 0,
    instructorsCount: 0,
    now: NOW,
    ...overrides,
  };
}

describe("computeSecretaryDashboard", () => {
  it("يوم فيه طلبات ومحاضرات وتنبيهات: عدّادات وتنبيهات فعلية فقط", () => {
    const result = computeSecretaryDashboard(
      baseInput({
        absenceExcuses: [
          { id: "exc-1", status: "pending", created_at: `${TODAY}T05:00:00Z` },
          { id: "exc-2", status: "approved", created_at: "2026-12-16T05:00:00Z" },
        ],
        attendanceAppeals: [
          { id: "app-1", status: "قيد المراجعة", created_at: `${TODAY}T06:00:00Z` },
        ],
        courseSections: [
          { id: "sec-1", course_id: "course-1", term_id: "term-1" },
          { id: "sec-2", course_id: "course-2", term_id: "term-1" },
          { id: "sec-3", course_id: "course-2", term_id: "term-old" },
        ],
        courses: [
          { id: "course-1", name: "هندسة البرمجيات" },
          { id: "course-2", name: "قواعد البيانات" },
        ],
        rooms: [
          { id: "room-1", name: "قاعة A-203" },
          { id: "room-2", name: "معمل الحاسب 2" },
        ],
        academicTerms: [{ id: "term-1", status: "current" }],
        lectures: [
          // انتهت 11:30 عدن وسُجّل حضورها
          {
            id: "lec-1",
            section_id: "sec-1",
            room_id: "room-1",
            lecture_date: TODAY,
            start_time: "10:00",
            end_time: "11:30",
            status: "منتهية",
          },
          // انتهت 12:00 عدن بلا تسجيل حضور وبلا قاعة
          {
            id: "lec-2",
            section_id: "sec-2",
            room_id: null,
            lecture_date: TODAY,
            start_time: "10:30",
            end_time: "12:00",
            status: "منتهية",
          },
          // قادمة وتتعارض قاعتها مع lec-4
          {
            id: "lec-3",
            section_id: "sec-1",
            room_id: "room-2",
            lecture_date: TODAY,
            start_time: "14:00",
            end_time: "15:30",
            status: "قادمة",
          },
          {
            id: "lec-4",
            section_id: "sec-2",
            room_id: "room-2",
            lecture_date: TODAY,
            start_time: "15:00",
            end_time: "16:30",
            status: "قادمة",
          },
          // أمس — لا تُحسب
          {
            id: "lec-5",
            section_id: "sec-1",
            room_id: "room-1",
            lecture_date: "2026-12-16",
            start_time: "10:00",
            end_time: "11:30",
          },
        ],
        attendanceSessions: [{ id: "sess-1", lecture_id: "lec-1" }],
        studentsCount: 120,
        instructorsCount: 14,
      }),
    );

    expect(result.date).toBe(TODAY);
    expect(result.requests?.incomingToday).toBe(2);
    expect(result.requests?.pending).toBe(2);
    expect(result.requests?.pendingByType).toEqual({ absenceExcuses: 1, attendanceAppeals: 1 });
    expect(result.requests?.recent[0].href).toContain("/secretary/requests?type=");
    expect(result.requests?.recent[0].href).toContain("status=pending");

    expect(result.lectures?.today).toBe(4);
    expect(result.lectures?.attendanceRecorded).toBe(1);
    expect(result.lectures?.followUp.map((l) => l.id)).toEqual(["lec-2"]);
    expect(result.lectures?.items[0].courseName).toBe("هندسة البرمجيات");
    expect(result.lectures?.items[0].roomLabel).toBe("قاعة A-203");

    expect(result.alerts?.withoutRoom.map((l) => l.id)).toEqual(["lec-2"]);
    expect(result.alerts?.unrecorded.map((l) => l.id)).toEqual(["lec-2"]);
    expect(result.alerts?.roomConflicts).toHaveLength(1);
    expect(result.alerts?.roomConflicts[0].lectureIds).toEqual(["lec-3", "lec-4"]);
    expect(result.alerts?.total).toBe(3);

    expect(result.counts).toEqual({
      students: 120,
      instructors: 14,
      activeSections: 2,
      termResolved: true,
    });
    expect(result.sections.requests).toBe("ok");
    expect(result.sections.alerts).toBe("ok");
  });

  it("يوم هادئ بلا طلبات أو تنبيهات: أصفار صادقة وحالات فراغ، لا أخطاء", () => {
    const result = computeSecretaryDashboard(baseInput());
    expect(result.requests).toEqual({
      incomingToday: 0,
      pending: 0,
      pendingByType: { absenceExcuses: 0, attendanceAppeals: 0 },
      recent: [],
    });
    expect(result.lectures?.today).toBe(0);
    expect(result.alerts?.total).toBe(0);
    expect(result.sections.requests).toBe("empty");
    expect(result.sections.lectures).toBe("empty");
    expect(result.sections.alerts).toBe("empty");
    expect(result.counts.termResolved).toBe(false);
  });

  it("فشل استعلام قسم: القسم null وغير متاح، وبقية الأقسام سليمة", () => {
    const result = computeSecretaryDashboard(
      baseInput({ absenceExcuses: null, lectures: null, studentsCount: null }),
    );
    expect(result.requests).toBeNull();
    expect(result.sections.requests).toBe("unavailable");
    expect(result.lectures).toBeNull();
    expect(result.alerts).toBeNull();
    expect(result.counts.students).toBeNull();
    expect(result.counts.instructors).toBe(0);
  });
});

describe("roleMayAccessSecretaryDashboard", () => {
  it("يقبل المشرف ومدير النظام، ويرفض الطالب والدكتور ورئيس القسم", () => {
    expect(roleMayAccessSecretaryDashboard(["supervisor"])).toBe(true);
    expect(roleMayAccessSecretaryDashboard(["admin"])).toBe(true);
    expect(roleMayAccessSecretaryDashboard(["student"])).toBe(false);
    expect(roleMayAccessSecretaryDashboard(["doctor"])).toBe(false);
    expect(roleMayAccessSecretaryDashboard(["head"])).toBe(false);
    expect(roleMayAccessSecretaryDashboard([])).toBe(false);
  });
});

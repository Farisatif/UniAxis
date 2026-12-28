import { describe, expect, it } from "vitest";
import {
  canManageLecture,
  filterAndSortLectures,
  isEndedWithoutAttendance,
  validateCancelReason,
  validatePostponeWindow,
  type LectureItem,
} from "./lectureView";

const SAMPLE_LECTURES: LectureItem[] = [
  {
    id: "lec-1",
    sectionId: "sec-1",
    sectionName: "CS101-A",
    courseName: "مقدمة في البرمجة",
    departmentName: "علوم الحاسوب",
    instructorId: "doc-1",
    instructorName: "د. أحمد علي",
    roomId: "r-101",
    roomName: "قاعة 101",
    startsAt: "2026-12-28T08:00:00.000Z",
    endsAt: "2026-12-28T09:30:00.000Z",
    status: "completed",
    lectureType: "regular",
    enrolledCount: 42,
    attendanceStatus: "not_started",
    originalLectureId: null,
    cancelReason: null,
    cancelledBy: null,
  },
  {
    id: "lec-2",
    sectionId: "sec-2",
    sectionName: "IT201-B",
    courseName: "قواعد البيانات",
    departmentName: "تقنية المعلومات",
    instructorId: "doc-2",
    instructorName: "د. سارة محمد",
    roomId: "r-202",
    roomName: "معمل 2",
    startsAt: "2026-12-28T10:00:00.000Z",
    endsAt: "2026-12-28T11:30:00.000Z",
    status: "scheduled",
    lectureType: "regular",
    enrolledCount: 35,
    attendanceStatus: "not_started",
    originalLectureId: null,
    cancelReason: null,
    cancelledBy: null,
  },
  {
    id: "lec-3",
    sectionId: "sec-1",
    sectionName: "CS101-A",
    courseName: "مقدمة في البرمجة",
    departmentName: "علوم الحاسوب",
    instructorId: "doc-1",
    instructorName: "د. أحمد علي",
    roomId: "r-101",
    roomName: "قاعة 101",
    startsAt: "2026-12-29T08:00:00.000Z",
    endsAt: "2026-12-29T09:30:00.000Z",
    status: "cancelled",
    lectureType: "regular",
    enrolledCount: 42,
    attendanceStatus: "not_started",
    originalLectureId: null,
    cancelReason: "عطل تقني في القاعة",
    cancelledBy: "admin-1",
  },
];

describe("lectureView", () => {
  it("يفلتر حسب نطاق التاريخ والقسم والحالة ويرتب تصاعدياً", () => {
    const res = filterAndSortLectures(SAMPLE_LECTURES, {
      dateFrom: "2026-12-28",
      dateTo: "2026-12-28",
      department: "علوم الحاسوب",
      status: "completed",
    });
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe("lec-1");
  });

  it("يميز فقط المحاضرات المنتهية فعلياً بلا تسجيل حضور", () => {
    const now = new Date("2026-12-28T12:00:00.000Z");
    expect(isEndedWithoutAttendance(SAMPLE_LECTURES[0], now)).toBe(true);
    expect(isEndedWithoutAttendance(SAMPLE_LECTURES[2], now)).toBe(false);
  });

  it("يشترط سبب إلغاء واضحاً وموثقاً", () => {
    expect(validateCancelReason("")).not.toBeNull();
    expect(validateCancelReason("لا")).not.toBeNull();
    expect(validateCancelReason("ظرف طارئ للدكتور")).toBeNull();
  });

  it("يرفض التأجيل لموعد سابق ويقبل الموعد المستقبلي الصحيح", () => {
    const now = new Date("2026-12-28T12:00:00.000Z");
    expect(
      validatePostponeWindow("2026-12-27T08:00:00.000Z", "2026-12-27T09:30:00.000Z", now),
    ).not.toBeNull();
    expect(
      validatePostponeWindow("2026-12-30T08:00:00.000Z", "2026-12-30T09:30:00.000Z", now),
    ).toBeNull();
  });

  it("يسمح بالإلغاء والتأجيل للأدوار المخوّلة فقط ويمنعهما عن الطالب", () => {
    expect(canManageLecture("system_admin")).toBe(true);
    expect(canManageLecture("doctor")).toBe(true);
    expect(canManageLecture("secretary")).toBe(true);
    expect(canManageLecture("student")).toBe(false);
  });
});

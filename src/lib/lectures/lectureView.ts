export type LectureStatus = "scheduled" | "in_progress" | "completed" | "cancelled" | "postponed";
export type LectureType = "regular" | "extra" | "makeup";
export type AttendanceStatus = "not_started" | "partial" | "completed";
export type LectureUserRole =
  "system_admin" | "department_head" | "department_supervisor" | "secretary" | "doctor" | "student";

export const MANAGE_LECTURE_ROLES: ReadonlySet<LectureUserRole> = new Set([
  "system_admin",
  "department_head",
  "department_supervisor",
  "secretary",
  "doctor",
]);

export function canManageLecture(role: LectureUserRole): boolean {
  return MANAGE_LECTURE_ROLES.has(role);
}

export interface LectureItem {
  id: string;
  sectionId: string;
  sectionName: string;
  courseName: string;
  departmentName: string;
  instructorId: string | null;
  instructorName: string;
  roomId: string | null;
  roomName: string;
  startsAt: string;
  endsAt: string;
  status: LectureStatus;
  lectureType: LectureType;
  enrolledCount: number;
  attendanceStatus: AttendanceStatus;
  originalLectureId: string | null;
  cancelReason: string | null;
  cancelledBy: string | null;
}

export interface LectureFilters {
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string; // YYYY-MM-DD
  department?: string;
  sectionId?: string;
  instructorId?: string;
  status?: LectureStatus | "";
}

export const LECTURE_STATUS_META: Record<LectureStatus, { label: string; badgeClass: string }> = {
  scheduled: { label: "مجدولة", badgeClass: "bg-sky-50 text-sky-700 border-sky-200" },
  in_progress: { label: "جارية", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  completed: { label: "منفذة", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  cancelled: { label: "ملغاة", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" },
  postponed: { label: "مؤجلة", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
};

export const ATTENDANCE_STATUS_META: Record<AttendanceStatus, string> = {
  not_started: "لم يبدأ",
  partial: "جزئي",
  completed: "مكتمل",
};

export function toDateKey(iso: string): string {
  return iso.slice(0, 10);
}

export function isEndedWithoutAttendance(lecture: LectureItem, now: Date = new Date()): boolean {
  if (lecture.status === "cancelled" || lecture.status === "postponed") {
    return false;
  }
  const ended = new Date(lecture.endsAt).getTime() <= now.getTime();
  return ended && lecture.attendanceStatus === "not_started";
}

export function filterAndSortLectures(
  lectures: LectureItem[],
  filters: LectureFilters,
): LectureItem[] {
  const filtered = lectures.filter((l) => {
    const day = toDateKey(l.startsAt);
    if (filters.dateFrom && day < filters.dateFrom) return false;
    if (filters.dateTo && day > filters.dateTo) return false;
    if (filters.department && l.departmentName !== filters.department) return false;
    if (filters.sectionId && l.sectionId !== filters.sectionId) return false;
    if (filters.instructorId && l.instructorId !== filters.instructorId) return false;
    if (filters.status && l.status !== filters.status) return false;
    return true;
  });

  return [...filtered].sort(
    (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
  );
}

export function validateCancelReason(reason: string): string | null {
  const trimmed = reason.trim();
  if (!trimmed) return "سبب الإلغاء إلزامي.";
  if (trimmed.length < 3) return "يرجى إدخال سبب إلغاء واضح (3 أحرف على الأقل).";
  return null;
}

export function validatePostponeWindow(
  newStartsAt: string,
  newEndsAt: string,
  now: Date = new Date(),
): string | null {
  const start = new Date(newStartsAt);
  const end = new Date(newEndsAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return "يرجى تحديد وقت بدء وانتهاء صحيحين.";
  }
  if (start.getTime() <= now.getTime()) {
    return "التأجيل مسموح لموعد مستقبلي فقط.";
  }
  if (end.getTime() <= start.getTime()) {
    return "وقت الانتهاء يجب أن يكون بعد وقت البدء.";
  }
  return null;
}

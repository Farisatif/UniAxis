/**
 * منطق لوحة المشرف النقي (مهمة «لوحة المشرف»، 26 ديسمبر 2026):
 * يحوّل صفوف قاعدة البيانات الحقيقية إلى مؤشرات اللوحة وفق نص
 * المهمة الحي — مؤشرات (طلاب/شعب/مقررات، نسبة الحضور، اختبارات
 * قادمة/حجوزات معلّقة/اعتراضات مفتوحة)، رسوم من القيم الحقيقية،
 * تنبيهات، واختصارات — ببيانات حية مقيّدة بقسم المشرف فقط.
 *
 * لا بيانات تجريبية ولا رقم مختلق: القسم الذي يفشل استعلامه يصل
 * هنا null فيخرج null مع حالة «unavailable» مسمّاة، والواجهة تعرض
 * «غير متاح بعد». الفراغ الحقيقي (لا صفوف) يخرج صفرًا/قائمة فارغة
 * بحالة «empty» — يختلف عن غير المتاح ولا يُخلط به.
 *
 * التقييد بالقسم يحدث هنا صراحة وقابلًا للاختبار:
 * - المقررات عبر courses.department_id.
 * - الشعب عبر course_sections.course_id ← مقررات القسم.
 * - الطلاب عبر user_departments (user_id ← قسم) لأن جدول students
 *   بلا عمود قسم (انظر supabase/12_user_departments.sql).
 * - الحضور والاعتراضات والأعذار عبر سلسلة
 *   attendance_records ← attendance_sessions ← lectures ←
 *   course_sections ← مقررات القسم.
 * - الاختبارات عبر exams.section_id ← شعب القسم.
 * - الحجوزات عبر room_bookings.room_id ← rooms.department_id.
 * مدير النظام (scopeDepartmentIds = null) يرى كل الأقسام؛ المشرف
 * بلا قسم مرتبط لا يرى شيئًا (نطاق فارغ، رفض مغلق) بدل تسريب
 * بيانات أقسام أخرى.
 */

import { deriveExamType } from "@/lib/exams/examView";

export type Row = Record<string, unknown>;

export type SectionState = "ok" | "empty" | "unavailable";

export interface SupervisorExamItem {
  id: string | null;
  courseName: string | null;
  examType: string | null;
  startsAt: string | null;
}

export interface SupervisorBookingItem {
  id: string | null;
  roomLabel: string | null;
  startsAt: string | null;
  statusLabel: string | null;
}

export interface SupervisorChartBar {
  label: string;
  value: number;
}

export interface SupervisorDashboard {
  date: string;
  /** أسماء أقسام النطاق كما هي في البيانات؛ null للمدير (كل الأقسام). */
  scope: { departmentIds: string[] | null; departmentNames: string[] };
  indicators: {
    students: number | null;
    sections: number | null;
    courses: number | null;
    /** نسبة الحضور (حاضر+متأخر من كل السجلات)؛ null إن لا سجلات أو لا مصدر. */
    attendancePercent: number | null;
    upcomingExams: number | null;
    pendingBookings: number | null;
    openObjections: number | null;
  };
  exams: { upcoming: SupervisorExamItem[] } | null;
  bookings: { pending: SupervisorBookingItem[] } | null;
  charts: {
    /** نسبة حضور كل مقرر فيه سجلات (الأدنى أولًا، حتى 8). */
    attendanceByCourse: SupervisorChartBar[] | null;
    /** توزيع طلاب القسم على المستويات الدراسية المسجلة. */
    studentsByLevel: SupervisorChartBar[] | null;
    /** توزيع شعب القسم على حالاتها المسجلة. */
    sectionsByStatus: SupervisorChartBar[] | null;
  };
  alerts: {
    /** مقررات نسبتها دون عتبة التنبيه المعلنة (75%). */
    lowAttendanceCourses: Array<{ courseName: string; percent: number }>;
    pendingBookings: number | null;
    openObjections: number | null;
    pendingExcuses: number | null;
    total: number;
  } | null;
  sections: Record<"indicators" | "exams" | "bookings" | "charts" | "alerts", SectionState>;
}

export interface SupervisorDashboardInput {
  /** null = مدير النظام (كل الأقسام)؛ [] = مشرف بلا قسم (لا شيء). */
  scopeDepartmentIds: string[] | null;
  /** null = فشل الاستعلام (قسم غير متاح)، [] = لا بيانات فعلًا. */
  departments: Row[] | null;
  courses: Row[] | null;
  courseSections: Row[] | null;
  students: Row[] | null;
  userDepartments: Row[] | null;
  lectures: Row[] | null;
  attendanceSessions: Row[] | null;
  attendanceRecords: Row[] | null;
  exams: Row[] | null;
  rooms: Row[] | null;
  roomBookings: Row[] | null;
  attendanceAppeals: Row[] | null;
  absenceExcuses: Row[] | null;
  now?: Date;
}

/** عتبة تنبيه انخفاض الحضور — معلنة في الواجهة والأدلة، لا رقم خفي. */
export const LOW_ATTENDANCE_THRESHOLD = 75;

const PENDING_RE = /pending|قيد|review|مراجعة|submitted|مقدّم|new|جديد|under_review/i;
const PRESENT_RE = /present|حاضر|late|متأخر/i;

export function isOpenStatus(status: string | null): boolean {
  return status === null || PENDING_RE.test(status);
}

function pickString(row: Row, keys: string[]): string | null {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim().length > 0) return value;
    if (typeof value === "number") return String(value);
  }
  return null;
}

/** تاريخ بتوقيت عدن (Asia/Aden) بصيغة YYYY-MM-DD. */
export function adenDateString(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Aden",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function percent(present: number, total: number): number | null {
  if (total === 0) return null;
  return Math.round((present / total) * 100);
}

export function computeSupervisorDashboard(input: SupervisorDashboardInput): SupervisorDashboard {
  const now = input.now ?? new Date();
  const scopeIds = input.scopeDepartmentIds === null ? null : new Set(input.scopeDepartmentIds);
  const inScope = (departmentId: string | null): boolean =>
    scopeIds === null || (departmentId !== null && scopeIds.has(departmentId));

  const departmentNames =
    input.departments === null || scopeIds === null
      ? []
      : input.departments
          .filter((row) => {
            const id = pickString(row, ["id"]);
            return id !== null && scopeIds.has(id);
          })
          .map((row) => pickString(row, ["name"]) ?? "")
          .filter((name) => name.length > 0);

  // ---- المقررات والشعب داخل النطاق ----
  const scopedCourses =
    input.courses === null
      ? null
      : input.courses.filter((row) => inScope(pickString(row, ["department_id"])));
  const scopedCourseIds = new Set(
    (scopedCourses ?? [])
      .map((row) => pickString(row, ["id"]))
      .filter((id): id is string => id !== null),
  );
  const courseNameById = new Map<string, string>();
  for (const row of scopedCourses ?? []) {
    const id = pickString(row, ["id"]);
    const name = pickString(row, ["name", "title", "code"]);
    if (id && name) courseNameById.set(id, name);
  }
  const scopedSections =
    input.courseSections === null || scopedCourses === null
      ? null
      : input.courseSections.filter((row) => {
          const courseId = pickString(row, ["course_id"]);
          return courseId !== null && scopedCourseIds.has(courseId);
        });
  const scopedSectionIds = new Set(
    (scopedSections ?? [])
      .map((row) => pickString(row, ["id"]))
      .filter((id): id is string => id !== null),
  );
  const courseIdBySection = new Map<string, string>();
  for (const row of scopedSections ?? []) {
    const id = pickString(row, ["id"]);
    const courseId = pickString(row, ["course_id"]);
    if (id && courseId) courseIdBySection.set(id, courseId);
  }

  // ---- الطلاب داخل النطاق عبر user_departments ----
  let scopedStudents: Row[] | null = null;
  if (input.students !== null && input.userDepartments !== null) {
    if (scopeIds === null) {
      scopedStudents = input.students;
    } else {
      const scopedUserIds = new Set(
        input.userDepartments
          .filter((row) => inScope(pickString(row, ["department_id"])))
          .map((row) => pickString(row, ["user_id"]))
          .filter((id): id is string => id !== null),
      );
      scopedStudents = input.students.filter((row) => {
        const userId = pickString(row, ["user_id"]);
        return userId !== null && scopedUserIds.has(userId);
      });
    }
  }

  // ---- سلسلة الحضور: سجل ← جلسة ← محاضرة ← شعبة داخل النطاق ----
  const sectionByLecture = new Map<string, string>();
  if (input.lectures !== null) {
    for (const row of input.lectures) {
      const id = pickString(row, ["id"]);
      const sectionId = pickString(row, ["section_id"]);
      if (id && sectionId && scopedSectionIds.has(sectionId)) {
        sectionByLecture.set(id, sectionId);
      }
    }
  }
  const sectionBySession = new Map<string, string>();
  if (input.attendanceSessions !== null) {
    for (const row of input.attendanceSessions) {
      const id = pickString(row, ["id"]);
      const lectureId = pickString(row, ["lecture_id"]);
      const sectionId = lectureId ? sectionByLecture.get(lectureId) : undefined;
      if (id && sectionId) sectionBySession.set(id, sectionId);
    }
  }
  const attendanceChainReady =
    input.lectures !== null && input.attendanceSessions !== null && scopedSections !== null;
  const scopedRecords =
    input.attendanceRecords === null || !attendanceChainReady
      ? null
      : input.attendanceRecords.filter((row) => {
          const sessionId = pickString(row, ["session_id"]);
          return sessionId !== null && sectionBySession.has(sessionId);
        });
  const sectionByRecord = new Map<string, string>();
  for (const row of scopedRecords ?? []) {
    const id = pickString(row, ["id"]);
    const sessionId = pickString(row, ["session_id"]);
    const sectionId = sessionId ? sectionBySession.get(sessionId) : undefined;
    if (id && sectionId) sectionByRecord.set(id, sectionId);
  }

  const presentCount = (scopedRecords ?? []).filter((row) => {
    const status = pickString(row, ["status", "attendance_status"]);
    return status !== null && PRESENT_RE.test(status);
  }).length;
  const attendancePercent =
    scopedRecords === null ? null : percent(presentCount, scopedRecords.length);

  // نسبة حضور كل مقرر (للرسم والتنبيه) — من السجلات نفسها فقط.
  let attendanceByCourse: SupervisorChartBar[] | null = null;
  const lowAttendanceCourses: Array<{ courseName: string; percent: number }> = [];
  if (scopedRecords !== null) {
    const totals = new Map<string, { present: number; total: number }>();
    for (const row of scopedRecords) {
      const sessionId = pickString(row, ["session_id"]);
      const sectionId = sessionId ? sectionBySession.get(sessionId) : undefined;
      const courseId = sectionId ? courseIdBySection.get(sectionId) : undefined;
      if (!courseId) continue;
      const entry = totals.get(courseId) ?? { present: 0, total: 0 };
      entry.total += 1;
      const status = pickString(row, ["status", "attendance_status"]);
      if (status !== null && PRESENT_RE.test(status)) entry.present += 1;
      totals.set(courseId, entry);
    }
    attendanceByCourse = [...totals.entries()]
      .map(([courseId, entry]) => ({
        label: courseNameById.get(courseId) ?? courseId,
        value: percent(entry.present, entry.total) ?? 0,
      }))
      .sort((a, b) => a.value - b.value)
      .slice(0, 8);
    for (const bar of attendanceByCourse) {
      if (bar.value < LOW_ATTENDANCE_THRESHOLD) {
        lowAttendanceCourses.push({ courseName: bar.label, percent: bar.value });
      }
    }
  }

  // ---- الاختبارات القادمة داخل النطاق ----
  let exams: SupervisorDashboard["exams"] = null;
  if (input.exams !== null && scopedSections !== null) {
    const upcoming = input.exams
      .filter((row) => {
        const sectionId = pickString(row, ["section_id"]);
        if (sectionId === null || !scopedSectionIds.has(sectionId)) return false;
        const startsAt = pickString(row, ["starts_at", "start_at", "exam_date"]);
        if (!startsAt) return false;
        const parsed = new Date(startsAt);
        return !Number.isNaN(parsed.getTime()) && parsed.getTime() >= now.getTime();
      })
      .sort((a, b) =>
        (pickString(a, ["starts_at", "start_at", "exam_date"]) ?? "").localeCompare(
          pickString(b, ["starts_at", "start_at", "exam_date"]) ?? "",
        ),
      )
      .map((row) => {
        const sectionId = pickString(row, ["section_id"]);
        const courseId = sectionId ? courseIdBySection.get(sectionId) : undefined;
        return {
          id: pickString(row, ["id"]),
          courseName: courseId ? (courseNameById.get(courseId) ?? null) : null,
          examType: deriveExamType(pickString(row, ["title"])) ?? pickString(row, ["type"]),
          startsAt: pickString(row, ["starts_at", "start_at", "exam_date"]),
        };
      });
    exams = { upcoming };
  }

  // ---- الحجوزات المعلّقة داخل النطاق عبر قاعات القسم ----
  let bookings: SupervisorDashboard["bookings"] = null;
  if (input.roomBookings !== null && input.rooms !== null) {
    const scopedRooms = new Map<string, string | null>();
    for (const row of input.rooms) {
      const id = pickString(row, ["id"]);
      if (id && inScope(pickString(row, ["department_id"]))) {
        scopedRooms.set(id, pickString(row, ["name", "code"]));
      }
    }
    const pending = input.roomBookings
      .filter((row) => {
        const roomId = pickString(row, ["room_id"]);
        if (roomId === null || !scopedRooms.has(roomId)) return false;
        return isOpenStatus(pickString(row, ["status"]));
      })
      .sort((a, b) =>
        (pickString(a, ["starts_at", "start_at"]) ?? "").localeCompare(
          pickString(b, ["starts_at", "start_at"]) ?? "",
        ),
      )
      .map((row) => {
        const roomId = pickString(row, ["room_id"]);
        return {
          id: pickString(row, ["id"]),
          roomLabel: roomId ? (scopedRooms.get(roomId) ?? null) : null,
          startsAt: pickString(row, ["starts_at", "start_at"]),
          statusLabel: pickString(row, ["status"]),
        };
      });
    bookings = { pending };
  }

  // ---- الاعتراضات المفتوحة والأعذار المعلّقة عبر سلسلة الحضور ----
  const openCount = (rows: Row[] | null): number | null => {
    if (rows === null || scopedRecords === null) return null;
    return rows.filter((row) => {
      const recordId = pickString(row, ["attendance_record_id"]);
      if (recordId === null || !sectionByRecord.has(recordId)) return false;
      return isOpenStatus(pickString(row, ["status", "review_status"]));
    }).length;
  };
  const openObjections = openCount(input.attendanceAppeals);
  const pendingExcuses = openCount(input.absenceExcuses);

  // ---- رسوم التوزيع من القيم المسجلة فقط ----
  const distribution = (rows: Row[] | null, keys: string[]): SupervisorChartBar[] | null => {
    if (rows === null) return null;
    const counts = new Map<string, number>();
    for (const row of rows) {
      const label = pickString(row, keys);
      if (!label) continue;
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  };
  const studentsByLevel = distribution(scopedStudents, ["academic_level", "level"]);
  const sectionsByStatus = distribution(scopedSections, ["status"]);

  const indicators: SupervisorDashboard["indicators"] = {
    students: scopedStudents === null ? null : scopedStudents.length,
    sections: scopedSections === null ? null : scopedSections.length,
    courses: scopedCourses === null ? null : scopedCourses.length,
    attendancePercent,
    upcomingExams: exams === null ? null : exams.upcoming.length,
    pendingBookings: bookings === null ? null : bookings.pending.length,
    openObjections,
  };

  const alertsAvailable = scopedRecords !== null || bookings !== null || openObjections !== null;
  const alerts: SupervisorDashboard["alerts"] = alertsAvailable
    ? {
        lowAttendanceCourses,
        pendingBookings: indicators.pendingBookings,
        openObjections,
        pendingExcuses,
        total:
          lowAttendanceCourses.length +
          (indicators.pendingBookings ?? 0) +
          (openObjections ?? 0) +
          (pendingExcuses ?? 0),
      }
    : null;

  const stateOf = (available: boolean, hasData: boolean): SectionState =>
    !available ? "unavailable" : hasData ? "ok" : "empty";

  return {
    date: adenDateString(now),
    scope: {
      departmentIds: input.scopeDepartmentIds,
      departmentNames,
    },
    indicators,
    exams,
    bookings,
    charts: { attendanceByCourse, studentsByLevel, sectionsByStatus },
    alerts,
    sections: {
      indicators: stateOf(
        scopedCourses !== null || scopedStudents !== null,
        (indicators.courses ?? 0) + (indicators.students ?? 0) > 0,
      ),
      exams: stateOf(exams !== null, (exams?.upcoming.length ?? 0) > 0),
      bookings: stateOf(bookings !== null, (bookings?.pending.length ?? 0) > 0),
      charts: stateOf(
        attendanceByCourse !== null || studentsByLevel !== null || sectionsByStatus !== null,
        (attendanceByCourse?.length ?? 0) +
          (studentsByLevel?.length ?? 0) +
          (sectionsByStatus?.length ?? 0) >
          0,
      ),
      alerts: stateOf(alerts !== null, (alerts?.total ?? 0) > 0),
    },
  };
}

/** لوحة المشرف للمشرف ومدير النظام فقط (رئيس القسم له لوحته). */
export function roleMayAccessSupervisorDashboard(roleNames: string[]): boolean {
  return roleNames.some((role) => role === "supervisor" || role === "admin");
}

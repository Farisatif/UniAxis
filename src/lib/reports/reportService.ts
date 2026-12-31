/**
 * خدمة التقارير — تقارير إدارية وأكاديمية موثوقة تجمع
 * بياناتها من جداول الخدمات المالكة لها، بنسب وتقريب
 * موحدين، وتقييد بنطاق قسم المستخدم، واستبعاد السجلات
 * غير المعتمدة من التقارير الرسمية.
 */
import { forbidden } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

/** نسبة موحدة الأسلوب عبر كل التقارير: خانتان عشريتان. */
export const percent = (part: number, total: number): number =>
  total === 0 ? 0 : Math.round((part / total) * 10000) / 100;

export interface AttendanceRecordRow {
  studentId: string;
  sectionId: string;
  status: string;
  approved: boolean;
}

export interface ReportRepository {
  listSections(
    courseId?: string,
    departmentId?: string,
  ): Promise<Array<{ id: string; courseId: string; departmentId: string }>>;
  listEnrollments(
    sectionIds: string[],
  ): Promise<Array<{ studentId: string; sectionId: string; status: string }>>;
  listAttendance(sectionIds: string[]): Promise<AttendanceRecordRow[]>;
  listExams(
    departmentId?: string,
  ): Promise<
    Array<{ id: string; courseId: string; departmentId: string; startsAt: string; status: string }>
  >;
}

export interface ReportMeta {
  inputs: Record<string, string>;
  generatedAt: string;
}

const meta = (inputs: Record<string, string>): ReportMeta => ({
  inputs,
  generatedAt: new Date().toISOString(),
});

function assertDepartmentScope(userDepartmentIds: string[], departmentId: string) {
  if (!userDepartmentIds.includes(departmentId)) {
    throw forbidden("التقرير مقيد بنطاق قسم المستخدم");
  }
}

export function createReportService(repo: ReportRepository) {
  /** تقرير حضور مقرر: أرقامه من سجلات معتمدة فقط. */
  async function courseAttendanceReport(courseId: string) {
    const sections = await repo.listSections(courseId);
    const records = (await repo.listAttendance(sections.map((s) => s.id))).filter(
      (r) => r.approved,
    );
    const present = records.filter((r) => r.status === "present").length;
    const absent = records.filter((r) => r.status === "absent").length;
    const late = records.filter((r) => r.status === "late").length;
    const excused = records.filter((r) => r.status === "excused").length;
    return {
      meta: meta({ courseId }),
      total: records.length,
      present,
      absent,
      late,
      excused,
      attendanceRate: percent(present + late, records.length),
      absenceRate: percent(absent, records.length),
    };
  }

  /** تقرير غياب طالب عبر شعبه. */
  async function studentAbsenceReport(studentId: string) {
    const sections = await repo.listSections();
    const records = (await repo.listAttendance(sections.map((s) => s.id))).filter(
      (r) => r.approved && r.studentId === studentId,
    );
    const absent = records.filter((r) => r.status === "absent").length;
    return {
      meta: meta({ studentId }),
      total: records.length,
      absent,
      absenceRate: percent(absent, records.length),
    };
  }

  /** قوائم شعب: المسجلون فعليًا في كل شعبة. */
  async function sectionListsReport(departmentId: string, userDepartmentIds: string[]) {
    assertDepartmentScope(userDepartmentIds, departmentId);
    const sections = await repo.listSections(undefined, departmentId);
    const enrollments = (await repo.listEnrollments(sections.map((s) => s.id))).filter(
      (e) => e.status === "enrolled",
    );
    return {
      meta: meta({ departmentId }),
      sections: sections.map((s) => ({
        sectionId: s.id,
        courseId: s.courseId,
        enrolled: enrollments.filter((e) => e.sectionId === s.id).length,
      })),
      totalEnrolled: enrollments.length,
    };
  }

  /** جداول اختبارات قسم مرتبة زمنيًا. */
  async function examScheduleReport(departmentId: string, userDepartmentIds: string[]) {
    assertDepartmentScope(userDepartmentIds, departmentId);
    const exams = (await repo.listExams(departmentId))
      .filter((e) => e.status !== "cancelled")
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return { meta: meta({ departmentId }), exams, total: exams.length };
  }

  /** إحصاءات قسم: تساوي مجموع وحداتها بندًا بندًا. */
  async function departmentStatsReport(departmentId: string, userDepartmentIds: string[]) {
    assertDepartmentScope(userDepartmentIds, departmentId);
    const sections = await repo.listSections(undefined, departmentId);
    const courseIds = [...new Set(sections.map((s) => s.courseId))];
    const perCourse = [];
    for (const courseId of courseIds) {
      perCourse.push({ courseId, ...(await courseAttendanceReport(courseId)) });
    }
    const total = perCourse.reduce((sum, c) => sum + c.total, 0);
    const present = perCourse.reduce((sum, c) => sum + c.present, 0);
    const absent = perCourse.reduce((sum, c) => sum + c.absent, 0);
    const lists = await sectionListsReport(departmentId, userDepartmentIds);
    return {
      meta: meta({ departmentId }),
      courses: perCourse.length,
      sections: sections.length,
      totalEnrolled: lists.totalEnrolled,
      attendanceRecords: total,
      present,
      absent,
      attendanceRate: percent(present, total),
      absenceRate: percent(absent, total),
      perCourse,
    };
  }

  return {
    courseAttendanceReport,
    studentAbsenceReport,
    sectionListsReport,
    examScheduleReport,
    departmentStatsReport,
  };
}

type Row = Record<string, unknown>;

export function createSupabaseReportRepository(): ReportRepository {
  const db = getAdminClient();
  if (!db) throw new Error("عميل قاعدة البيانات غير متاح");
  return {
    async listSections(courseId, departmentId) {
      const { data: courses } = await db.from("courses").select("id,department_id");
      const deptByCourse = new Map(
        ((courses as Row[]) ?? []).map((c) => [String(c.id), String(c.department_id ?? "")]),
      );
      const { data, error } = await db.from("course_sections").select("id,course_id");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? [])
        .map((r) => ({
          id: String(r.id),
          courseId: String(r.course_id),
          departmentId: deptByCourse.get(String(r.course_id)) ?? "",
        }))
        .filter((s) => !courseId || s.courseId === courseId)
        .filter((s) => !departmentId || s.departmentId === departmentId);
    },
    async listEnrollments(sectionIds) {
      if (sectionIds.length === 0) return [];
      const { data, error } = await db
        .from("student_enrollments")
        .select("student_id,section_id,status")
        .in("section_id", sectionIds);
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        studentId: String(r.student_id),
        sectionId: String(r.section_id),
        status: String(r.status),
      }));
    },
    async listAttendance(sectionIds) {
      if (sectionIds.length === 0) return [];
      const { data: sessions } = await db
        .from("attendance_sessions")
        .select("id,section_id,status")
        .in("section_id", sectionIds);
      const sessionRows = (sessions as Row[]) ?? [];
      const sectionBySession = new Map(
        sessionRows.map((s) => [String(s.id), String(s.section_id)]),
      );
      const approvedSessions = new Set(
        sessionRows.filter((s) => s.status === "closed").map((s) => String(s.id)),
      );
      if (sessionRows.length === 0) return [];
      const { data, error } = await db
        .from("attendance_records")
        .select("student_id,session_id,status")
        .in(
          "session_id",
          sessionRows.map((s) => String(s.id)),
        );
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => ({
        studentId: String(r.student_id),
        sectionId: sectionBySession.get(String(r.session_id)) ?? "",
        status: String(r.status),
        approved: approvedSessions.has(String(r.session_id)),
      }));
    },
    async listExams(departmentId) {
      const { data: courses } = await db.from("courses").select("id,department_id");
      const deptByCourse = new Map(
        ((courses as Row[]) ?? []).map((c) => [String(c.id), String(c.department_id ?? "")]),
      );
      const { data, error } = await db.from("exams").select("id,course_id,starts_at,status");
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? [])
        .map((r) => ({
          id: String(r.id),
          courseId: String(r.course_id ?? ""),
          departmentId: deptByCourse.get(String(r.course_id ?? "")) ?? "",
          startsAt: String(r.starts_at),
          status: String(r.status),
        }))
        .filter((e) => !departmentId || e.departmentId === departmentId);
    },
  };
}

export const reportService = () => createReportService(createSupabaseReportRepository());

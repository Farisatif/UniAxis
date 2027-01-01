/**
 * مسارات التقارير — مهمة «التقارير» (1 يناير 2027).
 *
 * الواجهة فوق خدمة التقارير المعتمدة (PR #89) دون تعديل منطق
 * حسابها. البوابات بالترتيب، بنمط إشغال القاعات:
 * 1) مصادقة ونطاق قسم (authorizeResource قراءة) — بلا جلسة 401.
 * 2) منحة reports:view الحية للعرض وreports:export للتصدير؛
 *    مدير النظام (النطاق العالمي) يتجاوز فحص المنحة كما يتجاوز
 *    عزل القسم. مصفوفة الصلاحيات المعتمدة: admin/head/supervisor
 *    عرض وتصدير، doctor عرض فقط، student بلا وحدة تقارير أصلًا
 *    فلا يمر إلا بمنحة صريحة وعندها غيابه لنفسه فقط.
 * 3) نطاق الدور: رئيس/مشرف قسمه، دكتور مقررات شعبه المسندة
 *    فقط (حضور مقرر)، طالب بياناته لنفسه فقط. خارج النطاق 403
 *    صريح، وتعذر التحقق من المنحة رفض مغلق.
 *
 * التصدير CSV/XLSX من نفس التقرير المشكّل المعروض، باسم ملف
 * واضح بنوع التقرير وتاريخ توليده. لا نطاق تاريخ ولا تقارير
 * خارج الخمسة التي تدعمها الخدمة — لا اختراع.
 */
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { forbidden, validationError } from "@/lib/errors/app-error";
import { successResponse, withErrorHandler } from "@/lib/errors/error-handler";
import {
  buildCsv,
  exportFileName,
  exportRows,
  REPORT_DEFS,
  reportDef,
  shapeReport,
  type GeneratedReport,
  type ReportType,
} from "@/lib/reports/reportView";
import { reportService } from "@/lib/reports/reportService";
import { getAdminClient } from "@/lib/supabase/admin";
import { authorizeResource, fetchActorPermissions, type Authorize } from "./authorize";
import type { ActorScope } from "./departmentIsolation";
import { resolveOwnedSectionIds } from "./ownedSections";

export interface CatalogDepartment {
  id: string;
  label: string;
}
export interface CatalogCourse {
  id: string;
  label: string;
  departmentId: string;
}
export interface CatalogStudent {
  id: string;
  label: string;
  departmentIds: string[];
}
export interface StudentInfo {
  userId: string | null;
  departmentIds: string[];
  label: string;
}

type ReportService = ReturnType<typeof reportService>;

export interface ReportsDeps {
  authorize?: Authorize;
  /** منح المنفّذ الحية «module:action». */
  grants?: (userId: string) => Promise<Set<string>>;
  service?: () => ReportService;
  listDepartments?: () => Promise<CatalogDepartment[]>;
  listCourses?: () => Promise<CatalogCourse[]>;
  listStudents?: () => Promise<CatalogStudent[]>;
  studentInfo?: (studentId: string) => Promise<StudentInfo | null>;
  /** مقررات شعب الدكتور المسندة إليه. */
  ownedCourseIds?: (userId: string) => Promise<string[]>;
  /** معرّف طالب المنفّذ نفسه إن كان طالبًا. */
  selfStudentId?: (userId: string) => Promise<string | null>;
}

type Row = Record<string, unknown>;
const str = (row: Row, key: string): string =>
  typeof row[key] === "string" ? (row[key] as string) : "";

async function liveGrants(userId: string): Promise<Set<string>> {
  const actor = await fetchActorPermissions(userId);
  const grants = new Set<string>();
  for (const set of actor.grantsByRole.values()) for (const g of set) grants.add(g);
  return grants;
}

async function liveDepartments(): Promise<CatalogDepartment[]> {
  const { data, error } = await getAdminClient()
    .from("academic_departments")
    .select("id,code,name");
  if (error) throw error;
  return ((data ?? []) as Row[]).map((r) => ({
    id: str(r, "id"),
    label: str(r, "name") || str(r, "code") || str(r, "id"),
  }));
}

async function liveCourses(): Promise<CatalogCourse[]> {
  const { data, error } = await getAdminClient()
    .from("courses")
    .select("id,code,name,department_id");
  if (error) throw error;
  return ((data ?? []) as Row[]).map((r) => ({
    id: str(r, "id"),
    label: [str(r, "code"), str(r, "name")].filter(Boolean).join(" — ") || str(r, "id"),
    departmentId: str(r, "department_id"),
  }));
}

async function studentDepartments(userId: string | null): Promise<string[]> {
  if (!userId) return [];
  const { data, error } = await getAdminClient()
    .from("user_departments")
    .select("department_id")
    .eq("user_id", userId);
  if (error) throw error;
  return ((data ?? []) as Row[]).map((r) => str(r, "department_id")).filter(Boolean);
}

async function liveStudents(): Promise<CatalogStudent[]> {
  const db = getAdminClient();
  const { data, error } = await db.from("students").select("id,student_number,user_id");
  if (error) throw error;
  const students = (data ?? []) as Row[];
  const userIds = students.map((s) => str(s, "user_id")).filter(Boolean);
  const names = new Map<string, string>();
  if (userIds.length > 0) {
    const users = await db.from("users").select("id,full_name").in("id", userIds);
    if (!users.error) {
      for (const u of (users.data ?? []) as Row[]) names.set(str(u, "id"), str(u, "full_name"));
    }
  }
  const result: CatalogStudent[] = [];
  for (const s of students) {
    const userId = str(s, "user_id") || null;
    result.push({
      id: str(s, "id"),
      label: [names.get(userId ?? ""), str(s, "student_number")].filter(Boolean).join(" — "),
      departmentIds: await studentDepartments(userId),
    });
  }
  return result;
}

async function liveStudentInfo(studentId: string): Promise<StudentInfo | null> {
  const db = getAdminClient();
  const { data, error } = await db
    .from("students")
    .select("id,student_number,user_id")
    .eq("id", studentId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as Row;
  const userId = str(row, "user_id") || null;
  let name = "";
  if (userId) {
    const user = await db.from("users").select("full_name").eq("id", userId).maybeSingle();
    if (!user.error && user.data) name = str(user.data as Row, "full_name");
  }
  return {
    userId,
    departmentIds: await studentDepartments(userId),
    label: [name, str(row, "student_number")].filter(Boolean).join(" — ") || studentId,
  };
}

async function liveOwnedCourseIds(userId: string): Promise<string[]> {
  const sectionIds = await resolveOwnedSectionIds(userId);
  if (sectionIds.length === 0) return [];
  const { data, error } = await getAdminClient()
    .from("course_sections")
    .select("course_id")
    .in("id", sectionIds);
  if (error) return [];
  return [...new Set(((data ?? []) as Row[]).map((r) => str(r, "course_id")).filter(Boolean))];
}

async function liveSelfStudentId(userId: string): Promise<string | null> {
  const { data, error } = await getAdminClient()
    .from("students")
    .select("id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) return null;
  return str(data as Row, "id") || null;
}

const STAFF_ROLES = ["admin", "head", "supervisor"];

/** التقارير المسموحة لدور المنفّذ — كل دور يرى تقاريره فقط. */
function allowedTypes(scope: ActorScope): ReportType[] {
  if (scope.global || scope.roleNames.some((r) => STAFF_ROLES.includes(r))) {
    return REPORT_DEFS.map((d) => d.type);
  }
  if (scope.roleNames.includes("doctor")) return ["course-attendance"];
  if (scope.roleNames.includes("student")) return ["student-absence"];
  return [];
}

async function requireGrant(
  deps: Required<Pick<ReportsDeps, "grants">>,
  scope: ActorScope,
  grant: string,
): Promise<boolean> {
  if (scope.global) return true;
  let grants: Set<string>;
  try {
    grants = await deps.grants(scope.userId);
  } catch {
    throw forbidden("تعذّر التحقق من صلاحية التقارير.");
  }
  if (!grants.has(grant)) {
    throw forbidden(`لا صلاحية للتقارير (${grant}).`);
  }
  return grants.has("reports:export");
}

function resolveDeps(deps: ReportsDeps) {
  return {
    authorize: deps.authorize ?? authorizeResource,
    grants: deps.grants ?? liveGrants,
    service: deps.service ?? reportService,
    listDepartments: deps.listDepartments ?? liveDepartments,
    listCourses: deps.listCourses ?? liveCourses,
    listStudents: deps.listStudents ?? liveStudents,
    studentInfo: deps.studentInfo ?? liveStudentInfo,
    ownedCourseIds: deps.ownedCourseIds ?? liveOwnedCourseIds,
    selfStudentId: deps.selfStudentId ?? liveSelfStudentId,
  };
}

/** GET /api/reports/catalog — تقارير الدور وخيارات معاييرها داخل النطاق. */
export function createReportsCatalogHandler(deps: ReportsDeps = {}) {
  const d = resolveDeps(deps);
  return withErrorHandler(async (request: NextRequest) => {
    const scope = await d.authorize(request, "read");
    const canExport = await requireGrant(d, scope, "reports:view");
    const types = allowedTypes(scope);
    if (types.length === 0) throw forbidden("لا تقارير مسموحة لهذا الدور.");
    const staff = scope.global || scope.roleNames.some((r) => STAFF_ROLES.includes(r));
    const doctor = !staff && scope.roleNames.includes("doctor");

    const [departments, courses, students] = await Promise.all([
      d.listDepartments(),
      d.listCourses(),
      staff ? d.listStudents() : Promise.resolve([] as CatalogStudent[]),
    ]);
    const visibleDepartments = scope.global
      ? departments
      : departments.filter((dept) => scope.departmentIds.includes(dept.id));
    let visibleCourses = scope.global
      ? courses
      : courses.filter((c) => scope.departmentIds.includes(c.departmentId));
    if (doctor) {
      const owned = new Set(await d.ownedCourseIds(scope.userId));
      visibleCourses = visibleCourses.filter((c) => owned.has(c.id));
    }
    if (!staff && !doctor) visibleCourses = [];
    const visibleStudents = scope.global
      ? students
      : students.filter((s) => s.departmentIds.some((id) => scope.departmentIds.includes(id)));

    return successResponse({
      reports: REPORT_DEFS.filter((def) => types.includes(def.type)),
      departments: visibleDepartments,
      courses: visibleCourses.map(({ id, label, departmentId }) => ({ id, label, departmentId })),
      students: visibleStudents.map(({ id, label }) => ({ id, label })),
      selfStudentId: staff || doctor ? null : await d.selfStudentId(scope.userId),
      canExport,
    });
  });
}

function paramError(field: string, message: string) {
  return validationError([{ field, code: "REQUIRED", message }], message);
}

/** GET /api/reports/generate?type=…[&format=csv|xlsx] — توليد أو تصدير. */
export function createReportsGenerateHandler(deps: ReportsDeps = {}) {
  const d = resolveDeps(deps);
  return withErrorHandler(async (request: NextRequest) => {
    const scope = await d.authorize(request, "read");
    await requireGrant(d, scope, "reports:view");
    const params = request.nextUrl.searchParams;
    const type = params.get("type") ?? "";
    const def = reportDef(type);
    if (!def) throw paramError("type", "نوع التقرير غير معروف.");
    if (!allowedTypes(scope).includes(def.type)) {
      throw forbidden("هذا التقرير غير مسموح لدورك.");
    }
    const format = params.get("format");
    if (format !== null && format !== "csv" && format !== "xlsx") {
      throw paramError("format", "صيغة التصدير المدعومة: csv أو xlsx.");
    }
    if (format !== null) await requireGrant(d, scope, "reports:export");

    const service = d.service();
    const departmentIds = scope.global ? null : [...scope.departmentIds];
    let report: GeneratedReport;

    if (def.param === "department") {
      const departmentId = params.get("departmentId") ?? "";
      if (!departmentId) throw paramError("departmentId", "القسم مطلوب لهذا التقرير.");
      if (departmentIds && !departmentIds.includes(departmentId)) {
        throw forbidden("التقرير مقيد بنطاق قسم المستخدم.");
      }
      const departments = await d.listDepartments();
      const label = departments.find((dept) => dept.id === departmentId)?.label ?? departmentId;
      const scopeIds = departmentIds ?? [departmentId];
      const data =
        def.type === "section-lists"
          ? await service.sectionListsReport(departmentId, scopeIds)
          : def.type === "exam-schedule"
            ? await service.examScheduleReport(departmentId, scopeIds)
            : await service.departmentStatsReport(departmentId, scopeIds);
      report = shapeReport(def.type, data as Row, {
        scopeLabel: `قسم ${label}`,
        inputsLabel: `القسم: ${label} — كل السجلات المعتمدة`,
      });
    } else if (def.param === "course") {
      const courseId = params.get("courseId") ?? "";
      if (!courseId) throw paramError("courseId", "المقرر مطلوب لهذا التقرير.");
      const courses = await d.listCourses();
      const course = courses.find((c) => c.id === courseId);
      if (!course) throw forbidden("المقرر خارج نطاقك أو غير موجود.");
      if (departmentIds && !departmentIds.includes(course.departmentId)) {
        throw forbidden("التقرير مقيد بنطاق قسم المستخدم.");
      }
      const staff = scope.global || scope.roleNames.some((r) => STAFF_ROLES.includes(r));
      if (!staff) {
        const owned = await d.ownedCourseIds(scope.userId);
        if (!owned.includes(courseId)) {
          throw forbidden("الدكتور يرى تقارير مقرراته المسندة فقط.");
        }
      }
      const departments = await d.listDepartments();
      const deptLabel =
        departments.find((dept) => dept.id === course.departmentId)?.label ?? course.departmentId;
      const data = await service.courseAttendanceReport(courseId);
      report = shapeReport(def.type, data as Row, {
        scopeLabel: `قسم ${deptLabel}`,
        inputsLabel: `مقرر: ${course.label} — كل السجلات المعتمدة`,
      });
    } else {
      const studentId = params.get("studentId") ?? "";
      if (!studentId) throw paramError("studentId", "الطالب مطلوب لهذا التقرير.");
      const info = await d.studentInfo(studentId);
      if (!info) throw forbidden("الطالب خارج نطاقك أو غير موجود.");
      const staff = scope.global || scope.roleNames.some((r) => STAFF_ROLES.includes(r));
      const isSelf = info.userId !== null && info.userId === scope.userId;
      const inScope =
        scope.global || info.departmentIds.some((id) => scope.departmentIds.includes(id));
      if (!isSelf && !(staff && inScope)) {
        throw forbidden("بيانات الطالب لنفسه أو لإدارة قسمه فقط.");
      }
      const data = await service.studentAbsenceReport(studentId);
      report = shapeReport(def.type, data as Row, {
        scopeLabel: isSelf ? "بياناتي" : "نطاق قسم الطالب",
        inputsLabel: `طالب: ${info.label} — كل السجلات المعتمدة`,
      });
    }

    if (format === "csv") {
      return new NextResponse(buildCsv(report), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${exportFileName(report.type, report.generatedAt, "csv")}"`,
          "Cache-Control": "no-store",
        },
      });
    }
    if (format === "xlsx") {
      const sheet = XLSX.utils.aoa_to_sheet(exportRows(report));
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, sheet, "التقرير");
      const body = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
      return new NextResponse(body as BodyInit, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${exportFileName(report.type, report.generatedAt, "xlsx")}"`,
          "Cache-Control": "no-store",
        },
      });
    }
    return successResponse(report);
  });
}

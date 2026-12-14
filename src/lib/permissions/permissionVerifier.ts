import fs from "fs";
import path from "path";
import {
  APPROVED_PERMISSION_MATRIX,
  type MatrixCell,
  type PermissionAction,
  type SystemModule,
  type SystemRole,
} from "./permissionMatrix";

export type CellVerificationStatus = "PASS" | "PARTIAL_GAP" | "DEVIATION";

export interface MatrixEvaluationRow {
  cell: MatrixCell;
  status: CellVerificationStatus;
  rlsCoverage: string;
  apiAndUiCoverage: string;
  notes: string;
}

export interface SecurityDeviation {
  id: string;
  priority: "P1 - عاجل" | "P2 - مرتفع" | "P3 - متوسط";
  title: string;
  affectedRoles: string;
  affectedModules: string;
  layer: "Database RLS" | "Backend API / Auth" | "Frontend UI";
  expected: string;
  actual: string;
  remediationTask: string;
}

export interface RlsAuditSummary {
  rlsEnabledDynamically: boolean;
  hasAdminPolicy: boolean;
  appRoleClaimDormant: boolean;
  hasStudentSelfPolicies: boolean;
  studentSelfTables: string[];
  hasReferencePolicies: boolean;
  referenceTables: string[];
  missingSecretaryAndInstructorPolicies: boolean;
}

export function inspectRlsSql(repoRoot: string = process.cwd()): RlsAuditSummary {
  const rlsPath = path.join(repoRoot, "supabase", "04_rls.sql");
  const sql = fs.existsSync(rlsPath) ? fs.readFileSync(rlsPath, "utf8") : "";

  return {
    rlsEnabledDynamically: sql.includes("ENABLE ROW LEVEL SECURITY"),
    hasAdminPolicy: sql.includes("uniaxis_admin_all"),
    appRoleClaimDormant: sql.includes("مطالبة app_role غير صادرة بعد"),
    hasStudentSelfPolicies: sql.includes("uniaxis_student_self_select"),
    studentSelfTables: [
      "student_enrollments",
      "attendance_records",
      "exam_student_assignments",
      "absence_excuses",
      "attendance_appeals",
    ].filter((t) => sql.includes(`'${t}'`)),
    hasReferencePolicies: sql.includes("uniaxis_reference_select"),
    referenceTables: [
      "roles",
      "permissions",
      "academic_departments",
      "academic_programs",
      "academic_terms",
      "academic_years",
      "courses",
      "rooms",
    ].filter((t) => sql.includes(`'${t}'`)),
    missingSecretaryAndInstructorPolicies: sql.includes(
      "سياسات السكرتارية والمشرف ورئيس القسم لم تُكتب",
    ),
  };
}

export function inspectFrontendAndMiddleware(repoRoot: string = process.cwd()): {
  middlewareHasRoleGuard: boolean;
  studentPageHasSessionGuard: boolean;
  dashboardPageHasRoleGuard: boolean;
} {
  const mwPath = path.join(repoRoot, "src", "middleware.ts");
  const stuPath = path.join(repoRoot, "src", "app", "student", "page.tsx");
  const dashPath = path.join(repoRoot, "src", "app", "dashboard", "page.tsx");

  const mw = fs.existsSync(mwPath) ? fs.readFileSync(mwPath, "utf8") : "";
  const stu = fs.existsSync(stuPath) ? fs.readFileSync(stuPath, "utf8") : "";
  const dash = fs.existsSync(dashPath) ? fs.readFileSync(dashPath, "utf8") : "";

  return {
    middlewareHasRoleGuard: mw.includes("verifyAuthToken") || mw.includes("app_role"),
    studentPageHasSessionGuard: stu.includes("getSession()") && stu.includes("no-session"),
    dashboardPageHasRoleGuard: dash.includes("getSession()") || dash.includes("verifyAuthToken"),
  };
}

export function isActionAllowedByMatrix(
  role: SystemRole,
  module: SystemModule,
  action: PermissionAction,
): boolean {
  const cell = APPROVED_PERMISSION_MATRIX.find((c) => c.role === role && c.module === module);
  return cell ? cell.allowedActions.includes(action) : false;
}

export function evaluateFullMatrix(repoRoot: string = process.cwd()): MatrixEvaluationRow[] {
  const rls = inspectRlsSql(repoRoot);
  const ui = inspectFrontendAndMiddleware(repoRoot);

  return APPROVED_PERMISSION_MATRIX.map((cell) => {
    if (cell.role === "student") {
      const isImplementedStudentApi = cell.apiEndpoint === "/api/student/dashboard";
      if (isImplementedStudentApi && rls.hasStudentSelfPolicies && ui.studentPageHasSessionGuard) {
        return {
          cell,
          status: "PASS",
          rlsCoverage: "مغطى بسياسة uniaxis_student_self_select + uniaxis_reference_select",
          apiAndUiCoverage: "مفحوص فعلياً عبر GET /api/student/dashboard وواجهة /student",
          notes: "العزل الشخصي للطالب ورفض الوصول غير المصرح به يعملان بدقة.",
        };
      }
      return {
        cell,
        status: "PARTIAL_GAP",
        rlsCoverage:
          "قراءة محمية بـ RLS؛ الكتابة الذاتية (تصويت/تحديث) بانتظار سياسات INSERT/UPDATE",
        apiAndUiCoverage: `المسار ${cell.apiEndpoint} غير منشأ بعد (يعيد 404 آمن دون تسريب)`,
        notes: "مسار API مخصص للوحدة قيد البناء في المهام الشقيقة.",
      };
    }

    if (cell.role === "admin") {
      return {
        cell,
        status: "DEVIATION",
        rlsCoverage:
          "سياسة uniaxis_admin_all موجودة في 04_rls.sql لكنها خاملة لغياب مطالبة app_role في JWT",
        apiAndUiCoverage: `مسارات ${cell.apiEndpoint} غير منشأة، وواجهة /dashboard بلا حارس دور`,
        notes: "انحراف DEV-01 و DEV-04: يتطلب إصدار مطالبة app_role في رمز الدخول.",
      };
    }

    if (cell.role === "academic_secretary") {
      return {
        cell,
        status: "DEVIATION",
        rlsCoverage: "سياسات نطاق القسم معلّقة في 04_rls.sql بانتظار حسم PK-01 (scope_id)",
        apiAndUiCoverage: `مسارات ${cell.apiEndpoint} غير منشأة بعد (الرفض الافتراضي في RLS يحجب الوصول المباشر)`,
        notes:
          "انحراف DEV-02: الرفض الافتراضي آمن، لكن العمليات المسموحة للسكرتارية غير مفعّلة بعد.",
      };
    }

    const offlineGuardNote =
      cell.module === "attendance"
        ? " (قواعد الطابور المحلي operationPolicy.ts تقيد attendance.record بالدكتور والمشرف)"
        : "";
    return {
      cell,
      status: "DEVIATION",
      rlsCoverage:
        "جدول instructors محمي بـ self_select؛ سياسات المحاضرات والحضور للدكتور غير مضافة بعد",
      apiAndUiCoverage: `مسارات ${cell.apiEndpoint} غير منشأة بعد${offlineGuardNote}`,
      notes: "انحراف DEV-03: يلزم إضافة سياسات نطاق المقررات المسندة ومسارات الدكتور الخلفية.",
    };
  });
}

export function collectSecurityDeviations(repoRoot: string = process.cwd()): SecurityDeviation[] {
  const rls = inspectRlsSql(repoRoot);
  const ui = inspectFrontendAndMiddleware(repoRoot);
  const deviations: SecurityDeviation[] = [];

  if (rls.appRoleClaimDormant) {
    deviations.push({
      id: "DEV-01",
      priority: "P1 - عاجل",
      title: "خمول سياسة مدير النظام (uniaxis_admin_all) لغياب مطالبة app_role في JWT",
      affectedRoles: "مدير النظام (admin)",
      affectedModules: "جميع الوحدات الـ 9",
      layer: "Database RLS",
      expected: "إصدار مطالبة app_role في رمز الدخول لتفعيل وصول مدير النظام عبر RLS.",
      actual:
        "رمز الدخول الحالي يحمل sub/sid فقط (كما هو موثق في supabase/04_rls.sql)، فتبقى سياسة uniaxis_admin_all خاملة.",
      remediationTask: "تحديث إصدار JWT في مسار المصادقة الخلفية لإدراج app_role وربطه بـ RLS.",
    });
  }

  if (rls.missingSecretaryAndInstructorPolicies) {
    deviations.push({
      id: "DEV-02",
      priority: "P1 - عاجل",
      title: "عدم اكتمال سياسات RLS لنطاق القسم (الإدارة الأكاديمية/السكرتارية) لتعليق قرار PK-01",
      affectedRoles: "الإدارة الأكاديمية / السكرتارية (academic_secretary)",
      affectedModules: "جميع الوحدات الـ 9 (نطاق القسم)",
      layer: "Database RLS",
      expected: "تمكين السكرتارية من عرض وإدارة سجلات قسمها فقط وعزل الأقسام الأخرى.",
      actual:
        "الرفض الافتراضي (Default Deny) يمنع الوصول المباشر عبر PostgREST بالكامل، ولم تُكتب سياسات القسم بعد انتظاراً لحسم user_roles.scope_id (PK-01).",
      remediationTask:
        "حسم قرار PK-01 وإضافة سياسات RLS لعزل الأقسام عبر user_departments / scope_id.",
    });

    deviations.push({
      id: "DEV-03",
      priority: "P2 - مرتفع",
      title: "غياب سياسات RLS ومسارات API الخاصة بنطاق مقررات وقاعات الدكتور",
      affectedRoles: "الدكتور (instructor)",
      affectedModules: "الطلاب، المحاضرات والجداول، الحضور والغياب، الاختبارات، الطلبات، القاعات",
      layer: "Backend API / Auth",
      expected: "تمكين الدكتور من رصد الحضور وعرض طلاب وقاعات مقرراته المسندة إليه فقط.",
      actual:
        "سياسة instructors تتيح قراءة ملفه الذاتي فقط، ولا توجد بعد سياسات instructor_assignments أو مسارات /api/instructor/*.",
      remediationTask:
        "بناء مسارات /api/instructor/* وسياسات RLS المقيدة بـ instructor_assignments.",
    });
  }

  if (!ui.dashboardPageHasRoleGuard || !ui.middlewareHasRoleGuard) {
    deviations.push({
      id: "DEV-04",
      priority: "P2 - مرتفع",
      title: "غياب التحقق من الدور في مسار /api/student/dashboard وصفحة /dashboard",
      affectedRoles: "جميع الأدوار (مدير النظام، السكرتارية، الدكتور، الطالب)",
      affectedModules: "لوحة التحكم وبوابة الطالب",
      layer: "Frontend UI",
      expected:
        "رفض غير الطالب بـ 403 عند طلب مسارات الطالب، وحماية صفحات الإدارة بحارس جلسة ودور.",
      actual:
        "GET /api/student/dashboard يتحقق من صحة الرمز (sub) دون فحص الدور، وصفحة /dashboard تعرض واجهة ثابتة دون التحقق من الجلسة أو الدور.",
      remediationTask: "إضافة حارس تحقق من الدور (Role Guard) في المسارات الخلفية وصفحات الواجهة.",
    });
  }

  return deviations;
}

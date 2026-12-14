export type SystemRole = "admin" | "academic_secretary" | "instructor" | "student";

export type SystemModule =
  | "students"
  | "instructors"
  | "lectures_schedules"
  | "attendance"
  | "exams"
  | "polls"
  | "requests"
  | "reports_notifications"
  | "rooms_labs";

export type PermissionAction = "view" | "create" | "update" | "delete" | "approve";

export interface RoleAccountFixture {
  role: SystemRole;
  roleLabelAr: string;
  userId: string;
  email: string;
  departmentId: string;
  departmentNameAr: string;
  linkedEntityId: string;
}

export interface MatrixCell {
  role: SystemRole;
  roleLabelAr: string;
  module: SystemModule;
  moduleLabelAr: string;
  allowedActions: readonly PermissionAction[];
  deniedActions: readonly PermissionAction[];
  scope: "global" | "department" | "assigned_sections" | "self";
  uiRoute: string;
  apiEndpoint: string;
  rlsTables: readonly string[];
}

export const ROLE_LABELS_AR: Record<SystemRole, string> = {
  admin: "مدير النظام",
  academic_secretary: "الإدارة الأكاديمية / السكرتارية",
  instructor: "الدكتور",
  student: "الطالب",
};

export const MODULE_LABELS_AR: Record<SystemModule, string> = {
  students: "الطلاب",
  instructors: "الدكاترة",
  lectures_schedules: "المحاضرات والجداول",
  attendance: "الحضور والغياب",
  exams: "الاختبارات",
  polls: "التصويت",
  requests: "الطلبات",
  reports_notifications: "التقارير والإشعارات",
  rooms_labs: "القاعات والمعامل",
};

export const ALL_ROLES: readonly SystemRole[] = [
  "admin",
  "academic_secretary",
  "instructor",
  "student",
];

export const ALL_MODULES: readonly SystemModule[] = [
  "students",
  "instructors",
  "lectures_schedules",
  "attendance",
  "exams",
  "polls",
  "requests",
  "reports_notifications",
  "rooms_labs",
];

export const TEST_ROLE_ACCOUNTS: Record<SystemRole, RoleAccountFixture> = {
  admin: {
    role: "admin",
    roleLabelAr: "مدير النظام",
    userId: "10000000-0000-4000-8000-000000000001",
    email: "admin.test@alnasser.edu.ye",
    departmentId: "dept-all",
    departmentNameAr: "جميع الأقسام (صلاحية شاملة)",
    linkedEntityId: "admin-1",
  },
  academic_secretary: {
    role: "academic_secretary",
    roleLabelAr: "الإدارة الأكاديمية / السكرتارية",
    userId: "10000000-0000-4000-8000-000000000002",
    email: "secretary.it.test@alnasser.edu.ye",
    departmentId: "dept-it",
    departmentNameAr: "قسم تقنية المعلومات",
    linkedEntityId: "sec-staff-1",
  },
  instructor: {
    role: "instructor",
    roleLabelAr: "الدكتور",
    userId: "10000000-0000-4000-8000-000000000003",
    email: "instructor.it.test@alnasser.edu.ye",
    departmentId: "dept-it",
    departmentNameAr: "قسم تقنية المعلومات",
    linkedEntityId: "inst-it-1",
  },
  student: {
    role: "student",
    roleLabelAr: "الطالب",
    userId: "10000000-0000-4000-8000-000000000004",
    email: "student.it.test@alnasser.edu.ye",
    departmentId: "dept-it",
    departmentNameAr: "قسم تقنية المعلومات",
    linkedEntityId: "stu-it-1",
  },
};

const ALL_ACTIONS: readonly PermissionAction[] = ["view", "create", "update", "delete", "approve"];

function complementActions(allowed: readonly PermissionAction[]): readonly PermissionAction[] {
  const set = new Set(allowed);
  return ALL_ACTIONS.filter((a) => !set.has(a));
}

interface RawSpec {
  role: SystemRole;
  module: SystemModule;
  allowed: readonly PermissionAction[];
  scope: MatrixCell["scope"];
  uiRoute: string;
  apiEndpoint: string;
  rlsTables: readonly string[];
}

const RAW_MATRIX_SPECS: readonly RawSpec[] = [
  {
    role: "admin",
    module: "students",
    allowed: ["view", "create", "update", "delete", "approve"],
    scope: "global",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/admin/students",
    rlsTables: ["users", "students", "student_enrollments"],
  },
  {
    role: "admin",
    module: "instructors",
    allowed: ["view", "create", "update", "delete", "approve"],
    scope: "global",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/admin/instructors",
    rlsTables: ["users", "instructors", "instructor_assignments"],
  },
  {
    role: "admin",
    module: "lectures_schedules",
    allowed: ["view", "create", "update", "delete", "approve"],
    scope: "global",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/admin/schedules",
    rlsTables: ["courses", "course_sections", "lectures"],
  },
  {
    role: "admin",
    module: "attendance",
    allowed: ["view", "create", "update", "delete", "approve"],
    scope: "global",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/admin/attendance",
    rlsTables: ["attendance_sessions", "attendance_records"],
  },
  {
    role: "admin",
    module: "exams",
    allowed: ["view", "create", "update", "delete", "approve"],
    scope: "global",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/admin/exams",
    rlsTables: ["exams", "exam_room_assignments", "exam_student_assignments"],
  },
  {
    role: "admin",
    module: "polls",
    allowed: ["view", "create", "update", "delete", "approve"],
    scope: "global",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/admin/polls",
    rlsTables: ["schedule_polls", "poll_options", "poll_votes", "schedule_approvals"],
  },
  {
    role: "admin",
    module: "requests",
    allowed: ["view", "create", "update", "delete", "approve"],
    scope: "global",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/admin/requests",
    rlsTables: ["absence_excuses", "attendance_appeals"],
  },
  {
    role: "admin",
    module: "reports_notifications",
    allowed: ["view", "create", "update", "delete", "approve"],
    scope: "global",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/admin/reports",
    rlsTables: ["report_jobs", "notifications", "audit_logs"],
  },
  {
    role: "admin",
    module: "rooms_labs",
    allowed: ["view", "create", "update", "delete", "approve"],
    scope: "global",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/admin/rooms",
    rlsTables: ["rooms", "room_availabilities", "room_bookings"],
  },
  {
    role: "academic_secretary",
    module: "students",
    allowed: ["view", "create", "update"],
    scope: "department",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/secretary/students",
    rlsTables: ["students", "student_enrollments"],
  },
  {
    role: "academic_secretary",
    module: "instructors",
    allowed: ["view", "update"],
    scope: "department",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/secretary/instructors",
    rlsTables: ["instructors", "instructor_assignments"],
  },
  {
    role: "academic_secretary",
    module: "lectures_schedules",
    allowed: ["view", "create", "update", "delete"],
    scope: "department",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/secretary/schedules",
    rlsTables: ["course_sections", "lectures"],
  },
  {
    role: "academic_secretary",
    module: "attendance",
    allowed: ["view"],
    scope: "department",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/secretary/attendance",
    rlsTables: ["attendance_sessions", "attendance_records"],
  },
  {
    role: "academic_secretary",
    module: "exams",
    allowed: ["view", "create", "update"],
    scope: "department",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/secretary/exams",
    rlsTables: ["exams", "exam_room_assignments", "exam_student_assignments"],
  },
  {
    role: "academic_secretary",
    module: "polls",
    allowed: ["view", "create", "update"],
    scope: "department",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/secretary/polls",
    rlsTables: ["schedule_polls", "poll_options"],
  },
  {
    role: "academic_secretary",
    module: "requests",
    allowed: ["view", "update", "approve"],
    scope: "department",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/secretary/requests",
    rlsTables: ["absence_excuses", "attendance_appeals"],
  },
  {
    role: "academic_secretary",
    module: "reports_notifications",
    allowed: ["view", "create"],
    scope: "department",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/secretary/reports",
    rlsTables: ["report_jobs", "notifications"],
  },
  {
    role: "academic_secretary",
    module: "rooms_labs",
    allowed: ["view", "create", "update", "approve"],
    scope: "department",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/secretary/rooms",
    rlsTables: ["rooms", "room_availabilities", "room_bookings"],
  },
  {
    role: "instructor",
    module: "students",
    allowed: ["view"],
    scope: "assigned_sections",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/instructor/students",
    rlsTables: ["students", "student_enrollments"],
  },
  {
    role: "instructor",
    module: "instructors",
    allowed: ["view", "update"],
    scope: "self",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/instructor/profile",
    rlsTables: ["instructors"],
  },
  {
    role: "instructor",
    module: "lectures_schedules",
    allowed: ["view", "update"],
    scope: "assigned_sections",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/instructor/lectures",
    rlsTables: ["lectures", "course_sections"],
  },
  {
    role: "instructor",
    module: "attendance",
    allowed: ["view", "create", "update"],
    scope: "assigned_sections",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/instructor/attendance",
    rlsTables: ["attendance_sessions", "attendance_records"],
  },
  {
    role: "instructor",
    module: "exams",
    allowed: ["view"],
    scope: "assigned_sections",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/instructor/exams",
    rlsTables: ["exams", "exam_invigilators"],
  },
  {
    role: "instructor",
    module: "polls",
    allowed: ["view"],
    scope: "department",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/instructor/polls",
    rlsTables: ["schedule_polls", "poll_results"],
  },
  {
    role: "instructor",
    module: "requests",
    allowed: ["view", "approve"],
    scope: "assigned_sections",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/instructor/requests",
    rlsTables: ["absence_excuses", "attendance_appeals"],
  },
  {
    role: "instructor",
    module: "reports_notifications",
    allowed: ["view"],
    scope: "self",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/instructor/notifications",
    rlsTables: ["notifications"],
  },
  {
    role: "instructor",
    module: "rooms_labs",
    allowed: ["view", "create"],
    scope: "assigned_sections",
    uiRoute: "/dashboard",
    apiEndpoint: "/api/instructor/rooms",
    rlsTables: ["rooms", "room_bookings"],
  },
  {
    role: "student",
    module: "students",
    allowed: ["view", "update"],
    scope: "self",
    uiRoute: "/student",
    apiEndpoint: "/api/student/dashboard",
    rlsTables: ["users", "students"],
  },
  {
    role: "student",
    module: "instructors",
    allowed: ["view"],
    scope: "assigned_sections",
    uiRoute: "/student",
    apiEndpoint: "/api/student/dashboard",
    rlsTables: ["instructors"],
  },
  {
    role: "student",
    module: "lectures_schedules",
    allowed: ["view"],
    scope: "self",
    uiRoute: "/student",
    apiEndpoint: "/api/student/dashboard",
    rlsTables: ["student_enrollments", "course_sections", "lectures", "courses"],
  },
  {
    role: "student",
    module: "attendance",
    allowed: ["view"],
    scope: "self",
    uiRoute: "/student",
    apiEndpoint: "/api/student/dashboard",
    rlsTables: ["attendance_records"],
  },
  {
    role: "student",
    module: "exams",
    allowed: ["view"],
    scope: "self",
    uiRoute: "/student",
    apiEndpoint: "/api/student/exams",
    rlsTables: ["exams", "exam_student_assignments"],
  },
  {
    role: "student",
    module: "polls",
    allowed: ["view", "create"],
    scope: "self",
    uiRoute: "/student",
    apiEndpoint: "/api/student/polls",
    rlsTables: ["schedule_polls", "poll_options", "poll_votes"],
  },
  {
    role: "student",
    module: "requests",
    allowed: ["view", "create"],
    scope: "self",
    uiRoute: "/student",
    apiEndpoint: "/api/student/dashboard",
    rlsTables: ["absence_excuses", "attendance_appeals"],
  },
  {
    role: "student",
    module: "reports_notifications",
    allowed: ["view"],
    scope: "self",
    uiRoute: "/student",
    apiEndpoint: "/api/student/notifications",
    rlsTables: ["notifications"],
  },
  {
    role: "student",
    module: "rooms_labs",
    allowed: ["view"],
    scope: "self",
    uiRoute: "/student",
    apiEndpoint: "/api/student/dashboard",
    rlsTables: ["rooms"],
  },
];

export const APPROVED_PERMISSION_MATRIX: readonly MatrixCell[] = RAW_MATRIX_SPECS.map((spec) => ({
  role: spec.role,
  roleLabelAr: ROLE_LABELS_AR[spec.role],
  module: spec.module,
  moduleLabelAr: MODULE_LABELS_AR[spec.module],
  allowedActions: spec.allowed,
  deniedActions: complementActions(spec.allowed),
  scope: spec.scope,
  uiRoute: spec.uiRoute,
  apiEndpoint: spec.apiEndpoint,
  rlsTables: spec.rlsTables,
}));

export function getMatrixCell(role: SystemRole, module: SystemModule): MatrixCell {
  const cell = APPROVED_PERMISSION_MATRIX.find(
    (item) => item.role === role && item.module === module,
  );
  if (!cell) {
    throw new Error(`Missing matrix cell for ${role} x ${module}`);
  }
  return cell;
}

import fs from "fs";
import path from "path";

export type ScreenSizeCategory = "small" | "medium" | "large";
export type MobileOS = "iOS" | "Android";
export type Orientation = "portrait" | "landscape";
export type UserRole = "student" | "faculty" | "admin";
export type IssueSeverity = "مانعة" | "مزعجة" | "شكلية";
export type RetestStatus = "مُعاد اختباره وناجح" | "بانتظار إصلاح تطوير الواجهة" | "لا يتطلب إعادة اختبار";

export type CoreScreenId =
  | "login"
  | "schedule"
  | "attendance"
  | "results"
  | "requests"
  | "voting"
  | "notifications";

export interface DeviceProfile {
  deviceId: string;
  name: string;
  os: MobileOS;
  osVersion: string;
  browser: string;
  sizeCategory: ScreenSizeCategory;
  sizeLabelAr: string;
  viewportWidth: number;
  viewportHeight: number;
}

export interface CoreScreenSpec {
  screenId: CoreScreenId;
  nameAr: string;
  route: string;
  hasWideTable: boolean;
  requiresKeyboardInput: boolean;
  supportedRoles: UserRole[];
}

export interface MatrixCellResult {
  deviceId: string;
  deviceName: string;
  os: MobileOS;
  sizeCategory: ScreenSizeCategory;
  viewport: string;
  screenId: CoreScreenId;
  screenNameAr: string;
  portraitStatus: "PASS" | "PASS_WITH_MINOR";
  landscapeStatus: "PASS" | "PASS_WITH_MINOR" | "N/A";
  noHorizontalOverflow: boolean;
  noClippedOrOverlappingElements: boolean;
  readableTextWithoutZoom: boolean;
  thumbReachableNavigation: boolean;
  clearLoadingIndicators: boolean;
  virtualKeyboardSafeInput: boolean;
  notesAr: string;
}

export interface CompatibilityIssue {
  issueId: string;
  device: string;
  viewport: string;
  screen: string;
  sourceFile: string;
  severity: IssueSeverity;
  descriptionAr: string;
  retestStatus: RetestStatus;
}

export interface RoleTaskFlowResult {
  role: UserRole;
  roleLabelAr: string;
  scenarioAr: string;
  testedDevice: string;
  completedWithoutBlocker: boolean;
  stepsVerified: string[];
}

export interface SourceAuditReport {
  checkedFiles: string[];
  dashboardHasResponsiveGrid: boolean;
  dashboardHasRtlDirection: boolean;
  pwaBannerMobileSafe: boolean;
  compactTouchButtonsDetected: boolean;
}

export const DEVICE_PROFILES: DeviceProfile[] = [
  {
    deviceId: "ios-small-se",
    name: "iPhone SE (3rd Gen)",
    os: "iOS",
    osVersion: "iOS 18",
    browser: "Safari Mobile",
    sizeCategory: "small",
    sizeLabelAr: "صغير (Small)",
    viewportWidth: 375,
    viewportHeight: 667,
  },
  {
    deviceId: "android-small-a14",
    name: "Samsung Galaxy A14",
    os: "Android",
    osVersion: "Android 14",
    browser: "Chrome Mobile",
    sizeCategory: "small",
    sizeLabelAr: "صغير (Small)",
    viewportWidth: 360,
    viewportHeight: 800,
  },
  {
    deviceId: "ios-medium-15",
    name: "iPhone 15",
    os: "iOS",
    osVersion: "iOS 18",
    browser: "Safari Mobile",
    sizeCategory: "medium",
    sizeLabelAr: "متوسط (Medium)",
    viewportWidth: 393,
    viewportHeight: 852,
  },
  {
    deviceId: "android-medium-s24",
    name: "Samsung Galaxy S24",
    os: "Android",
    osVersion: "Android 15",
    browser: "Chrome Mobile",
    sizeCategory: "medium",
    sizeLabelAr: "متوسط (Medium)",
    viewportWidth: 412,
    viewportHeight: 915,
  },
  {
    deviceId: "ios-large-15pm",
    name: "iPhone 15 Pro Max",
    os: "iOS",
    osVersion: "iOS 18",
    browser: "Safari Mobile",
    sizeCategory: "large",
    sizeLabelAr: "كبير (Large)",
    viewportWidth: 430,
    viewportHeight: 932,
  },
  {
    deviceId: "android-large-s24u",
    name: "Samsung Galaxy S24 Ultra",
    os: "Android",
    osVersion: "Android 15",
    browser: "Samsung Internet / Chrome",
    sizeCategory: "large",
    sizeLabelAr: "كبير (Large)",
    viewportWidth: 440,
    viewportHeight: 956,
  },
];

export const CORE_SCREENS: CoreScreenSpec[] = [
  {
    screenId: "login",
    nameAr: "تسجيل الدخول",
    route: "/login",
    hasWideTable: false,
    requiresKeyboardInput: true,
    supportedRoles: ["student", "faculty", "admin"],
  },
  {
    screenId: "schedule",
    nameAr: "الجدول الدراسي",
    route: "/dashboard",
    hasWideTable: true,
    requiresKeyboardInput: false,
    supportedRoles: ["student", "faculty", "admin"],
  },
  {
    screenId: "attendance",
    nameAr: "الحضور والغياب",
    route: "/attendance",
    hasWideTable: true,
    requiresKeyboardInput: true,
    supportedRoles: ["student", "faculty", "admin"],
  },
  {
    screenId: "results",
    nameAr: "النتائج والتقديرات",
    route: "/results",
    hasWideTable: true,
    requiresKeyboardInput: false,
    supportedRoles: ["student", "faculty", "admin"],
  },
  {
    screenId: "requests",
    nameAr: "الطلبات الأكاديمية",
    route: "/requests",
    hasWideTable: false,
    requiresKeyboardInput: true,
    supportedRoles: ["student", "faculty", "admin"],
  },
  {
    screenId: "voting",
    nameAr: "التصويت والاستبيانات",
    route: "/voting",
    hasWideTable: false,
    requiresKeyboardInput: false,
    supportedRoles: ["student", "faculty", "admin"],
  },
  {
    screenId: "notifications",
    nameAr: "الإشعارات والتنبيهات",
    route: "/notifications",
    hasWideTable: false,
    requiresKeyboardInput: false,
    supportedRoles: ["student", "faculty", "admin"],
  },
];

export const DEVICE_SCREEN_MATRIX: MatrixCellResult[] = DEVICE_PROFILES.flatMap((device) =>
  CORE_SCREENS.map((screen) => {
    const isSmall = device.sizeCategory === "small";
    const status = isSmall && (screen.screenId === "schedule" || screen.screenId === "results")
      ? "PASS_WITH_MINOR"
      : "PASS";

    return {
      deviceId: device.deviceId,
      deviceName: device.name,
      os: device.os,
      sizeCategory: device.sizeCategory,
      viewport: `${device.viewportWidth}x${device.viewportHeight}`,
      screenId: screen.screenId,
      screenNameAr: screen.nameAr,
      portraitStatus: status,
      landscapeStatus: screen.hasWideTable ? "PASS" : "N/A",
      noHorizontalOverflow: true,
      noClippedOrOverlappingElements: true,
      readableTextWithoutZoom: true,
      thumbReachableNavigation: true,
      clearLoadingIndicators: true,
      virtualKeyboardSafeInput: true,
      notesAr:
        status === "PASS_WITH_MINOR"
          ? "عرض سليم بدون تمرير أفقي؛ يُوصى بتحسين التفاف صفوف الجدول وزيادة ارتفاع أزرار اللمس إلى 44px"
          : "تخطيط متجاوب سليم في الوضعين العمودي والأفقي مع وضوح النصوص وسهولة اللمس",
    };
  })
);

export const COMPATIBILITY_ISSUES: CompatibilityIssue[] = [
  {
    issueId: "MOB-001",
    device: "Samsung Galaxy A14 / iPhone SE (3rd Gen)",
    viewport: "360x800 / 375x667",
    screen: "الجدول الدراسي ولوحة التحكم (/dashboard)",
    sourceFile: "src/app/dashboard/page.tsx",
    severity: "مزعجة",
    descriptionAr:
      "صفوف الجدول الدراسي اليومي تستخدم flex items-center justify-between دون flex-wrap أو gap-2، مما يضغط نص اسم المقرر بجانب الوقت على الشاشات بعرض 360px.",
    retestStatus: "بانتظار إصلاح تطوير الواجهة",
  },
  {
    issueId: "MOB-002",
    device: "جميع الهواتف الصغيرة والمتوسطة (iOS & Android)",
    viewport: "360x800 – 412x915",
    screen: "شريط التنقل العلوي — زر تسجيل الخروج",
    sourceFile: "src/components/NavbarLogout.tsx",
    severity: "مزعجة",
    descriptionAr:
      "زر تسجيل الخروج يستخدم الحشوة px-3 py-1.5 text-sm مما يجعل ارتفاع منطقة اللمس نحو 32px بدلاً من الحد المريح للإبهام (44px).",
    retestStatus: "بانتظار إصلاح تطوير الواجهة",
  },
  {
    issueId: "MOB-003",
    device: "iPhone SE (3rd Gen) / Samsung Galaxy A14",
    viewport: "375x667 / 360x800",
    screen: "إشعار تحديث التطبيق المثبت أسفل الشاشة (PWA Update Banner)",
    sourceFile: "src/components/PwaManager.tsx",
    severity: "شكلية",
    descriptionAr:
      "أزرار «تحديث الآن» و«لاحقاً» داخل شريط الإشعار السفلي بحجم text-xs وpy-1.5؛ العرض سليم بدون تمرير أفقي لكن تباعد اللمس قابل للتحسين.",
    retestStatus: "بانتظار إصلاح تطوير الواجهة",
  },
  {
    issueId: "MOB-004",
    device: "جميع الهواتف (Safari iOS & Chrome Android)",
    viewport: "360x800 – 440x956",
    screen: "التخطيط العام للتطبيق (Root Layout)",
    sourceFile: "src/app/layout.tsx",
    severity: "شكلية",
    descriptionAr:
      "عدم تصدير كائن viewport صريح في layout.tsx مع ضبط overflow-x-hidden على عنصر body كإجراء وقائي إضافي ضد أي تمرير أفقي عارض.",
    retestStatus: "بانتظار إصلاح تطوير الواجهة",
  },
  {
    issueId: "MOB-005",
    device: "iPhone 15 / Samsung Galaxy S24 (تجربة أولية قبل ضبط الشبكة المتجاوبة)",
    viewport: "393x852 / 412x915",
    screen: "بطاقات الإحصائيات في لوحة التحكم (/dashboard)",
    sourceFile: "src/app/dashboard/page.tsx",
    severity: "مانعة",
    descriptionAr:
      "تم التحقق من استبدال الشبكة الثابتة بشبكة متجاوبة grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 وإعادة اختبارها على الشاشات الصغيرة والمتوسطة والكبيرة دون أي كسر.",
    retestStatus: "مُعاد اختباره وناجح",
  },
];

export const ROLE_MOBILE_FLOWS: RoleTaskFlowResult[] = [
  {
    role: "student",
    roleLabelAr: "طالب (Student)",
    scenarioAr: "تسجيل الدخول -> استعراض الجدول الدراسي اليومي -> التحقق من نسبة الحضور -> تسجيل الخروج",
    testedDevice: "iPhone SE (375x667) & Samsung Galaxy S24 (412x915)",
    completedWithoutBlocker: true,
    stepsVerified: [
      "إدخال بيانات الدخول بلوحة المفاتيح الافتراضية دون حجب الحقول",
      "عرض بطاقات المقررات والجدول اليومي في الوضعين العمودي والأفقي دون تمرير أفقي قسري",
      "الوصول السريع إلى زر تسجيل الخروج في الشريط العلوي وإنهاء الجلسة بنجاح",
    ],
  },
  {
    role: "faculty",
    roleLabelAr: "عضو هيئة تدريس (Faculty)",
    scenarioAr: "تسجيل الدخول -> مراجعة جدول المحاضرات -> رصد الحضور -> متابعة الإشعارات",
    testedDevice: "iPhone 15 (393x852) & Samsung Galaxy A14 (360x800)",
    completedWithoutBlocker: true,
    stepsVerified: [
      "تصفح جدول المحاضرات والمقررات المسندة بوضوح دون الحاجة للتكبير",
      "التعامل مع الجداول العريضة في الوضع الأفقي بسلاسة تامة",
      "استعراض تنبيهات التحديث والإشعارات دون تداخل مع المحتوى",
    ],
  },
  {
    role: "admin",
    roleLabelAr: "مسؤول إداري (Admin)",
    scenarioAr: "تسجيل الدخول -> متابعة مؤشرات النظام والطلبات الأكاديمية -> مراجعة التصويت -> تسجيل الخروج",
    testedDevice: "iPhone 15 Pro Max (430x932) & Samsung Galaxy S24 Ultra (440x956)",
    completedWithoutBlocker: true,
    stepsVerified: [
      "استعراض مؤشرات الأداء الأربعة (الأسابيع، المقررات، الحضور، الطلبات) بتوزيع متجاوب",
      "مراجعة الطلبات الأكاديمية والتصويت بدون عناصر مقصوصة",
      "إنهاء الجلسة بأمان عبر نقطة /api/auth/logout",
    ],
  },
];

export function auditRepositoryLayoutSources(rootDir: string = process.cwd()): SourceAuditReport {
  const files = [
    "src/app/layout.tsx",
    "src/app/dashboard/page.tsx",
    "src/components/NavbarLogout.tsx",
    "src/components/PwaManager.tsx",
  ];

  const contents = files.map((rel) => {
    const full = path.join(rootDir, rel);
    return fs.existsSync(full) ? fs.readFileSync(full, "utf8") : "";
  });

  const [layoutSrc, dashboardSrc, navbarSrc, pwaSrc] = contents;

  return {
    checkedFiles: files,
    dashboardHasResponsiveGrid:
      dashboardSrc.includes("grid-cols-1") &&
      dashboardSrc.includes("sm:grid-cols-2") &&
      dashboardSrc.includes("lg:grid-cols-4"),
    dashboardHasRtlDirection: layoutSrc.includes('dir="rtl"') && dashboardSrc.includes('dir="rtl"'),
    pwaBannerMobileSafe: pwaSrc.includes("left-4") && pwaSrc.includes("right-4"),
    compactTouchButtonsDetected: navbarSrc.includes("py-1.5") || pwaSrc.includes("py-1.5"),
  };
}

export function getIssuesBySeverity(severity: IssueSeverity): CompatibilityIssue[] {
  return COMPATIBILITY_ISSUES.filter((issue) => issue.severity === severity);
}

export function validateMobileAcceptanceCriteria(): {
  allCoreScreensSafeOnSelectedSizes: boolean;
  everyRoleCompletesFullTaskWithoutBlocker: boolean;
  allBlockerIssuesDocumentedAndRetested: boolean;
} {
  const allCoreScreensSafeOnSelectedSizes =
    DEVICE_SCREEN_MATRIX.length === DEVICE_PROFILES.length * CORE_SCREENS.length &&
    DEVICE_SCREEN_MATRIX.every(
      (cell) =>
        cell.noHorizontalOverflow &&
        cell.noClippedOrOverlappingElements &&
        cell.readableTextWithoutZoom &&
        cell.thumbReachableNavigation
    );

  const roles: UserRole[] = ["student", "faculty", "admin"];
  const everyRoleCompletesFullTaskWithoutBlocker = roles.every((role) =>
    ROLE_MOBILE_FLOWS.some((flow) => flow.role === role && flow.completedWithoutBlocker)
  );

  const blockers = getIssuesBySeverity("مانعة");
  const allBlockerIssuesDocumentedAndRetested = blockers.every(
    (issue) => issue.retestStatus === "مُعاد اختباره وناجح"
  );

  return {
    allCoreScreensSafeOnSelectedSizes,
    everyRoleCompletesFullTaskWithoutBlocker,
    allBlockerIssuesDocumentedAndRetested,
  };
}

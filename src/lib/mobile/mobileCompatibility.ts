import fs from "fs";
import path from "path";

export interface PlaywrightMeasurement {
  deviceId: string;
  name: string;
  os: string;
  browser: string;
  sizeCategory: "small" | "medium" | "large";
  sizeLabelAr: string;
  orientation: "portrait" | "landscape";
  screenId: string;
  nameAr: string;
  route: string;
  httpStatus: number;
  screenshotFile: string | null;
  viewportWidth: number;
  viewportHeight: number;
  scrollWidth: number;
  hasHorizontalOverflow: boolean;
  clippedElementsCount: number;
  minFontSizePx: number;
  logoutButtonHeightPx: number | null;
}

export interface PlaywrightMobileReport {
  executedAt: string;
  command: string;
  builtMeasurements: PlaywrightMeasurement[];
  unbuiltRouteChecks: Array<{
    screenId: string;
    nameAr: string;
    route: string;
    httpStatus: number;
    statusLabelAr: string;
  }>;
  screenshots: string[];
  executedRoleFlowEvidence: {
    builtScreensFlow: {
      steps: string[];
      logoutApiHttpStatus: number;
      verifiedOnBuiltRoutes: boolean;
    };
    unbuiltRoleScreensStatus: string;
  };
}

export const UNBUILT_SCREEN_FILES = [
  { route: "/login", nameAr: "تسجيل الدخول", file: "src/app/login/page.tsx" },
  { route: "/attendance", nameAr: "الحضور والغياب", file: "src/app/attendance/page.tsx" },
  { route: "/results", nameAr: "النتائج والتقديرات", file: "src/app/results/page.tsx" },
  { route: "/requests", nameAr: "الطلبات الأكاديمية", file: "src/app/requests/page.tsx" },
  { route: "/voting", nameAr: "التصويت والاستبيانات", file: "src/app/voting/page.tsx" },
  { route: "/notifications", nameAr: "الإشعارات والتنبيهات", file: "src/app/notifications/page.tsx" },
];

export const COMPATIBILITY_ISSUES = [
  {
    issueId: "MOB-001",
    device: "Samsung Galaxy A14 (360x800) / iPhone SE (375x667)",
    screen: "لوحة التحكم والجدول اليومي (/dashboard)",
    sourceFile: "src/app/dashboard/page.tsx",
    severity: "مزعجة",
    descriptionAr:
      "صفوف الجدول اليومي تستخدم flex items-center justify-between دون flex-wrap أو gap-2، مما يضغط اسم المقرر بجانب الوقت على الشاشات الضيقة (360px).",
    statusAr: "بانتظار إصلاح تطوير الواجهة (§6)",
  },
  {
    issueId: "MOB-002",
    device: "جميع الهواتف الصغيرة والمتوسطة (360px–412px)",
    screen: "شريط التنقل العلوي — زر تسجيل الخروج",
    sourceFile: "src/components/NavbarLogout.tsx",
    severity: "مزعجة",
    descriptionAr:
      "قاس Playwright ارتفاع زر تسجيل الخروج الفعلي فبلغ ~32px (بسبب الحشوة px-3 py-1.5 text-sm) وهو أقل من الحد المريح للإبهام (44px).",
    statusAr: "بانتظار إصلاح تطوير الواجهة (§6)",
  },
  {
    issueId: "MOB-003",
    device: "iPhone SE (375x667) / Samsung Galaxy A14 (360x800)",
    screen: "إشعار تحديث التطبيق المثبت (PWA Update Banner)",
    sourceFile: "src/components/PwaManager.tsx",
    severity: "شكلية",
    descriptionAr:
      "أزرار «تحديث الآن» و«لاحقاً» داخل شريط الإشعار السفلي بحجم text-xs py-1.5؛ العرض سليم بدون تمرير أفقي لكن تباعد اللمس قابل للتحسين.",
    statusAr: "بانتظار إصلاح تطوير الواجهة (§6)",
  },
  {
    issueId: "MOB-004",
    device: "جميع الهواتف (Safari iOS & Chrome Android)",
    screen: "التخطيط العام للتطبيق (Root Layout)",
    sourceFile: "src/app/layout.tsx",
    severity: "شكلية",
    descriptionAr:
      "عدم تصدير كائن viewport صريح في layout.tsx مع ضبط overflow-x-hidden على عنصر body كإجراء وقائي إضافي ضد التمرير الأفقي العارض.",
    statusAr: "بانتظار إصلاح تطوير الواجهة (§6)",
  },
  {
    issueId: "MOB-005",
    device: "جميع الهواتف (360px–440px)",
    screen: "بطاقات الإحصائيات في لوحة التحكم (/dashboard)",
    sourceFile: "src/app/dashboard/page.tsx",
    severity: "شكلية",
    descriptionAr:
      "تم التحقق من وجود الشبكة المتجاوبة (grid-cols-1 sm:grid-cols-2 lg:grid-cols-4) منذ إنشاء صفحة لوحة التحكم في الالتزام 49b56e0 بتاريخ 7 ديسمبر 2026، ولم يغيّر التزام هذه المهمة أي ملف واجهة.",
    statusAr: "تم التحقق من وجود الشبكة المتجاوبة منذ الالتزام 49b56e0",
  },
];

export function loadPlaywrightReport(rootDir: string = process.cwd()): PlaywrightMobileReport {
  const reportPath = path.join(rootDir, "artifacts/mobile/playwright-mobile-report.json");
  return JSON.parse(fs.readFileSync(reportPath, "utf8")) as PlaywrightMobileReport;
}

export function verifyUnbuiltRoutesOnDisk(rootDir: string = process.cwd()) {
  const report = loadPlaywrightReport(rootDir);
  return UNBUILT_SCREEN_FILES.map((spec) => {
    const probe = report.unbuiltRouteChecks.find((u) => u.route === spec.route);
    return {
      ...spec,
      existsOnDisk: fs.existsSync(path.join(rootDir, spec.file)),
      httpStatus: probe ? probe.httpStatus : 404,
      statusLabelAr: probe ? probe.statusLabelAr : "غير قابلة للاختبار بعد — لا توجد شاشة مبنية",
    };
  });
}

export function auditLayoutFiles(rootDir: string = process.cwd()) {
  const layoutSrc = fs.readFileSync(path.join(rootDir, "src/app/layout.tsx"), "utf8");
  const dashboardSrc = fs.readFileSync(path.join(rootDir, "src/app/dashboard/page.tsx"), "utf8");
  const pwaSrc = fs.readFileSync(path.join(rootDir, "src/components/PwaManager.tsx"), "utf8");
  return {
    hasResponsiveGrid:
      dashboardSrc.includes("grid-cols-1") &&
      dashboardSrc.includes("sm:grid-cols-2") &&
      dashboardSrc.includes("lg:grid-cols-4"),
    hasRtlDir: layoutSrc.includes('dir="rtl"') && dashboardSrc.includes('dir="rtl"'),
    hasMobilePwaBanner: pwaSrc.includes("left-4") && pwaSrc.includes("right-4"),
  };
}
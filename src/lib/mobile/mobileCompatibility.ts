import fs from "fs";
import path from "path";

export interface BuiltMeasurement {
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

export interface PlaywrightReport {
  executedAt: string;
  command: string;
  builtMeasurements: BuiltMeasurement[];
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

export const COMPATIBILITY_ISSUES = [
  {
    issueId: "MOB-001",
    device: "Samsung Galaxy A14 / iPhone SE",
    viewport: "360x800 / 375x667",
    screen: "لوحة التحكم (/dashboard)",
    sourceFile: "src/app/dashboard/page.tsx",
    severity: "مزعجة",
    descriptionAr:
      "صفوف الجدول اليومي تستخدم flex items-center justify-between دون flex-wrap أو gap-2 مما يضغط النص على عرض 360px.",
    retestStatus: "بانتظار إصلاح تطوير الواجهة (§6)",
  },
  {
    issueId: "MOB-002",
    device: "جميع الهواتف (360px–412px)",
    viewport: "360x800 – 412x915",
    screen: "زر تسجيل الخروج في الشريط العلوي",
    sourceFile: "src/components/NavbarLogout.tsx",
    severity: "مزعجة",
    descriptionAr:
      "قاس Playwright ارتفاع زر تسجيل الخروج فعليًا فبلغ أقل من 44px بسبب الحشوة py-1.5.",
    retestStatus: "بانتظار إصلاح تطوير الواجهة (§6)",
  },
  {
    issueId: "MOB-003",
    device: "iPhone SE / Galaxy A14",
    viewport: "375x667 / 360x800",
    screen: "شريط تحديث PWA السفلي",
    sourceFile: "src/components/PwaManager.tsx",
    severity: "شكلية",
    descriptionAr:
      "أزرار «تحديث الآن» و«لاحقاً» بحجم text-xs py-1.5؛ العرض سليم دون تمرير أفقي لكن تباعد اللمس قابل للتحسين.",
    retestStatus: "بانتظار إصلاح تطوير الواجهة (§6)",
  },
  {
    issueId: "MOB-004",
    device: "جميع الهواتف (iOS & Android)",
    viewport: "360x800 – 440x956",
    screen: "التخطيط العام (layout.tsx)",
    sourceFile: "src/app/layout.tsx",
    severity: "شكلية",
    descriptionAr: "عدم تصدير كائن viewport صريح مع overflow-x-hidden على body كإجراء وقائي إضافي.",
    retestStatus: "بانتظار إصلاح تطوير الواجهة (§6)",
  },
  {
    issueId: "MOB-005",
    device: "جميع الهواتف (360px–440px)",
    viewport: "360x800 – 440x956",
    screen: "بطاقات الإحصائيات (/dashboard)",
    sourceFile: "src/app/dashboard/page.tsx",
    severity: "شكلية",
    descriptionAr:
      "تم التحقق من وجود الشبكة المتجاوبة (grid-cols-1 sm:grid-cols-2 lg:grid-cols-4) منذ إنشاء صفحة لوحة التحكم في الالتزام 49b56e0 بتاريخ 7 ديسمبر 2026، ولم يغيّر التزام هذه المهمة أي ملف واجهة.",
    retestStatus: "تم التحقق من وجود الشبكة المتجاوبة منذ الالتزام 49b56e0",
  },
];

export function loadPlaywrightReport(root = process.cwd()): PlaywrightReport {
  return JSON.parse(
    fs.readFileSync(path.join(root, "artifacts/mobile/playwright-mobile-report.json"), "utf8"),
  );
}

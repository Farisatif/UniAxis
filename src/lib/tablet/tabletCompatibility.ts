import fs from "fs";
import path from "path";

export type TabletSize = "8 بوصة" | "10 بوصة" | "11 بوصة";
export type Orientation = "portrait" | "landscape";
export type ImpactSeverity = "مانعة" | "مزعجة" | "شكلية";

export interface TabletMeasurement {
  tabletId: string;
  tabletName: string;
  sizeLabel: TabletSize;
  orientation: Orientation;
  screenId: string;
  screenName: string;
  route: string;
  httpStatus: number;
  screenshotFile: string | null;
  viewportWidth: number;
  viewportHeight: number;
  scrollWidth: number;
  hasHorizontalOverflow: boolean;
  clippedElementsCount: number;
  gridColumnsCount: number;
  contentFillPercent: number;
  minFontSizePx: number;
}

export interface TabletPlaywrightReport {
  executedAt: string;
  command: string;
  measurements: TabletMeasurement[];
  unbuiltChecks: Array<{
    id: string;
    name: string;
    route: string;
    httpStatus: number;
    statusLabelAr: string;
  }>;
  screenshots: string[];
  rotationCheck: {
    beforeRotate: string;
    afterRotate: string;
    preservedState: boolean;
  };
}

export interface TabletCompatibilityIssue {
  issueId: string;
  tablet: string;
  orientation: string;
  screen: string;
  sourceFile: string;
  severity: ImpactSeverity;
  descriptionAr: string;
  status: string;
}

export const TABLET_ISSUES: TabletCompatibilityIssue[] = [
  {
    issueId: "TAB-001",
    tablet: "جميع الأجهزة اللوحية (8 و10 و11 بوصة)",
    orientation: "أفقي (Landscape — 1133px إلى 1194px)",
    screen: "لوحة التحكم والجدول اليومي (/dashboard)",
    sourceFile: "src/app/dashboard/page.tsx",
    severity: "مزعجة",
    descriptionAr:
      "بطاقات الإحصائيات تتوزع على 4 أعمدة في الوضع الأفقي (lg:grid-cols-4)، بينما قائمة الجدول الدراسي اليومي أسفلها تبقى في عمود واحد طويل (space-y-2) دون استغلال العرض الأوسع للتابلت في الاتجاه الأفقي.",
    status: "مفتوحة — ضمن نطاق تطوير الواجهة (§6)",
  },
  {
    issueId: "TAB-002",
    tablet: "iPad mini 8.3 بوصة (744×1133) و iPad 10 بوصة (820×1180)",
    orientation: "عمودي (Portrait)",
    screen: "بطاقات الإحصائيات في لوحة التحكم (/dashboard)",
    sourceFile: "src/app/dashboard/page.tsx",
    severity: "شكلية",
    descriptionAr:
      "في الوضع العمودي للتابلت (744px–834px) تظهر بطاقات الإحصائيات بعمودين (sm:grid-cols-2) بنسبة امتلاء 98% دون تمرير أفقي أو قصّ، مع إمكانية تحسين عرضها إلى 3 أعمدة عند نقطة التحول md (768px).",
    status: "مفتوحة — ضمن نطاق تطوير الواجهة (§6)",
  },
  {
    issueId: "TAB-003",
    tablet: "جميع الأجهزة اللوحية (8 و10 و11 بوصة)",
    orientation: "العمودي والأفقي",
    screen: "الشريط العلوي والتنقل السريع (src/components/NavbarLogout.tsx)",
    sourceFile: "src/components/NavbarLogout.tsx",
    severity: "شكلية",
    descriptionAr:
      "عدم وجود شريط تنقل جانبي أو علوي مخصص للأجهزة اللوحية للانتقال السريع بين وحدات النظام على الشاشات المتوسطة والعريضة.",
    status: "مفتوحة — ضمن نطاق تطوير الواجهة (§6)",
  },
];

export function loadTabletReport(rootDir = process.cwd()): TabletPlaywrightReport {
  const filePath = path.join(rootDir, "artifacts/tablet/playwright-tablet-report.json");
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as TabletPlaywrightReport;
}

export function inspectTabletLayoutSource(rootDir = process.cwd()) {
  const dashboardSrc = fs.readFileSync(path.join(rootDir, "src/app/dashboard/page.tsx"), "utf8");
  const layoutSrc = fs.readFileSync(path.join(rootDir, "src/app/layout.tsx"), "utf8");
  return {
    hasIntermediateBreakpointGrid:
      dashboardSrc.includes("sm:grid-cols-2") && dashboardSrc.includes("lg:grid-cols-4"),
    hasCenteredContainerMaxWidth:
      dashboardSrc.includes("mx-auto") ||
      dashboardSrc.includes("max-w-") ||
      dashboardSrc.includes("p-6"),
    hasRtlSupport: layoutSrc.includes('dir="rtl"') && dashboardSrc.includes('dir="rtl"'),
  };
}

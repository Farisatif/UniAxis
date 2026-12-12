import fs from "fs";
import path from "path";

export type DiffSeverity = "مانعة" | "مؤثرة" | "طفيفة";

export interface DesktopMeasurement {
  browserId: string;
  browserName: string;
  browserVersion: string;
  resolutionId: string;
  resolutionLabel: string;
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
  minFontSizePx: number;
}

export interface DesktopPlaywrightReport {
  executedAt: string;
  command: string;
  browsersTested: Array<{
    id: string;
    name: string;
    version?: string;
    executablePath?: string;
    status: string;
  }>;
  measurements: DesktopMeasurement[];
  screenshots: string[];
  elementsAudit: Array<{
    screenId: string;
    screenName: string;
    route: string;
    modalsCount: number;
    tablesCount: number;
    wideScrollContainersCount: number;
    stickyElementsCount: number;
    conclusionAr: string;
  }>;
  zoomChecks: Array<{
    browser: string;
    zoomPercent: string;
    scrollWidth: number;
    viewportWidth: number;
    ok: boolean;
  }>;
  keyboardChecks: Array<{
    browser: string;
    focusedTags: string[];
    passed: boolean;
  }>;
  printChecks: Array<{
    browser: string;
    scrollWidth: number;
    viewportWidth: number;
    ok: boolean;
  }>;
  unbuiltChecks: Array<{
    id: string;
    name: string;
    route: string;
    httpStatus: number;
    statusLabelAr: string;
  }>;
  screenshotComparison?: {
    chromeBytes: number;
    edgeBytes: number;
    byteIdentical: boolean;
    verdictAr: string;
  };
}

export interface BrowserDifferenceRecord {
  diffId: string;
  browsers: string;
  resolution: string;
  screen: string;
  severity: DiffSeverity;
  descriptionAr: string;
  retestStatus: string;
}

export const DESKTOP_BROWSER_DIFFS: BrowserDifferenceRecord[] = [
  {
    diffId: "DSK-001",
    browsers: "Google Chrome vs Microsoft Edge vs Mozilla Firefox",
    resolution: "1366x768 و 1920x1080 و 2560x1440",
    screen: "الصفحة الرئيسة (/) ولوحة التحكم (/dashboard)",
    severity: "طفيفة",
    descriptionAr:
      "لا فرق مرصود — تطابق تام في البنية والأبعاد والعرض بين المتصفحات الثلاثة (0 عناصر مقصوصة وبدون تمرير أفقي، وتطابق بايتي بين لقطتي Chrome و Edge).",
    retestStatus: "مغلقة — لا فرق مرصود",
  },
  {
    diffId: "DSK-002",
    browsers: "Apple Safari (macOS)",
    resolution: "شاشات سطح المكتب",
    screen: "جميع الشاشات",
    severity: "طفيفة",
    descriptionAr:
      "بيئة التنفيذ الحالية تعمل على نظام Windows 11 حيث لا يتوفر Safari رسمياً، وموثّق حسب نطاق المهمة (§3.1 «حيث يتاح»).",
    retestStatus: "خارج بيئة نظام التشغيل — موثّق",
  },
];

export function loadDesktopReport(rootDir = process.cwd()): DesktopPlaywrightReport {
  const filePath = path.join(rootDir, "artifacts/desktop/playwright-desktop-report.json");
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as DesktopPlaywrightReport;
}

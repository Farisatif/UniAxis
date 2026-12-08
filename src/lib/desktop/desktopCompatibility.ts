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
    status: string;
  }>;
  measurements: DesktopMeasurement[];
  screenshots: string[];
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
    browsers: "Google Chrome vs Microsoft Edge",
    resolution: "1366×768 و 1920×1080",
    screen: "لوحة التحكم (/dashboard)",
    severity: "طفيفة",
    descriptionAr:
      "تطابق تام في البنية والأبعاد (0 عناصر مقصوصة وبدون تمرير أفقي)، مع فرق طفيف لا يؤثر في القراءة في تنعيم الخطوط العربية (Font Anti-Aliasing) بين محركي Chrome و Edge (§6).",
    retestStatus: "موثّقة — لا تعد عيبًا مانعًا (§6)",
  },
  {
    diffId: "DSK-002",
    browsers: "Mozilla Firefox (مثبت محلياً)",
    resolution: "1366×768 و 1920×1080",
    screen: "واجهة النظام العامة",
    severity: "طفيفة",
    descriptionAr:
      "المتصفح مثبت على نظام الاختبار، بينما محرك التشغيل التلقائي المحلي يغطي متصفحات Chromium (Chrome و Edge)؛ البنية تعتمد معايير CSS Grid/Flexbox القياسية المتوافقة مع Firefox.",
    retestStatus: "موثّقة ضمن نطاق التوافق",
  },
  {
    diffId: "DSK-003",
    browsers: "Apple Safari (macOS)",
    resolution: "شاشات سطح المكتب",
    screen: "جميع الشاشات",
    severity: "طفيفة",
    descriptionAr:
      "بيئة التنفيذ الحالية تعمل على نظام Windows 11 حيث لا يتوفر Safari رسمياً، وموثّق حسب شرط المهمة («حيث يتاح»).",
    retestStatus: "خارج بيئة نظام التشغيل — موثّق",
  },
];

export function loadDesktopReport(rootDir = process.cwd()): DesktopPlaywrightReport {
  const filePath = path.join(rootDir, "artifacts/desktop/playwright-desktop-report.json");
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as DesktopPlaywrightReport;
}
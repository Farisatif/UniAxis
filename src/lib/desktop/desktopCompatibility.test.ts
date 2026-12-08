import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { DESKTOP_BROWSER_DIFFS, loadDesktopReport } from "./desktopCompatibility";

describe("فحص توافق متصفحات الكمبيوتر (1366×768، 1920×1080، 2560×1440) عبر Playwright", () => {
  it("1. يتحقق من فحص المتصفحات الرئيسة (Chrome و Edge) ووجود اللقطات الفعلية الأربع", () => {
    const report = loadDesktopReport();
    expect(report.measurements).toHaveLength(12);
    expect(report.screenshots).toHaveLength(4);

    for (const tag of ["chrome-1366x768", "chrome-1920x1080", "edge-1366x768", "edge-1920x1080"]) {
      expect(report.screenshots.some((s) => s.includes(tag))).toBe(true);
    }

    for (const shot of report.screenshots) {
      expect(fs.existsSync(path.join(process.cwd(), shot))).toBe(true);
    }
  });

  it("2. يثبت سلامة العرض على دقات 1366×768 و 1920×1080 و 2560×1440 دون تمرير أفقي أو قصّ", () => {
    const report = loadDesktopReport();
    for (const m of report.measurements) {
      expect(m.httpStatus).toBe(200);
      expect(m.scrollWidth).toBeLessThanOrEqual(m.viewportWidth);
      expect(m.hasHorizontalOverflow).toBe(false);
      expect(m.clippedElementsCount).toBe(0);
      expect(m.minFontSizePx).toBeGreaterThanOrEqual(12);
    }
  });

  it("3. يثبت سلامة التخطيط عند التكبير (125% و 150%) والطباعة والتنقل بلوحة المفاتيح", () => {
    const report = loadDesktopReport();
    expect(report.zoomChecks).toHaveLength(4);
    for (const z of report.zoomChecks) {
      expect(z.ok).toBe(true);
    }

    expect(report.printChecks).toHaveLength(2);
    for (const p of report.printChecks) {
      expect(p.ok).toBe(true);
    }

    expect(report.keyboardChecks).toHaveLength(2);
    for (const k of report.keyboardChecks) {
      expect(k.passed).toBe(true);
    }
  });

  it("4. يثبت أن الشاشات غير المبنية (/login, /attendance, /results, /requests, /reports) غير موجودة وترجع 404", () => {
    const report = loadDesktopReport();
    expect(report.unbuiltChecks).toHaveLength(5);
    for (const u of report.unbuiltChecks) {
      expect(fs.existsSync(path.join(process.cwd(), `src/app${u.route}/page.tsx`))).toBe(false);
      expect(u.httpStatus).toBe(404);
      expect(u.statusLabelAr).toBe("غير قابلة للاختبار بعد — لا توجد شاشة مبنية");
    }
  });

  it("5. يتحقق من سجل فروقات المتصفحات المصنّف بالأثر وعدم وجود أي فرق مانع", () => {
    expect(DESKTOP_BROWSER_DIFFS.length).toBeGreaterThanOrEqual(3);
    for (const d of DESKTOP_BROWSER_DIFFS) {
      expect(["مانعة", "مؤثرة", "طفيفة"]).toContain(d.severity);
      expect(d.severity).not.toBe("مانعة");
    }
  });
});
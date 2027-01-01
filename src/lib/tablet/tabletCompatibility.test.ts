import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { TABLET_ISSUES, inspectTabletLayoutSource, loadTabletReport } from "./tabletCompatibility";

describe("فحص توافق الأجهزة اللوحية (8 و10 و11 بوصة) في الاتجاهين عبر Playwright", () => {
  it("1. يتحقق من قياس الأحجام اللوحية الثلاثة (8 و10 و11 بوصة) في الوضعين العمودي والأفقي ووجود اللقطات الست", () => {
    const report = loadTabletReport();
    expect(report.measurements).toHaveLength(12);
    expect(report.screenshots).toHaveLength(6);

    for (const sizeTag of ["8in", "10in", "11in"]) {
      expect(report.screenshots.some((s) => s.includes(`${sizeTag}-portrait`))).toBe(true);
      expect(report.screenshots.some((s) => s.includes(`${sizeTag}-landscape`))).toBe(true);
    }

    for (const shot of report.screenshots) {
      expect(fs.existsSync(path.join(process.cwd(), shot))).toBe(true);
    }
  });

  it("2. يثبت بالقياس الفعلي عدم وجود تمرير أفقي أو عناصر مقصوصة وأن المحتوى يملأ الشاشة اللوحية دون تشويه", () => {
    const report = loadTabletReport();
    for (const m of report.measurements) {
      expect(m.httpStatus).toBe(200);
      expect(m.scrollWidth).toBeLessThanOrEqual(m.viewportWidth);
      expect(m.hasHorizontalOverflow).toBe(false);
      expect(m.clippedElementsCount).toBe(0);
      expect(m.contentFillPercent).toBeGreaterThanOrEqual(90);
      expect(m.minFontSizePx).toBeGreaterThanOrEqual(12);
    }
  });

  it("3. يثبت ثبات البيانات والموضع عند تدوير الشاشة اللوحية بين العمودي والأفقي", () => {
    const report = loadTabletReport();
    expect(report.rotationCheck.preservedState).toBe(true);
    expect(report.rotationCheck.beforeRotate).toBe(report.rotationCheck.afterRotate);
  });

  it("4. يثبت أن الشاشات الجدولية غير المبنية (/schedule, /attendance, /results, /admin) غير موجودة وترجع 404 — و/reports مبنية الآن", () => {
    const report = loadTabletReport();
    // شاشة /reports بُنيت (مهمة «التقارير»، 1 يناير 2027) بعد لقطة JSON
    // المولّدة ولا يُعدَّل الملف يدويًا؛ نستثنيها ونثبت أنها مبنية الآن.
    expect(fs.existsSync(path.join(process.cwd(), "src/app/reports/page.tsx"))).toBe(true);
    const stillUnbuilt = report.unbuiltChecks.filter((u) => u.route !== "/reports");
    expect(stillUnbuilt).toHaveLength(4);
    for (const u of stillUnbuilt) {
      expect(fs.existsSync(path.join(process.cwd(), `src/app${u.route}/page.tsx`))).toBe(false);
      expect(u.httpStatus).toBe(404);
      expect(u.statusLabelAr).toBe("غير قابلة للاختبار بعد — لا توجد شاشة مبنية");
    }
  });

  it("5. يتحقق من التخطيط الوسيط في الكود وتصنيف المشكلات المسجلة بالأثر", () => {
    const layout = inspectTabletLayoutSource();
    expect(layout.hasIntermediateBreakpointGrid).toBe(true);
    expect(layout.hasCenteredContainerMaxWidth).toBe(true);
    expect(layout.hasRtlSupport).toBe(true);

    expect(TABLET_ISSUES.length).toBeGreaterThanOrEqual(3);
    for (const issue of TABLET_ISSUES) {
      expect(["مانعة", "مزعجة", "شكلية"]).toContain(issue.severity);
    }
  });
});

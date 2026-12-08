import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  COMPATIBILITY_ISSUES,
  auditLayoutFiles,
  loadPlaywrightReport,
  verifyUnbuiltRoutesOnDisk,
} from "./mobileCompatibility";

describe("قياسات التوافق الفعلية مع الهواتف (Playwright + فحص المستودع)", () => {
  it("1. يتحقق من وجود لقطات شاشة Playwright الفعلية للحجم الصغير والمتوسط والكبير", () => {
    const report = loadPlaywrightReport();
    expect(report.builtMeasurements).toHaveLength(24);
    expect(report.screenshots.length).toBeGreaterThanOrEqual(4);
    expect(report.screenshots.some((s) => s.includes("small-"))).toBe(true);
    expect(report.screenshots.some((s) => s.includes("medium-"))).toBe(true);
    for (const rel of report.screenshots) {
      expect(fs.existsSync(path.join(process.cwd(), rel))).toBe(true);
    }
  });

  it("2. يثبت بالقياس الفعلي عدم وجود تمرير أفقي (scrollWidth <= viewportWidth) أو عناصر مقصوصة", () => {
    const report = loadPlaywrightReport();
    for (const m of report.builtMeasurements) {
      expect(m.httpStatus).toBe(200);
      expect(m.scrollWidth).toBeLessThanOrEqual(m.viewportWidth);
      expect(m.hasHorizontalOverflow).toBe(false);
      expect(m.clippedElementsCount).toBe(0);
    }
  });

  it("3. يثبت أن المسارات الستة غير المبنية غير موجودة على القرص وترجع 404 وتُسجَّل «غير قابلة للاختبار بعد — لا توجد شاشة مبنية»", () => {
    const unbuilt = verifyUnbuiltRoutesOnDisk();
    expect(unbuilt).toHaveLength(6);
    for (const item of unbuilt) {
      expect(item.existsOnDisk).toBe(false);
      expect(item.httpStatus).toBe(404);
      expect(item.statusLabelAr).toBe("غير قابلة للاختبار بعد — لا توجد شاشة مبنية");
    }
  });

  it("4. يثبت قياس زر تسجيل الخروج (< 44px في MOB-002) وصياغة MOB-005 بالرجوع إلى الالتزام 49b56e0", () => {
    const report = loadPlaywrightReport();
    const audit = auditLayoutFiles();
    expect(audit.hasResponsiveGrid).toBe(true);
    expect(audit.hasRtlDir).toBe(true);
    expect(audit.hasMobilePwaBanner).toBe(true);

    for (const m of report.builtMeasurements.filter((x) => x.screenId === "dashboard")) {
      expect(m.logoutButtonHeightPx).not.toBeNull();
      expect(m.logoutButtonHeightPx!).toBeLessThan(44);
    }

    const mob005 = COMPATIBILITY_ISSUES.find((i) => i.issueId === "MOB-005");
    expect(mob005?.descriptionAr).toContain("49b56e0");
    expect(mob005?.descriptionAr).not.toContain("أُصلحت");
  });

  it("5. يثبت تنفيذ التدفق الحي الفعلي على الشاشات المبنية وتوثيق حالة الشاشات غير المبنية للأدوار", () => {
    const report = loadPlaywrightReport();
    expect(report.executedRoleFlowEvidence.builtScreensFlow.verifiedOnBuiltRoutes).toBe(true);
    expect([200, 401]).toContain(report.executedRoleFlowEvidence.builtScreensFlow.logoutApiHttpStatus);
    expect(report.executedRoleFlowEvidence.unbuiltRoleScreensStatus).toContain(
      "غير قابلة للاختبار بعد — لا توجد شاشة مبنية"
    );
  });
});
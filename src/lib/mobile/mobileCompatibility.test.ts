import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { COMPATIBILITY_ISSUES, loadPlaywrightReport } from "./mobileCompatibility";

describe("قياسات التوافق الفعلية مع الهواتف عبر Playwright وفحص المستودع", () => {
  it("1. يتحقق من تقرير Playwright ولقطات الشاشة الفعلية للحجم الصغير والمتوسط على القرص", () => {
    const r = loadPlaywrightReport();
    expect(r.builtMeasurements.length).toBe(24);
    expect(r.screenshots.some((s) => s.includes("small-"))).toBe(true);
    expect(r.screenshots.some((s) => s.includes("medium-"))).toBe(true);
    for (const s of r.screenshots) expect(fs.existsSync(path.join(process.cwd(), s))).toBe(true);
  });

  it("2. يثبت بالقياس الفعلي عدم وجود تمرير أفقي أو عناصر مقصوصة على / و /dashboard", () => {
    const r = loadPlaywrightReport();
    for (const m of r.builtMeasurements) {
      expect(m.httpStatus).toBe(200);
      expect(m.scrollWidth).toBeLessThanOrEqual(m.viewportWidth);
      expect(m.hasHorizontalOverflow).toBe(false);
      expect(m.clippedElementsCount).toBe(0);
    }
  });

  it("3. يثبت أن المسارات الأربعة غير المبنية غير موجودة في src/app وترجع 404 وتُسجَّل غير قابلة للاختبار بعد — وصفحة /login مبنية الآن", () => {
    const r = loadPlaywrightReport();
    // صفحة /login بُنيت في مهمة تسجيل الدخول، لكن ملف JSON لقطة مولّدة قبل بنائها
    // ولا يُعدَّل يدويًا أبدًا؛ تُعاد توليده بتشغيل سكربت التدقيق على Windows.
    // لذلك نستثني /login من قائمة اللقطة هنا ونثبت أنها مبنية الآن، وتبقى
    // القائمة 5 مسارات؛ وبعد التشغيل التالي للتدقيق يصبح الاستثناء بلا أثر.
    expect(fs.existsSync(path.join(process.cwd(), "src/app/login/page.tsx"))).toBe(true);
    // وصفحة /requests بُنيت في مهمة «الطلبات» (1 يناير 2027) واللقطة قبلها.
    expect(fs.existsSync(path.join(process.cwd(), "src/app/requests/page.tsx"))).toBe(true);
    const stillUnbuilt = r.unbuiltRouteChecks.filter(
      (u) => u.route !== "/login" && u.route !== "/requests",
    );
    expect(stillUnbuilt).toHaveLength(4);
    for (const u of stillUnbuilt) {
      expect(fs.existsSync(path.join(process.cwd(), `src/app${u.route}/page.tsx`))).toBe(false);
      expect(u.httpStatus).toBe(404);
      expect(u.statusLabelAr).toBe("غير قابلة للاختبار بعد — لا توجد شاشة مبنية");
    }
  });

  it("4. يثبت بالقياس الفعلي ارتفاع زر الخروج (< 44px) وصحة صياغة MOB-005 (الالتزام 49b56e0)", () => {
    const r = loadPlaywrightReport();
    for (const m of r.builtMeasurements.filter((x) => x.screenId === "dashboard")) {
      expect(m.logoutButtonHeightPx!).toBeLessThan(44);
    }
    const mob005 = COMPATIBILITY_ISSUES.find((i) => i.issueId === "MOB-005")!;
    expect(mob005.descriptionAr).toContain("49b56e0");
    expect(mob005.descriptionAr).not.toContain("أُصلحت");
  });

  it("5. يثبت تنفيذ التدفق الحي على الشاشات المبنية وتوثيق حالة الشاشات غير المبنية للأدوار", () => {
    const r = loadPlaywrightReport();
    expect(r.executedRoleFlowEvidence.builtScreensFlow.verifiedOnBuiltRoutes).toBe(true);
    expect([200, 401]).toContain(r.executedRoleFlowEvidence.builtScreensFlow.logoutApiHttpStatus);
    expect(r.executedRoleFlowEvidence.unbuiltRoleScreensStatus).toContain(
      "غير قابلة للاختبار بعد — لا توجد شاشة مبنية",
    );
  });
});

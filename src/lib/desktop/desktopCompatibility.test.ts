import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { DESKTOP_BROWSER_DIFFS, loadDesktopReport } from "./desktopCompatibility";

describe("فحص توافق متصفحات الكمبيوتر (Chrome و Edge و Firefox) عبر Playwright", () => {
  it("1. يتحقق من فحص المتصفحات الثلاثة (Chrome و Edge و Firefox) على / و /dashboard ووجود اللقطات الست", () => {
    const report = loadDesktopReport();
    expect(report.browsersTested).toHaveLength(3);
    expect(report.measurements).toHaveLength(18);
    expect(report.screenshots).toHaveLength(6);

    for (const tag of [
      "chrome-1366x768",
      "chrome-1920x1080",
      "edge-1366x768",
      "edge-1920x1080",
      "firefox-1366x768",
      "firefox-1920x1080",
    ]) {
      expect(report.screenshots.some((s) => s.includes(tag))).toBe(true);
    }

    for (const shot of report.screenshots) {
      expect(fs.existsSync(path.join(process.cwd(), shot))).toBe(true);
    }
  });

  it("2. يثبت سلامة العرض على دقات 1366x768 و 1920x1080 و 2560x1440 دون تمرير أفقي أو قصّ", () => {
    const report = loadDesktopReport();
    for (const m of report.measurements) {
      expect(m.httpStatus).toBe(200);
      expect(m.scrollWidth).toBeLessThanOrEqual(m.viewportWidth);
      expect(m.hasHorizontalOverflow).toBe(false);
      expect(m.clippedElementsCount).toBe(0);
      expect(m.minFontSizePx).toBeGreaterThanOrEqual(12);
    }
  });

  it("3. يثبت فحص عناصر §3.2 (النوافذ المنبثقة والجداول وأعمدة التثبيت) والتكبير والطباعة ولوحة المفاتيح", () => {
    const report = loadDesktopReport();
    expect(report.elementsAudit).toHaveLength(2);
    for (const el of report.elementsAudit) {
      expect(el.modalsCount).toBe(0);
      expect(el.wideScrollContainersCount).toBe(0);
      expect(el.stickyElementsCount).toBe(0);
    }

    expect(report.zoomChecks).toHaveLength(6);
    for (const z of report.zoomChecks) {
      expect(z.ok).toBe(true);
    }

    expect(report.printChecks).toHaveLength(3);
    for (const p of report.printChecks) {
      expect(p.ok).toBe(true);
    }

    expect(report.keyboardChecks).toHaveLength(3);
    for (const k of report.keyboardChecks) {
      expect(k.passed).toBe(true);
    }
  });

  it("4. يثبت أن الشاشات غير المبنية الأربع (/attendance, /results, /requests, /reports) غير موجودة وترجع 404 — وصفحة /login مبنية الآن", () => {
    const report = loadDesktopReport();
    // صفحة /login بُنيت في مهمة تسجيل الدخول، لكن ملف JSON لقطة مولّدة قبل بنائها
    // (9 ديسمبر) ولا يُعدَّل يدويًا أبدًا؛ تُعاد توليده بتشغيل `npm run test:desktop`
    // على Windows. لذلك نستثني /login من قائمة اللقطة هنا ونثبت أنها مبنية الآن،
    // وتبقى القائمة 4 شاشات؛ وبعد التشغيل التالي للتدقيق يصبح الاستثناء بلا أثر.
    expect(
      fs.existsSync(path.join(process.cwd(), "src/app/login/page.tsx")),
    ).toBe(true);
    const stillUnbuilt = report.unbuiltChecks.filter(
      (u) => u.route !== "/login",
    );
    expect(stillUnbuilt).toHaveLength(4);
    for (const u of stillUnbuilt) {
      expect(fs.existsSync(path.join(process.cwd(), `src/app${u.route}/page.tsx`))).toBe(false);
      expect(u.httpStatus).toBe(404);
      expect(u.statusLabelAr).toBe("غير قابلة للاختبار بعد — لا توجد شاشة مبنية");
    }
  });

  it("5. يتحقق من سجل فروقات المتصفحات وتوثيق عدم وجود فرق مرصود في DSK-001", () => {
    const dsk001 = DESKTOP_BROWSER_DIFFS.find((d) => d.diffId === "DSK-001");
    expect(dsk001).toBeDefined();
    expect(dsk001?.descriptionAr).toContain("لا فرق مرصود");
    for (const d of DESKTOP_BROWSER_DIFFS) {
      expect(["مانعة", "مؤثرة", "طفيفة"]).toContain(d.severity);
      expect(d.severity).not.toBe("مانعة");
    }
  });
});
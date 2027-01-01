import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { DESKTOP_BROWSER_DIFFS, loadDesktopReport } from "./desktopCompatibility";

describe("فحص توافق متصفحات الكمبيوتر (Chrome و Edge و Firefox) عبر Playwright", () => {
  it("1. يتحقق من فحص المتصفحات الثلاثة (Chrome و Edge و Firefox) على / و /dashboard ووجود اللقطات", () => {
    const report = loadDesktopReport();
    expect(report.browsersTested).toHaveLength(3);
    // متصفح غير متاح على منصة التشغيل يُسجَّل متخطّى بسبب مسمّى في status
    // (إصلاح Wave A: السكربت عابر للمنصات) — التوقعات تُشتق ممن رُكض فعلًا.
    const ran = report.browsersTested.filter((b) => b.executablePath);
    const skipped = report.browsersTested.filter((b) => !b.executablePath);
    for (const browser of skipped) {
      expect(browser.status.length).toBeGreaterThan(0);
    }
    expect(ran.length).toBeGreaterThan(0);
    expect(report.measurements).toHaveLength(ran.length * 3 * 2);
    expect(report.screenshots).toHaveLength(ran.length * 2);

    for (const browser of ran) {
      for (const tag of [`${browser.id}-1366x768`, `${browser.id}-1920x1080`]) {
        expect(report.screenshots.some((s) => s.includes(tag))).toBe(true);
      }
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

    const ranCount = report.browsersTested.filter((b) => b.executablePath).length;
    expect(report.zoomChecks).toHaveLength(ranCount * 2);
    for (const z of report.zoomChecks) {
      expect(z.ok).toBe(true);
    }

    expect(report.printChecks).toHaveLength(ranCount);
    for (const p of report.printChecks) {
      expect(p.ok).toBe(true);
    }

    expect(report.keyboardChecks).toHaveLength(ranCount);
    for (const k of report.keyboardChecks) {
      expect(k.passed).toBe(true);
    }
  });

  it("4. يثبت أن الشاشتين غير المبنيتين (/attendance, /results) غير موجودتين وترجعان 404 — وصفحات /login و/reports و/requests مبنية الآن", () => {
    const report = loadDesktopReport();
    // صفحتا /login و/reports بُنيتا بعد لقطة JSON المولّدة (9 ديسمبر)
    // ولا يُعدَّل الملف يدويًا أبدًا؛ تُعاد توليده بتشغيل `npm run test:desktop`
    // على Windows. لذلك نستثنيهما من قائمة اللقطة هنا ونثبت أنهما مبنيتان الآن،
    // وتبقى القائمة 3 شاشات؛ وبعد التشغيل التالي للتدقيق يصبح الاستثناء بلا أثر.
    expect(fs.existsSync(path.join(process.cwd(), "src/app/login/page.tsx"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "src/app/reports/page.tsx"))).toBe(true);
    // وصفحة /requests بُنيت في مهمة «الطلبات» (1 يناير 2027) واللقطة قبلها.
    expect(fs.existsSync(path.join(process.cwd(), "src/app/requests/page.tsx"))).toBe(true);
    const stillUnbuilt = report.unbuiltChecks.filter(
      (u) => u.route !== "/login" && u.route !== "/reports" && u.route !== "/requests",
    );
    expect(stillUnbuilt).toHaveLength(2);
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

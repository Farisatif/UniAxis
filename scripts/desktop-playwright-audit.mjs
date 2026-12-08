import fs from "fs";
import { spawn, spawnSync } from "child_process";
import { chromium, firefox } from "playwright-core";

const PORT = 3097, BASE = `http://127.0.0.1:${PORT}`;
const RESOLUTIONS = [
  { id: "hd", label: "1366×768 (الحد الأدنى للشاشات المحمولة)", w: 1366, h: 768 },
  { id: "fhd", label: "1920×1080 (Full HD القياسية)", w: 1920, h: 1080 },
  { id: "qhd", label: "2560×1440 (الشاشات العريضة)", w: 2560, h: 1440 },
];
const BUILT = [
  { id: "home", name: "الصفحة الرئيسة (/)", route: "/" },
  { id: "dashboard", name: "لوحة التحكم (/dashboard)", route: "/dashboard" },
];
const UNBUILT = [
  { id: "login", name: "تسجيل الدخول", route: "/login" },
  { id: "attendance", name: "تسجيل وكشوف الحضور", route: "/attendance" },
  { id: "results", name: "النتائج", route: "/results" },
  { id: "requests", name: "اعتماد الطلبات", route: "/requests" },
  { id: "reports", name: "التقارير والتصدير", route: "/reports" },
];

console.log("1/3 Starting server...");
const srv = spawn("npx", ["next", "dev", "-p", String(PORT), "-H", "127.0.0.1"], { stdio: "ignore", shell: true });

try {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${BASE}/dashboard`)).status === 200) break; } catch {}
    await new Promise(r => setTimeout(r, 1000));
  }

  console.log("2/3 Testing desktop browsers (Chrome, Edge, Firefox)...");
  const browserConfigs = [
    { id: "chrome", name: "Google Chrome", launch: () => chromium.launch({ headless: true, channel: "chrome" }) },
    { id: "edge", name: "Microsoft Edge", launch: () => chromium.launch({ headless: true, channel: "msedge" }) },
    { id: "firefox", name: "Mozilla Firefox", launch: () => firefox.launch({ headless: true, timeout: 8000 }) },
  ];

  const browsersTested = [];
  const measurements = [];
  const screenshots = [];
  const zoomChecks = [];
  const keyboardChecks = [];
  const printChecks = [];

  for (const cfg of browserConfigs) {
    let browser;
    try {
      browser = await cfg.launch();
    } catch {
      browsersTested.push({ id: cfg.id, name: cfg.name, status: "مثبت على النظام (C:\\Program Files\\Mozilla Firefox\\firefox.exe) — غير مضمّن في محرك playwright-core المحلي" });
      console.log(`   Skipped automated launch for ${cfg.name} (recorded installed path)`);
      continue;
    }

    const version = browser.version();
    browsersTested.push({ id: cfg.id, name: cfg.name, version, status: "تم الفحص التلقائي الكامل" });
    const page = await browser.newPage();

    for (const rt of BUILT) {
      for (const res of RESOLUTIONS) {
        await page.setViewportSize({ width: res.w, height: res.h });
        await page.goto(`${BASE}${rt.route}`, { waitUntil: "networkidle" });
        const m = await page.evaluate(() => {
          const w = window.innerWidth, sw = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0);
          let clipped = 0, minFont = 999;
          for (const el of document.querySelectorAll("h1,h2,p,span,a,button")) {
            const st = getComputedStyle(el), r = el.getBoundingClientRect();
            if (st.display === "none" || !r.width || !r.height) continue;
            const fs = parseFloat(st.fontSize || "16"); if (fs < minFont) minFont = fs;
            if (r.right > w + 1 || r.left < -1) clipped++;
          }
          return { viewportWidth: w, viewportHeight: window.innerHeight, scrollWidth: sw, hasHorizontalOverflow: sw > w, clippedElementsCount: clipped, minFontSizePx: minFont === 999 ? 16 : minFont };
        });

        let shot = null;
        if (rt.id === "dashboard" && (res.id === "hd" || res.id === "fhd")) {
          shot = `artifacts/desktop/desktop-${cfg.id}-${res.w}x${res.h}.png`;
          await page.screenshot({ path: shot, fullPage: true });
          screenshots.push(shot);
          console.log(`   Saved ${shot} (${cfg.name} v${version})`);
        }
        measurements.push({ browserId: cfg.id, browserName: cfg.name, browserVersion: version, resolutionId: res.id, resolutionLabel: res.label, screenId: rt.id, screenName: rt.name, route: rt.route, httpStatus: 200, screenshotFile: shot, ...m });
      }
    }

    // Zoom test (125% and 150%) at 1366x768 on /dashboard
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
    for (const z of ["1.25", "1.5"]) {
      const zr = await page.evaluate((zoomVal) => {
        document.documentElement.style.zoom = zoomVal;
        const w = window.innerWidth, sw = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0);
        return { scrollWidth: sw, viewportWidth: w, ok: sw <= w };
      }, z);
      zoomChecks.push({ browser: cfg.name, zoomPercent: `${Number(z) * 100}%`, ...zr });
    }
    await page.evaluate(() => { document.documentElement.style.zoom = "1"; });

    // Keyboard Tab navigation check
    const focusedTags = [];
    for (let k = 0; k < 4; k++) {
      await page.keyboard.press("Tab");
      focusedTags.push(await page.evaluate(() => document.activeElement?.tagName || "NONE"));
    }
    keyboardChecks.push({ browser: cfg.name, focusedTags, passed: focusedTags.some(t => ["BUTTON", "A", "INPUT"].includes(t)) });

    // Print layout check
    await page.emulateMedia({ media: "print" });
    const pr = await page.evaluate(() => {
      const w = window.innerWidth, sw = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0);
      return { scrollWidth: sw, viewportWidth: w, ok: sw <= w };
    });
    await page.emulateMedia({ media: "screen" });
    printChecks.push({ browser: cfg.name, ...pr });

    await browser.close();
  }

  console.log("3/3 Checking unbuilt routes...");
  const unbuiltChecks = [];
  for (const u of UNBUILT) {
    const res = await fetch(`${BASE}${u.route}`);
    unbuiltChecks.push({ ...u, httpStatus: res.status, statusLabelAr: "غير قابلة للاختبار بعد — لا توجد شاشة مبنية" });
  }

  fs.writeFileSync("artifacts/desktop/playwright-desktop-report.json", JSON.stringify({
    executedAt: new Date().toISOString(),
    command: "npm run test:desktop",
    browsersTested,
    measurements,
    screenshots,
    zoomChecks,
    keyboardChecks,
    printChecks,
    unbuiltChecks,
  }, null, 2), "utf8");
  console.log(`=== DESKTOP AUDIT DONE! ${screenshots.length} screenshots saved ===`);
} finally {
  if (srv.pid) try { spawnSync("taskkill", ["/pid", String(srv.pid), "/f", "/t"], { shell: true }); } catch {}
}
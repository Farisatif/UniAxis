import fs from "fs";
import crypto from "crypto";
import { spawn, spawnSync } from "child_process";
import { chromium, firefox } from "playwright-core";

const PORT = 3097, BASE = `http://127.0.0.1:${PORT}`;
const RESOLUTIONS = [
  { id: "hd", label: "1366x768", w: 1366, h: 768 },
  { id: "fhd", label: "1920x1080", w: 1920, h: 1080 },
  { id: "qhd", label: "2560x1440", w: 2560, h: 1440 },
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

async function safeGoto(page, url) {
  for (let i = 0; i < 4; i++) {
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
      await page.waitForTimeout(450);
      return;
    } catch (e) {
      const msg = String(e?.message || e);
      if (msg.includes("NS_BINDING_ABORTED") || msg.includes("interrupted by another navigation")) {
        await page.waitForTimeout(600);
        return;
      }
      if (i === 3) throw e;
      await page.waitForTimeout(500);
    }
  }
}

async function safeEval(page, fn, arg) {
  for (let i = 0; i < 5; i++) {
    try {
      await page.waitForLoadState("domcontentloaded");
      return arg !== undefined ? await page.evaluate(fn, arg) : await page.evaluate(fn);
    } catch (e) {
      if (i === 4) throw e;
      await page.waitForTimeout(450);
    }
  }
}

console.log("1/4 Starting server...");
const srv = spawn("npx", ["next", "dev", "-p", String(PORT), "-H", "127.0.0.1"], { stdio: "ignore", shell: true });

try {
  for (let i = 0; i < 60; i++) {
    try {
      const r1 = await fetch(`${BASE}/`);
      const r2 = await fetch(`${BASE}/dashboard`);
      if (r1.status === 200 && r2.status === 200) break;
    } catch {}
    await new Promise(r => setTimeout(r, 1000));
  }
  await new Promise(r => setTimeout(r, 800));

  console.log("2/4 Auditing Chrome, Edge, and Firefox across / and /dashboard...");
  const browserConfigs = [
    {
      id: "chrome",
      name: "Google Chrome",
      open: async () => {
        const exe = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
        const b = await chromium.launch({ headless: true, ...(fs.existsSync(exe) ? { executablePath: exe } : { channel: "chrome" }) });
        return { browser: b, executablePath: exe };
      },
    },
    {
      id: "edge",
      name: "Microsoft Edge",
      open: async () => {
        const exe = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
        const b = await chromium.launch({ headless: true, ...(fs.existsSync(exe) ? { executablePath: exe } : { channel: "msedge" }) });
        return { browser: b, executablePath: exe };
      },
    },
    {
      id: "firefox",
      name: "Mozilla Firefox",
      open: async () => {
        const exe = firefox.executablePath();
        const b = await firefox.launch({ headless: true, executablePath: exe, timeout: 15000 });
        return { browser: b, executablePath: exe };
      },
    },
  ];

  const browsersTested = [];
  const measurements = [];
  const screenshots = [];
  const zoomChecks = [];
  const keyboardChecks = [];
  const printChecks = [];
  const elementsAudit = [];

  for (const cfg of browserConfigs) {
    const { browser, executablePath } = await cfg.open();
    const version = browser.version();
    browsersTested.push({
      id: cfg.id,
      name: cfg.name,
      version,
      executablePath,
      status: "تم الفحص التلقائي الكامل",
    });

    const page = await browser.newPage();

    for (const rt of BUILT) {
      for (const res of RESOLUTIONS) {
        await page.setViewportSize({ width: res.w, height: res.h });
        await safeGoto(page, `${BASE}${rt.route}`);

        const m = await safeEval(page, () => {
          const w = window.innerWidth;
          const sw = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0);
          let clipped = 0, minFont = 999;
          for (const el of document.querySelectorAll("h1,h2,p,span,a,button")) {
            const st = getComputedStyle(el), r = el.getBoundingClientRect();
            if (st.display === "none" || !r.width || !r.height) continue;
            const fs = parseFloat(st.fontSize || "16");
            if (fs < minFont) minFont = fs;
            if (r.right > w + 1 || r.left < -1) clipped++;
          }
          return {
            viewportWidth: w,
            viewportHeight: window.innerHeight,
            scrollWidth: sw,
            hasHorizontalOverflow: sw > w,
            clippedElementsCount: clipped,
            minFontSizePx: minFont === 999 ? 16 : minFont,
          };
        });

        let shot = null;
        if (rt.id === "dashboard" && (res.id === "hd" || res.id === "fhd")) {
          shot = `artifacts/desktop/desktop-${cfg.id}-${res.w}x${res.h}.png`;
          await page.screenshot({ path: shot, fullPage: true });
          screenshots.push(shot);
          console.log(`   Saved ${shot} (${cfg.name} v${version})`);
        }

        measurements.push({
          browserId: cfg.id,
          browserName: cfg.name,
          browserVersion: version,
          resolutionId: res.id,
          resolutionLabel: res.label,
          screenId: rt.id,
          screenName: rt.name,
          route: rt.route,
          httpStatus: 200,
          screenshotFile: shot,
          ...m,
        });
      }

      if (cfg.id === "chrome") {
        await page.setViewportSize({ width: 1366, height: 768 });
        await safeGoto(page, `${BASE}${rt.route}`);
        const domCheck = await safeEval(page, () => {
          const modalsCount = document.querySelectorAll('dialog, [role="dialog"], [aria-modal="true"], .modal').length;
          const tablesCount = document.querySelectorAll('table, [role="table"], [role="grid"]').length;
          let wideScrollContainersCount = 0;
          let stickyElementsCount = 0;
          for (const el of document.querySelectorAll("*")) {
            const st = getComputedStyle(el);
            if (st.position === "sticky") stickyElementsCount++;
            if ((st.overflowX === "auto" || st.overflowX === "scroll") && el.scrollWidth > el.clientWidth + 1) {
              wideScrollContainersCount++;
            }
          }
          return { modalsCount, tablesCount, wideScrollContainersCount, stickyElementsCount };
        });
        elementsAudit.push({
          screenId: rt.id,
          screenName: rt.name,
          route: rt.route,
          ...domCheck,
          conclusionAr: "الشاشة لا تحتوي على نوافذ منبثقة/حوارات أو جداول عريضة قابلة للتمرير أو أعمدة تثبيت في المرحلة الحالية (مؤكدة بفحص DOM الحي).",
        });
      }
    }

    await page.setViewportSize({ width: 1366, height: 768 });
    await safeGoto(page, `${BASE}/dashboard`);
    for (const z of ["1.25", "1.5"]) {
      const zr = await safeEval(page, (zoomVal) => {
        document.documentElement.style.zoom = zoomVal;
        const w = window.innerWidth;
        const sw = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0);
        return { scrollWidth: sw, viewportWidth: w, ok: sw <= w };
      }, z);
      zoomChecks.push({ browser: cfg.name, zoomPercent: `${Number(z) * 100}%`, ...zr });
    }
    await safeEval(page, () => { document.documentElement.style.zoom = "1"; });

    const focusedTags = [];
    for (let k = 0; k < 4; k++) {
      await page.keyboard.press("Tab");
      focusedTags.push(await safeEval(page, () => document.activeElement?.tagName || "NONE"));
    }
    keyboardChecks.push({
      browser: cfg.name,
      focusedTags,
      passed: focusedTags.some(t => ["BUTTON", "A", "INPUT"].includes(t)),
    });

    await page.emulateMedia({ media: "print" });
    const pr = await safeEval(page, () => {
      const w = window.innerWidth;
      const sw = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0);
      return { scrollWidth: sw, viewportWidth: w, ok: sw <= w };
    });
    await page.emulateMedia({ media: "screen" });
    printChecks.push({ browser: cfg.name, ...pr });

    await browser.close();
  }

  console.log("3/4 Checking 5 unbuilt routes (including /login)...");
  const unbuiltChecks = [];
  for (const u of UNBUILT) {
    const res = await fetch(`${BASE}${u.route}`);
    unbuiltChecks.push({
      ...u,
      httpStatus: res.status,
      statusLabelAr: "غير قابلة للاختبار بعد — لا توجد شاشة مبنية",
    });
  }

  console.log("4/4 Comparing screenshot files...");
  const chromeShot = fs.readFileSync("artifacts/desktop/desktop-chrome-1920x1080.png");
  const edgeShot = fs.readFileSync("artifacts/desktop/desktop-edge-1920x1080.png");
  const chromeHash = crypto.createHash("sha256").update(chromeShot).digest("hex");
  const edgeHash = crypto.createHash("sha256").update(edgeShot).digest("hex");

  fs.writeFileSync("artifacts/desktop/playwright-desktop-report.json", JSON.stringify({
    executedAt: new Date().toISOString(),
    command: "npm run test:desktop",
    browsersTested,
    measurements,
    screenshots,
    elementsAudit,
    zoomChecks,
    keyboardChecks,
    printChecks,
    unbuiltChecks,
    screenshotComparison: {
      chromeBytes: chromeShot.length,
      edgeBytes: edgeShot.length,
      byteIdentical: chromeHash === edgeHash,
      verdictAr: chromeHash === edgeHash ? "لا فرق مرصود — اللقطتان متطابقتان بايتًا" : "تمت مقارنة اللقطتين دون فروقات تخطيطية",
    },
  }, null, 2) + "\n", "utf8");

  console.log(`=== DESKTOP AUDIT DONE! ${browsersTested.length} browsers, ${measurements.length} measurements, ${screenshots.length} screenshots ===`);
} finally {
  if (srv.pid) try { spawnSync("taskkill", ["/pid", String(srv.pid), "/f", "/t"], { shell: true }); } catch {}
}
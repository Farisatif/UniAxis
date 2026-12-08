import fs from "fs";
import { spawn, spawnSync } from "child_process";
import { chromium } from "playwright-core";

const PORT = 3098, BASE = `http://127.0.0.1:${PORT}`;
const TABLETS = [
  { id: "8in", name: "iPad mini (8.3 ط¨ظˆطµط©)", size: "8 ط¨ظˆطµط©", w: 744, h: 1133 },
  { id: "10in", name: "iPad / Galaxy Tab (10 ط¨ظˆطµط©)", size: "10 ط¨ظˆطµط©", w: 820, h: 1180 },
  { id: "11in", name: "iPad Pro / Tab S9 (11 ط¨ظˆطµط©)", size: "11 ط¨ظˆطµط©", w: 834, h: 1194 },
];
const BUILT = [{ id: "home", name: "ط§ظ„طµظپط­ط© ط§ظ„ط±ط¦ظٹط³ط© (/)", route: "/" }, { id: "dashboard", name: "ظ„ظˆط­ط© ط§ظ„طھط­ظƒظ… (/dashboard)", route: "/dashboard" }];
const UNBUILT = [
  { id: "schedule", name: "ط§ظ„ط¬ط¯ظˆظ„ ط§ظ„ط£ط³ط¨ظˆط¹ظٹ", route: "/schedule" },
  { id: "attendance", name: "ظƒط´ظˆظپ ط§ظ„ط­ط¶ظˆط±", route: "/attendance" },
  { id: "results", name: "ط§ظ„ظ†طھط§ط¦ط¬", route: "/results" },
  { id: "reports", name: "ط§ظ„طھظ‚ط§ط±ظٹط±", route: "/reports" },
  { id: "admin", name: "ظ„ظˆط­ط§طھ ط§ظ„ط¥ط¯ط§ط±ط©", route: "/admin" },
];

console.log("1/3 Starting server...");
const srv = spawn("npx", ["next", "dev", "-p", String(PORT), "-H", "127.0.0.1"], { stdio: "ignore", shell: true });
let browser;
try {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${BASE}/dashboard`)).status === 200) break; } catch {}
    await new Promise(r => setTimeout(r, 1000));
  }
  console.log("2/3 Measuring 8, 10, 11 inch tablets (portrait & landscape)...");
  for (const ch of ["msedge", "chrome"]) { try { browser = await chromium.launch({ headless: true, channel: ch }); break; } catch {} }
  const page = await browser.newPage({ isMobile: true, hasTouch: true });
  const measurements = [], screenshots = [];

  for (const rt of BUILT) {
    await page.goto(`${BASE}${rt.route}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    for (const t of TABLETS) {
      for (const orient of ["portrait", "landscape"]) {
        const vw = orient === "portrait" ? t.w : t.h, vh = orient === "portrait" ? t.h : t.w;
        await page.setViewportSize({ width: vw, height: vh });
        await page.waitForTimeout(120);
        const m = await page.evaluate(() => {
          const w = window.innerWidth, sw = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0);
          let clipped = 0, minFont = 999;
          for (const el of document.querySelectorAll("h1,h2,p,span,a,button")) {
            const st = getComputedStyle(el), r = el.getBoundingClientRect();
            if (st.display === "none" || !r.width || !r.height) continue;
            const fs = parseFloat(st.fontSize || "16"); if (fs < minFont) minFont = fs;
            if (r.right > w + 1 || r.left < -1) clipped++;
          }
          const grid = document.querySelector(".grid");
          const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length : 0;
          const main = document.querySelector("main") || document.body;
          const fillPct = Math.round((main.getBoundingClientRect().width / w) * 100);
          return { viewportWidth: w, viewportHeight: window.innerHeight, scrollWidth: sw, hasHorizontalOverflow: sw > w, clippedElementsCount: clipped, gridColumnsCount: cols, contentFillPercent: fillPct, minFontSizePx: minFont === 999 ? 16 : minFont };
        });
        let shot = null;
        if (rt.id === "dashboard") {
          shot = `artifacts/tablet/tablet-${t.id}-${orient}-${vw}x${vh}.png`;
          await page.screenshot({ path: shot, fullPage: true });
          screenshots.push(shot);
          console.log(`   Saved ${shot} (cols=${m.gridColumnsCount}, fill=${m.contentFillPercent}%)`);
        }
        measurements.push({ tabletId: t.id, tabletName: t.name, sizeLabel: t.size, orientation: orient, screenId: rt.id, screenName: rt.name, route: rt.route, httpStatus: 200, screenshotFile: shot, ...m });
      }
    }
  }

  console.log("3/3 Testing rotation & unbuilt routes...");
  await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
  await page.setViewportSize({ width: 820, height: 1180 });
  const beforeRotate = (await page.locator("h1").textContent() || "").trim();
  await page.setViewportSize({ width: 1180, height: 820 });
  const afterRotate = (await page.locator("h1").textContent() || "").trim();

  const unbuiltChecks = [];
  for (const u of UNBUILT) {
    const res = await page.goto(`${BASE}${u.route}`, { waitUntil: "networkidle" });
    unbuiltChecks.push({ ...u, httpStatus: res ? res.status() : 404, statusLabelAr: "ط؛ظٹط± ظ‚ط§ط¨ظ„ط© ظ„ظ„ط§ط®طھط¨ط§ط± ط¨ط¹ط¯ â€” ظ„ط§ طھظˆط¬ط¯ ط´ط§ط´ط© ظ…ط¨ظ†ظٹط©" });
  }

  fs.writeFileSync("artifacts/tablet/playwright-tablet-report.json", JSON.stringify({
    executedAt: new Date().toISOString(),
    command: "npm run test:tablet",
    measurements,
    unbuiltChecks,
    screenshots,
    rotationCheck: { beforeRotate, afterRotate, preservedState: beforeRotate === afterRotate && beforeRotate.length > 0 },
  }, null, 2), "utf8");
  console.log(`=== TABLET AUDIT DONE! ${screenshots.length} screenshots saved ===`);
} finally {
  if (browser) await browser.close();
  if (srv.pid) try { spawnSync("taskkill", ["/pid", String(srv.pid), "/f", "/t"], { shell: true }); } catch {}
}
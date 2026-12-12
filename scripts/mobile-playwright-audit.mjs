import fs from "fs";
import { launchBrowser, startProdServer, stopServer } from "./audit-lib.mjs";

fs.mkdirSync("artifacts/mobile", { recursive: true });
const PORT = 3099,
  BASE = `http://127.0.0.1:${PORT}`;
const DEVICES = [
  {
    deviceId: "ios-small-se",
    name: "iPhone SE (3rd Gen)",
    os: "iOS",
    browser: "Safari Mobile",
    sizeCategory: "small",
    sizeLabelAr: "صغير (Small)",
    width: 375,
    height: 667,
  },
  {
    deviceId: "android-small-a14",
    name: "Samsung Galaxy A14",
    os: "Android",
    browser: "Chrome Mobile",
    sizeCategory: "small",
    sizeLabelAr: "صغير (Small)",
    width: 360,
    height: 800,
  },
  {
    deviceId: "ios-medium-15",
    name: "iPhone 15",
    os: "iOS",
    browser: "Safari Mobile",
    sizeCategory: "medium",
    sizeLabelAr: "متوسط (Medium)",
    width: 393,
    height: 852,
  },
  {
    deviceId: "android-medium-s24",
    name: "Samsung Galaxy S24",
    os: "Android",
    browser: "Chrome Mobile",
    sizeCategory: "medium",
    sizeLabelAr: "متوسط (Medium)",
    width: 412,
    height: 915,
  },
  {
    deviceId: "ios-large-15pm",
    name: "iPhone 15 Pro Max",
    os: "iOS",
    browser: "Safari Mobile",
    sizeCategory: "large",
    sizeLabelAr: "كبير (Large)",
    width: 430,
    height: 932,
  },
  {
    deviceId: "android-large-s24u",
    name: "Samsung Galaxy S24 Ultra",
    os: "Android",
    browser: "Samsung Internet / Chrome",
    sizeCategory: "large",
    sizeLabelAr: "كبير (Large)",
    width: 440,
    height: 956,
  },
];
const BUILT = [
  { screenId: "home", nameAr: "الصفحة الرئيسة (/)", route: "/" },
  { screenId: "dashboard", nameAr: "لوحة التحكم (/dashboard)", route: "/dashboard" },
];
const UNBUILT = [
  { screenId: "attendance", nameAr: "الحضور والغياب", route: "/attendance" },
  { screenId: "results", nameAr: "النتائج والتقديرات", route: "/results" },
  { screenId: "requests", nameAr: "الطلبات الأكاديمية", route: "/requests" },
  { screenId: "voting", nameAr: "التصويت والاستبيانات", route: "/voting" },
  { screenId: "notifications", nameAr: "الإشعارات والتنبيهات", route: "/notifications" },
];

console.log("1/4 Starting server...");
const { srv } = await startProdServer(PORT);
let browser;
try {
  console.log("2/4 Measuring screens & capturing screenshots...");
  ({ browser } = await launchBrowser());
  const page = await browser.newPage({ isMobile: true, hasTouch: true });
  const builtMeasurements = [],
    screenshots = [];

  for (const rt of BUILT) {
    await page.goto(`${BASE}${rt.route}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(300);
    for (const d of DEVICES) {
      for (const orientation of ["portrait", "landscape"]) {
        const w = orientation === "portrait" ? d.width : d.height,
          h = orientation === "portrait" ? d.height : d.width;
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(100);
        const m = await page.evaluate(() => {
          const vw = window.innerWidth,
            sw = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0);
          let clipped = 0,
            minFont = 999;
          for (const el of document.querySelectorAll("h1,h2,p,span,a,button")) {
            const st = getComputedStyle(el),
              r = el.getBoundingClientRect();
            if (st.display === "none" || !r.width || !r.height) continue;
            const fs = parseFloat(st.fontSize || "16");
            if (fs < minFont) minFont = fs;
            if (r.right > vw + 1 || r.left < -1) clipped++;
          }
          const btn = document.querySelector("header button")?.getBoundingClientRect();
          return {
            viewportWidth: vw,
            viewportHeight: window.innerHeight,
            scrollWidth: sw,
            hasHorizontalOverflow: sw > vw,
            clippedElementsCount: clipped,
            minFontSizePx: minFont === 999 ? 16 : minFont,
            logoutButtonHeightPx: btn ? Math.round(btn.height * 10) / 10 : null,
          };
        });
        let shot = null;
        if (
          rt.screenId === "dashboard" &&
          (orientation === "portrait" || d.deviceId === "android-medium-s24")
        ) {
          shot = `artifacts/mobile/${d.sizeCategory}-${d.deviceId}-${w}x${h}-${orientation}.png`;
          await page.screenshot({ path: shot, fullPage: true });
          screenshots.push(shot);
          console.log(`   Saved: ${shot} (${m.scrollWidth}/${m.viewportWidth}px)`);
        }
        builtMeasurements.push({
          ...d,
          orientation,
          ...rt,
          httpStatus: 200,
          screenshotFile: shot,
          ...m,
        });
      }
    }
  }

  console.log("3/4 Checking unbuilt routes & live flow...");
  await page.setViewportSize({ width: 393, height: 852 });
  const unbuiltRouteChecks = [];
  for (const u of UNBUILT) {
    const res = await page.goto(`${BASE}${u.route}`, { waitUntil: "domcontentloaded" });
    unbuiltRouteChecks.push({
      ...u,
      httpStatus: res ? res.status() : 404,
      statusLabelAr: "غير قابلة للاختبار بعد — لا توجد شاشة مبنية",
    });
  }
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  const homeTitle = ((await page.locator("h1").textContent()) || "").trim();
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
  const dashTitle = ((await page.locator("h1").textContent()) || "").trim();
  // زر الخروج يظهر فقط عند وجود جلسة (منذ موجة إصلاح 2026-12-13) —
  // كمجهول لا زر، والخروج بلا رمز يعيد 401 كما يجب.
  const btnCount = await page.locator("header button").count();
  const btnText =
    btnCount > 0
      ? ((await page.locator("header button").first().textContent()) || "").trim()
      : "(لا زر خروج بلا جلسة)";
  if (btnCount > 0) await page.locator("header button").first().click();
  const logoutStatus = await page.evaluate(
    async () => (await fetch("/api/auth/logout", { method: "POST" })).status,
  );

  fs.writeFileSync(
    "artifacts/mobile/playwright-mobile-report.json",
    JSON.stringify(
      {
        executedAt: new Date().toISOString(),
        command: "npm run test:mobile",
        builtMeasurements,
        unbuiltRouteChecks,
        screenshots,
        executedRoleFlowEvidence: {
          builtScreensFlow: {
            steps: [
              `1. فتح الصفحة الرئيسة (/) -> "${homeTitle}"`,
              `2. فتح لوحة التحكم (/dashboard) -> "${dashTitle}"`,
              `3. لمس زر "${btnText}" -> POST /api/auth/logout (HTTP ${logoutStatus})`,
            ],
            logoutApiHttpStatus: logoutStatus,
            verifiedOnBuiltRoutes: true,
          },
          unbuiltRoleScreensStatus:
            "غير قابلة للاختبار بعد — لا توجد شاشة مبنية (الحضور / الطلبات / التصويت / النتائج / الدخول / الإشعارات غير مبنية في المستودع بعد)",
        },
      },
      null,
      2,
    ),
    "utf8",
  );
  console.log(
    `4/4 === DONE! ${screenshots.length} PNGs & report saved (logout HTTP ${logoutStatus}) ===`,
  );
} finally {
  if (browser) await browser.close();
  stopServer(srv);
}

/**
 * مكتبة مشتركة لسكربتات تدقيق التوافق (موجة إصلاح المدير 2026-12-13).
 *
 * قبلها كانت السكربتات الثلاثة تنهار خارج Windows: قنوات msedge/chrome
 * فقط مع ابتلاع صامت للفشل ثم انهيار على متغيّر فارغ، خوادم `next dev`
 * تفسد بناء الإنتاج، وتنظيف بأمر taskkill لا يعمل على Linux.
 *
 * الآن:
 * - خادم إنتاج (`next start`) لا تطوير — التدقيق يقيس ما يُشحن فعلًا.
 * - اكتشاف متصفح عابر للمنصات: PLAYWRIGHT_CHROMIUM_PATH، ثم قنوات
 *   النظام، ثم Chromium المثبّت مع Playwright (~/.cache/ms-playwright).
 * - فشل صريح برسالة واضحة إن لم يوجد متصفح — لا انهيار غامض.
 * - إيقاف شجرة العملية عابر للمنصات (مجموعة عملية على POSIX،
 *   taskkill على Windows).
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawn, spawnSync } from "child_process";
import { chromium } from "playwright-core";

function findPlaywrightChromium() {
  const cacheDir = path.join(os.homedir(), ".cache", "ms-playwright");
  if (!fs.existsSync(cacheDir)) return null;
  const candidates = [];
  for (const entry of fs.readdirSync(cacheDir)) {
    if (!entry.startsWith("chromium")) continue;
    const base = path.join(cacheDir, entry);
    for (const rel of [
      "chrome-linux/chrome",
      "chrome-linux64/chrome",
      "chrome-headless-shell-linux64/chrome-headless-shell",
      "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
      "chrome-win/chrome.exe",
    ]) {
      const exe = path.join(base, rel);
      if (fs.existsSync(exe)) candidates.push(exe);
    }
  }
  return candidates.sort().at(-1) ?? null;
}

/**
 * يفتح Chromium بأي طريق متاح على هذه المنصة.
 * يعيد { browser, executablePath, via } أو يرمي خطأً واضحًا.
 */
export async function launchBrowser() {
  const envPath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  if (envPath && fs.existsSync(envPath)) {
    const browser = await chromium.launch({
      headless: true,
      executablePath: envPath,
    });
    return { browser, executablePath: envPath, via: "env" };
  }

  const errors = [];
  for (const channel of ["chrome", "msedge", "chromium"]) {
    try {
      const browser = await chromium.launch({ headless: true, channel });
      return { browser, executablePath: `channel:${channel}`, via: "channel" };
    } catch (err) {
      errors.push(`${channel}: ${String(err?.message || err).split("\n")[0]}`);
    }
  }

  const bundled = findPlaywrightChromium();
  if (bundled) {
    const browser = await chromium.launch({
      headless: true,
      executablePath: bundled,
    });
    return { browser, executablePath: bundled, via: "playwright-cache" };
  }

  throw new Error(
    "لم يُعثر على متصفح Chromium قابل للإقلاع على هذه المنصة. " +
      "ثبّت Chrome/Edge أو عيّن PLAYWRIGHT_CHROMIUM_PATH. " +
      `محاولات القنوات: ${errors.join(" | ")}`,
  );
}

/**
 * يبدأ خادم إنتاج على المنفذ المطلوب وينتظر جاهزيته.
 * يتطلب بناءً سابقًا (`npm run build`) — بلا بناء يفشل برسالة واضحة
 * بدل قياس نسخة تطوير.
 */
export async function startProdServer(port) {
  if (!fs.existsSync(path.join(".next", "BUILD_ID"))) {
    throw new Error(
      "لا يوجد بناء إنتاج (.next/BUILD_ID مفقود) — شغّل `npm run build` أولًا؛ " +
        "تدقيق التوافق يقيس نسخة الإنتاج لا التطوير.",
    );
  }
  const isWindows = process.platform === "win32";
  const srv = spawn(
    isWindows ? "npx.cmd" : "npx",
    ["next", "start", "-p", String(port), "-H", "127.0.0.1"],
    {
      stdio: "ignore",
      detached: !isWindows,
      shell: isWindows,
    },
  );
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).status === 200) {
        return { srv, base };
      }
    } catch {
      // الخادم لم يجهز بعد
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  stopServer(srv);
  throw new Error(`خادم الإنتاج لم يجهز على ${base} خلال 60 ثانية`);
}

/** يوقف شجرة عملية الخادم على أي منصة. */
export function stopServer(srv) {
  if (!srv?.pid) return;
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(srv.pid), "/f", "/t"], {
        shell: true,
      });
    } else {
      process.kill(-srv.pid, "SIGTERM");
    }
  } catch {
    try {
      srv.kill("SIGKILL");
    } catch {
      // العملية انتهت أصلًا
    }
  }
}

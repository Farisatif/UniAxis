/**
 * جولة قبول الوظائف الأساسية لنظام UniAxis (مهمة «اختبار الوظائف الأساسية»).
 *
 * يفحص هذا السكربت، ضد بناء إنتاج محلي، ما يمكن الوصول إليه فعليًا من
 * الوظائف الأساسية الثماني، ويسجّل النتيجة المرصودة فقط — بلا نتائج مخترعة.
 * قواعد المدير المؤقتة (14 ديسمبر 2026) ملزمة هنا: لا تُحسب أي وظيفة ناجحة
 * دون تجربتها فعليًا، وما لا يمكن الوصول إليه أو لم يُنفَّذ يُوثَّق
 * «غير متاح/محجوب» مع السبب وخطوات إعادة الإنتاج، ولا يُصلَح أي شيء ضمن
 * هذه المهمة، وبيانات اختبار فقط.
 *
 * الاستخدام (من جذر المستودع، بعد `npm run build`):
 *   node scripts/acceptance-core-functions.mjs
 *
 * للدخول وفحوص ما بعد الدخول، عيّن بيانات اعتماد اختبار عبر متغيري البيئة
 * فقط — لا تُكتب أي كلمة مرور أو سر في أي ملف أبدًا:
 *   TEST_LOGIN_EMAIL / TEST_LOGIN_PASSWORD
 * دون هذين المتغيرين تُسجَّل فحوص الدخول وما يعتمد عليها BLOCKED مع السبب
 * «no test credentials provided via env» ويستمر السكربت.
 *
 * المخرج: artifacts/acceptance-core-functions.json (يُعاد توليده كل تشغيل).
 * يتبع هذا السكربت نمط سكربتات تدقيق التوافق (scripts/audit-lib.mjs):
 * خادم إنتاج على منفذ مميز، وتقرير JSON في artifacts/.
 */
import fs from "fs";
import { launchBrowser, startProdServer, stopServer } from "./audit-lib.mjs";

const PORT = 3098;
const BASE = `http://127.0.0.1:${PORT}`;
const BASE_COMMIT = "0b08cb4";
const OUT_PATH = "artifacts/acceptance-core-functions.json";

const UNAVAILABLE_REASON = `لا يوجد مسار/واجهة في الفرع الرئيسي عند الالتزام ${BASE_COMMIT}`;
const NO_CREDS_REASON = "no test credentials provided via env";

// الوظائف الأساسية الثماني (المهمة §3.1) مع الأسطح المتوقعة لكل منها.
const FUNCTIONS = [
  {
    id: "student-registration",
    nameAr: "تسجيل طالب",
    taskRef: "3.1 — تسجيل طالب",
    pageRoutes: ["/students"],
    apiRoutes: ["/api/students"],
    // أسطح قريبة لكنها ليست تسجيلًا: لوحة الطالب للعرض فقط وواجهة بياناتها.
    // تُفحص كمعلومة فقط ولا تغيّر حالة الوظيفة (الحسم لمسارات التسجيل أعلاه).
    related: [
      {
        kind: "page",
        route: "/student",
        noteAr: "لوحة الطالب للعرض فقط — ليست واجهة تسجيل",
      },
      {
        kind: "api",
        route: "/api/student/dashboard",
        noteAr: "بيانات لوحة الطالب — تتطلب رمز دخول",
      },
    ],
  },
  {
    id: "schedules-lectures",
    nameAr: "إدارة الجداول والمحاضرات",
    taskRef: "3.1 — إدارة الجداول والمحاضرات",
    pageRoutes: ["/schedules", "/lectures"],
    apiRoutes: ["/api/schedules", "/api/lectures"],
  },
  {
    id: "attendance",
    nameAr: "تسجيل الحضور",
    taskRef: "3.1 — تسجيل الحضور",
    pageRoutes: ["/attendance"],
    apiRoutes: ["/api/attendance"],
  },
  {
    id: "exams-grades",
    nameAr: "إنشاء اختبار وإدخال نتيجة",
    taskRef: "3.1 — إنشاء اختبار وإدخال نتيجة",
    pageRoutes: ["/exams", "/grades"],
    apiRoutes: ["/api/exams", "/api/grades"],
  },
  {
    id: "polls",
    nameAr: "فتح تصويت والمشاركة فيه",
    taskRef: "3.1 — فتح تصويت والمشاركة فيه",
    pageRoutes: ["/polls"],
    apiRoutes: ["/api/polls"],
  },
  {
    id: "requests",
    nameAr: "تقديم طلب واعتماده",
    taskRef: "3.1 — تقديم طلب واعتماده",
    pageRoutes: ["/requests"],
    apiRoutes: ["/api/requests"],
  },
  {
    id: "reports",
    nameAr: "إصدار تقرير",
    taskRef: "3.1 — إصدار تقرير",
    pageRoutes: ["/reports"],
    apiRoutes: ["/api/reports"],
  },
  {
    id: "notifications",
    nameAr: "وصول إشعار",
    taskRef: "3.1 — وصول إشعار",
    pageRoutes: ["/notifications"],
    apiRoutes: ["/api/notifications"],
  },
];

function firstLine(err) {
  return String(err?.message || err).split("\n")[0];
}

async function probe(url, method = "GET") {
  try {
    const res = await fetch(url, { method });
    return { url, method, httpStatus: res.status, error: null };
  } catch (err) {
    return { url, method, httpStatus: null, error: firstLine(err) };
  }
}

function classifyProbe(p) {
  if (p.error) {
    return { status: "ERROR", reasonAr: `تعذّر الوصول — ${p.error}` };
  }
  if (p.httpStatus === 404) {
    return { status: "UNAVAILABLE", reasonAr: UNAVAILABLE_REASON };
  }
  if (p.httpStatus === 200) {
    return {
      status: "PRESENT_UNTESTED",
      reasonAr: "المسار يرد 200 لكن لم يُنفَّذ سيناريو كامل له في هذه الجولة",
    };
  }
  return {
    status: "OTHER",
    reasonAr: `رد غير متوقع — HTTP ${p.httpStatus}`,
  };
}

function reproductionFor(probes) {
  const lines = [
    "شغّل بناء الإنتاج ثم السكربت: npm run build && node scripts/acceptance-core-functions.mjs (الخادم على المنفذ 3098).",
  ];
  for (const p of probes) {
    lines.push(`${p.method} ${p.url} ← المرصود HTTP ${p.httpStatus ?? "تعذّر الوصول"}.`);
  }
  return lines;
}

function countBy(rows, key) {
  const out = {};
  for (const r of rows) {
    out[r[key]] = (out[r[key]] || 0) + 1;
  }
  return out;
}

console.log("1/5 Starting production server...");
const { srv } = await startProdServer(PORT);

const prerequisites = [];
const functions = [];
let loginOk = false;
let loginToken = null;

try {
  console.log("2/5 Checking prerequisites (home, health)...");
  const home = await probe(`${BASE}/`);
  prerequisites.push({
    id: "home",
    nameAr: "الصفحة الرئيسة (/)",
    checkAr: "GET / يعيد 200",
    status: home.httpStatus === 200 ? "PASS" : "FAIL",
    httpStatus: home.httpStatus,
    reasonAr:
      home.httpStatus === 200
        ? "الصفحة ترد 200"
        : `المرصود HTTP ${home.httpStatus ?? "تعذّر الوصول"} بدل 200`,
    reproduction: reproductionFor([home]),
  });

  const health = await probe(`${BASE}/api/health`);
  prerequisites.push({
    id: "health",
    nameAr: "فحص الصحة (/api/health)",
    checkAr: "GET /api/health يعيد 200",
    status: health.httpStatus === 200 ? "PASS" : "FAIL",
    httpStatus: health.httpStatus,
    reasonAr:
      health.httpStatus === 200
        ? "الواجهة ترد 200"
        : `المرصود HTTP ${health.httpStatus ?? "تعذّر الوصول"} بدل 200`,
    reproduction: reproductionFor([health]),
  });

  console.log("3/5 Checking login flow (env-gated)...");
  const email = process.env.TEST_LOGIN_EMAIL;
  const password = process.env.TEST_LOGIN_PASSWORD;
  const hasCreds = Boolean(email && password);

  if (!hasCreds) {
    for (const row of [
      {
        id: "login",
        nameAr: "تسجيل الدخول (/login)",
        checkAr: "دخول فعلي ببيانات اعتماد اختبار ثم توجيه إلى /dashboard",
      },
      {
        id: "dashboard",
        nameAr: "لوحة التحكم بعد الدخول (/dashboard)",
        checkAr: "GET /dashboard بعد دخول ناجح يعيد 200",
      },
      {
        id: "logout",
        nameAr: "تسجيل الخروج (POST /api/auth/logout)",
        checkAr: "إلغاء الجلسة بالرمز الصادر يعيد 200",
      },
    ]) {
      prerequisites.push({
        ...row,
        status: "BLOCKED",
        httpStatus: null,
        reasonAr: row.id === "login" ? NO_CREDS_REASON : "يعتمد على دخول ناجح — لا توجد جلسة",
        reproduction: [
          "عيّن بيانات اعتماد اختبار عبر متغيري البيئة فقط: TEST_LOGIN_EMAIL وTEST_LOGIN_PASSWORD (لا تُكتب في أي ملف).",
          "ثم أعد تشغيل السكربت: node scripts/acceptance-core-functions.mjs",
        ],
      });
    }
  } else {
    let browser = null;
    try {
      const opened = await launchBrowser();
      browser = opened.browser;
      const page = await browser.newPage();
      try {
        await page.goto(`${BASE}/login`, {
          waitUntil: "domcontentloaded",
          timeout: 15000,
        });
        await page.fill("#email", email);
        await page.fill("#password", password);
        await page.click('button[type="submit"]');
        try {
          await page.waitForURL("**/dashboard", { timeout: 15000 });
          loginOk = true;
          prerequisites.push({
            id: "login",
            nameAr: "تسجيل الدخول (/login)",
            checkAr: "دخول فعلي ببيانات اعتماد اختبار ثم توجيه إلى /dashboard",
            status: "PASS",
            httpStatus: 200,
            reasonAr: "أُعيد التوجيه إلى /dashboard بعد إرسال النموذج",
            reproduction: [
              "عيّن TEST_LOGIN_EMAIL وTEST_LOGIN_PASSWORD ثم شغّل السكربت.",
              "افتح /login وأرسل النموذج — المرصود: توجيه إلى /dashboard.",
            ],
          });
        } catch {
          const alertText = await page
            .locator('[role="alert"]')
            .first()
            .textContent()
            .catch(() => null);
          prerequisites.push({
            id: "login",
            nameAr: "تسجيل الدخول (/login)",
            checkAr: "دخول فعلي ببيانات اعتماد اختبار ثم توجيه إلى /dashboard",
            status: "FAIL",
            httpStatus: null,
            reasonAr: `بقي على /login (الرابط الحالي ${page.url()})${
              alertText ? ` — رسالة النموذج: ${alertText.trim()}` : ""
            }`,
            reproduction: [
              "عيّن TEST_LOGIN_EMAIL وTEST_LOGIN_PASSWORD ثم شغّل السكربت.",
              "افتح /login وأرسل النموذج — المرصود: بقي على /login دون توجيه.",
            ],
          });
        }

        if (loginOk) {
          const dashResp = await page.goto(`${BASE}/dashboard`, {
            waitUntil: "domcontentloaded",
            timeout: 15000,
          });
          const dashStatus = dashResp ? dashResp.status() : null;
          prerequisites.push({
            id: "dashboard",
            nameAr: "لوحة التحكم بعد الدخول (/dashboard)",
            checkAr: "GET /dashboard بعد دخول ناجح يعيد 200",
            status: dashStatus === 200 ? "PASS" : "FAIL",
            httpStatus: dashStatus,
            reasonAr:
              dashStatus === 200
                ? "لوحة التحكم ترد 200 بعد الدخول"
                : `المرصود HTTP ${dashStatus ?? "لا استجابة"} بدل 200`,
            reproduction: reproductionFor([
              { url: `${BASE}/dashboard`, method: "GET", httpStatus: dashStatus },
            ]),
          });

          loginToken = await page.evaluate(() =>
            window.sessionStorage.getItem("uniaxis.auth.token"),
          );
          if (!loginToken) {
            prerequisites.push({
              id: "logout",
              nameAr: "تسجيل الخروج (POST /api/auth/logout)",
              checkAr: "إلغاء الجلسة بالرمز الصادر يعيد 200",
              status: "FAIL",
              httpStatus: null,
              reasonAr: "لا يوجد رمز جلسة في sessionStorage بعد دخول ناجح",
              reproduction: ["بعد دخول ناجح، اقرأ sessionStorage — المرصود: لا رمز محفوظ."],
            });
          } else {
            let logoutStatus = null;
            let logoutError = null;
            try {
              const res = await fetch(`${BASE}/api/auth/logout`, {
                method: "POST",
                headers: { Authorization: `Bearer ${loginToken}` },
              });
              logoutStatus = res.status;
            } catch (err) {
              logoutError = firstLine(err);
            }
            prerequisites.push({
              id: "logout",
              nameAr: "تسجيل الخروج (POST /api/auth/logout)",
              checkAr: "إلغاء الجلسة بالرمز الصادر يعيد 200",
              status: logoutError ? "ERROR" : logoutStatus === 200 ? "PASS" : "FAIL",
              httpStatus: logoutStatus,
              reasonAr: logoutError
                ? `تعذّر الوصول — ${logoutError}`
                : logoutStatus === 200
                  ? "أُلغيت الجلسة وعاد 200"
                  : `المرصود HTTP ${logoutStatus} بدل 200`,
              reproduction: ["بعد دخول ناجح: POST /api/auth/logout برأس Bearer بالرمز الصادر."],
            });
          }
        } else {
          for (const row of [
            {
              id: "dashboard",
              nameAr: "لوحة التحكم بعد الدخول (/dashboard)",
              checkAr: "GET /dashboard بعد دخول ناجح يعيد 200",
            },
            {
              id: "logout",
              nameAr: "تسجيل الخروج (POST /api/auth/logout)",
              checkAr: "إلغاء الجلسة بالرمز الصادر يعيد 200",
            },
          ]) {
            prerequisites.push({
              ...row,
              status: "BLOCKED",
              httpStatus: null,
              reasonAr: "يعتمد على دخول ناجح — فشل الدخول في هذه الجولة",
              reproduction: ["أصلح سبب فشل الدخول أولًا ثم أعد تشغيل السكربت."],
            });
          }
        }
      } finally {
        await page.close().catch(() => {});
      }
    } catch (err) {
      for (const row of [
        {
          id: "login",
          nameAr: "تسجيل الدخول (/login)",
          checkAr: "دخول فعلي ببيانات اعتماد اختبار ثم توجيه إلى /dashboard",
        },
        {
          id: "dashboard",
          nameAr: "لوحة التحكم بعد الدخول (/dashboard)",
          checkAr: "GET /dashboard بعد دخول ناجح يعيد 200",
        },
        {
          id: "logout",
          nameAr: "تسجيل الخروج (POST /api/auth/logout)",
          checkAr: "إلغاء الجلسة بالرمز الصادر يعيد 200",
        },
      ]) {
        prerequisites.push({
          ...row,
          status: "ERROR",
          httpStatus: null,
          reasonAr: `تعذّر تنفيذ فحوص الدخول — ${firstLine(err)}`,
          reproduction: [
            "راجع رسالة الخطأ أعلاه؛ وإن كان السبب المتصفح فثبّت Chrome/Edge أو عيّن PLAYWRIGHT_CHROMIUM_PATH، ثم أعد تشغيل السكربت.",
          ],
        });
      }
    } finally {
      if (browser) await browser.close().catch(() => {});
    }
  }

  console.log("4/5 Probing the 8 core functions...");
  for (const fn of FUNCTIONS) {
    const probes = [];
    for (const route of fn.pageRoutes) {
      const p = await probe(`${BASE}${route}`);
      probes.push({ kind: "page", route, ...p, ...classifyProbe(p) });
    }
    for (const route of fn.apiRoutes) {
      const p = await probe(`${BASE}${route}`);
      probes.push({ kind: "api", route, ...p, ...classifyProbe(p) });
    }
    // أسطح قريبة (معلومة فقط): لا تدخل في حساب حالة الوظيفة.
    const related = [];
    for (const rel of fn.related || []) {
      const p = await probe(`${BASE}${rel.route}`);
      let status;
      let reasonAr;
      if (p.error) {
        status = "ERROR";
        reasonAr = `تعذّر الوصول — ${p.error}`;
      } else if (rel.kind === "api" && p.httpStatus === 401) {
        status = "PRESENT_TOKEN_GATED";
        reasonAr = "الواجهة موجودة وتتطلب رمز دخول (401 دون رمز)";
      } else if (p.httpStatus === 200) {
        status = "PRESENT_UNTESTED";
        reasonAr = "المسار موجود ويرد 200 لكنه ليس واجهة تسجيل";
      } else if (p.httpStatus === 404) {
        status = "UNAVAILABLE";
        reasonAr = UNAVAILABLE_REASON;
      } else {
        status = "OTHER";
        reasonAr = `رد غير متوقع — HTTP ${p.httpStatus}`;
      }
      related.push({
        kind: rel.kind,
        route: rel.route,
        noteAr: rel.noteAr,
        ...p,
        status,
        reasonAr,
      });
    }
    const statuses = probes.map((p) => p.status);
    let fnStatus;
    let fnReason;
    if (statuses.every((s) => s === "UNAVAILABLE")) {
      fnStatus = "UNAVAILABLE";
      fnReason =
        fn.related && fn.related.length > 0
          ? "لا توجد واجهة تسجيل؛ توجد لوحة طالب للعرض فقط (/student) ببيانات من /api/student/dashboard (تتطلب رمز دخول)"
          : UNAVAILABLE_REASON;
    } else if (statuses.includes("PRESENT_UNTESTED")) {
      fnStatus = "PRESENT_UNTESTED";
      fnReason = "المسار موجود ويرد 200 لكن لم يُنفَّذ سيناريو كامل له في هذه الجولة";
    } else {
      fnStatus = "OTHER";
      fnReason = `نتائج مختلطة/غير متوقعة: ${statuses.join(", ")}`;
    }
    functions.push({
      id: fn.id,
      nameAr: fn.nameAr,
      taskRef: fn.taskRef,
      status: fnStatus,
      reasonAr: fnReason,
      probes,
      related,
      reproduction: reproductionFor([...probes, ...related]),
    });
  }

  console.log("5/5 Writing report...");
  fs.mkdirSync("artifacts", { recursive: true });
  const report = {
    executedAt: new Date().toISOString(),
    command: "node scripts/acceptance-core-functions.mjs",
    baseCommit: BASE_COMMIT,
    baseUrl: BASE,
    environmentAr:
      "بناء إنتاج محلي (next start) على 127.0.0.1:3098 — ليس رابط الإنتاج المنشور (غير متوفر في المستودع)",
    credentialsProvided: hasCreds,
    rulesAr:
      "قواعد المدير المؤقتة 14 ديسمبر 2026: لا نجاح دون تجربة فعلية؛ ولا نتائج مخترعة؛ وما لا يمكن الوصول إليه أو لم يُنفَّذ يُوثَّق «غير متاح/محجوب» مع السبب وخطوات إعادة الإنتاج؛ ولا إصلاح ضمن هذه المهمة؛ وبيانات اختبار فقط.",
    prerequisites,
    functions,
    summary: {
      prerequisites: countBy(prerequisites, "status"),
      functions: countBy(functions, "status"),
      totalFunctions: FUNCTIONS.length,
    },
    testData: {
      createdAr: "لا — لا توجد وظيفة تُنشئ بها بيانات اختبار",
      cleanupAr:
        "لا يلزم تنظيف بعد الجولة إلا تسجيل الخروج، وينفذه السكربت نفسه عند نجاح الدخول (يلغي الجلسة).",
    },
  };
  fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2) + "\n", "utf8");

  const prereqCounts = report.summary.prerequisites;
  const fnCounts = report.summary.functions;
  console.log(
    `=== ACCEPTANCE DONE! prerequisites: ${JSON.stringify(prereqCounts)}, functions: ${JSON.stringify(fnCounts)} — report: ${OUT_PATH} ===`,
  );
} finally {
  stopServer(srv);
}

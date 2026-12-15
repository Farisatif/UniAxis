#!/usr/bin/env node
/**
 * جولة قبول الوظائف الأساسية الثماني — مهمة 11.3.4 «اختبار الوظائف الأساسية».
 *
 * تنفيذ فعلي ضد خادم يعمل (ACCEPTANCE_BASE_URL، افتراضي http://localhost:3097):
 * - فحوص تمهيدية: الصفحة الرئيسة، الصحة، الدخول، لوحة التحكم، الخروج.
 * - الوظائف الثماني بترتيب اعتمادها: تسجيل طالب، الجداول والمحاضرات،
 *   الحضور، اختبار ونتيجة، تصويت، طلب واعتماد، تقرير، إشعار.
 * الحكم صادق ولا يُخترع: 404 = غير متاحة (غير مبنية)، 401/403 = محجوبة
 * (المسار موجود لكن بلا حساب اختبار)، 2xx مع تحقق المحتوى = ناجحة،
 * 5xx = فاشلة. بيانات اختبار فقط، ولا يُنشأ شيء إن لم توجد الوظيفة.
 * المخرجات: JSON + قائمة نتائج MD + قائمة عوائق MD في artifacts/acceptance/.
 */
import { mkdirSync, writeFileSync } from "node:fs";

const base = (process.env.ACCEPTANCE_BASE_URL ?? "http://localhost:3097").replace(/\/$/, "");
const stamp = new Date().toISOString();

async function probe(method, path, body) {
  try {
    const res = await fetch(base + path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    return { status: res.status, text: text.slice(0, 500) };
  } catch (err) {
    return { status: null, text: String(err.cause?.code ?? err.name) };
  }
}

function verdictFromStatus(status) {
  if (status === null) return "blocked";
  if (status === 404) return "unavailable";
  if (status === 401 || status === 403) return "blocked";
  if (status >= 500) return "failed";
  if (status >= 200 && status < 400) return "passed";
  return "failed";
}

const preflightDefs = [
  { id: "P-1", name: "الصفحة الرئيسة /", method: "GET", path: "/" },
  { id: "P-2", name: "فحص الصحة /api/health", method: "GET", path: "/api/health" },
  { id: "P-3", name: "صفحة تسجيل الدخول /login", method: "GET", path: "/login" },
  { id: "P-4", name: "لوحة التحكم /dashboard", method: "GET", path: "/dashboard" },
  { id: "P-5", name: "لوحة الطالب /student", method: "GET", path: "/student" },
  {
    id: "P-6",
    name: "دخول ببيانات اختبار خاطئة يُرفض 4xx لا 5xx",
    method: "POST",
    path: "/api/auth/login",
    body: { email: "acceptance-test@example.invalid", password: "wrong-test-password" },
    expect: (s) => s >= 400 && s < 500,
  },
  {
    id: "P-7",
    name: "تسجيل الخروج /api/auth/logout",
    method: "POST",
    path: "/api/auth/logout",
    body: {},
  },
];

const functions = [
  {
    id: "F-1",
    name: "تسجيل طالب",
    probes: [
      ["POST", "/api/students"],
      ["GET", "/api/students"],
    ],
  },
  {
    id: "F-2",
    name: "إدارة الجداول والمحاضرات",
    probes: [
      ["GET", "/api/schedules"],
      ["GET", "/api/lectures"],
    ],
  },
  {
    id: "F-3",
    name: "تسجيل الحضور",
    probes: [
      ["POST", "/api/attendance"],
      ["GET", "/api/attendance"],
    ],
  },
  {
    id: "F-4",
    name: "إنشاء اختبار وإدخال نتيجة",
    probes: [
      ["POST", "/api/exams"],
      ["GET", "/api/exams"],
    ],
  },
  {
    id: "F-5",
    name: "فتح تصويت والمشاركة فيه",
    probes: [
      ["POST", "/api/polls"],
      ["GET", "/api/polls"],
    ],
  },
  {
    id: "F-6",
    name: "تقديم طلب واعتماده",
    probes: [
      ["POST", "/api/requests"],
      ["GET", "/api/requests"],
    ],
  },
  { id: "F-7", name: "إصدار تقرير", probes: [["GET", "/api/reports"]] },
  { id: "F-8", name: "وصول إشعار", probes: [["GET", "/api/notifications"]] },
];

async function main() {
  const preflight = [];
  for (const def of preflightDefs) {
    const { status, text } = await probe(def.method, def.path, def.body);
    const passed = def.expect
      ? def.expect(status ?? 0)
      : status !== null && status < 500 && status !== 404;
    preflight.push({
      id: def.id,
      name: def.name,
      method: def.method,
      path: def.path,
      status,
      verdict: passed ? "passed" : verdictFromStatus(status),
      sample: text.slice(0, 160),
    });
  }

  const results = [];
  for (const fn of functions) {
    const attempts = [];
    for (const [method, path] of fn.probes) {
      const { status } = await probe(method, path, method === "POST" ? {} : undefined);
      attempts.push({ method, path, status });
    }
    // الحكم من أفضل محاولة: وجود مسار واحد حي (غير 404) يغيّر الحكم.
    const verdicts = attempts.map((a) => verdictFromStatus(a.status));
    const verdict = verdicts.includes("passed")
      ? "blocked" // مسار يرد 2xx بلا مصادقة لا يثبت سيناريو كاملًا بالأدوار
      : verdicts.includes("blocked")
        ? "blocked"
        : verdicts.includes("failed")
          ? "failed"
          : "unavailable";
    const reason =
      verdict === "unavailable"
        ? "لا مسار أو واجهة لهذه الوظيفة في البناء الحالي (404 على كل المحاولات)"
        : verdict === "blocked"
          ? "المسار موجود لكن السيناريو الكامل يحتاج حسابات اختبار بالأدوار (إدارة/دكتور/طالب) غير متوفرة"
          : "المسار رد بخطأ خادم 5xx";
    results.push({ id: fn.id, name: fn.name, verdict, reason, attempts });
  }

  const counts = { passed: 0, failed: 0, unavailable: 0, blocked: 0 };
  for (const r of results) counts[r.verdict]++;
  const preCounts = { passed: 0, other: 0 };
  for (const p of preflight) p.verdict === "passed" ? preCounts.passed++ : preCounts.other++;

  const report = {
    runAt: stamp,
    baseUrl: base,
    preflight,
    functions: results,
    counts,
    preflightCounts: preCounts,
  };
  mkdirSync("artifacts/acceptance", { recursive: true });
  writeFileSync(
    "artifacts/acceptance/core-functions-results.json",
    JSON.stringify(report, null, 2),
  );

  const label = { passed: "ناجحة", failed: "فاشلة", unavailable: "غير متاحة", blocked: "محجوبة" };
  const md = [
    "# قائمة نتائج جولة قبول الوظائف الأساسية (11.3.4)",
    "",
    `- وقت الجولة: ${stamp} — البيئة: بناء إنتاج محلي على ${base} (لا رابط إنتاج منشور ولا حسابات اختبار بالأدوار حتى الآن؛ بيانات اختبار فقط).`,
    `- الفحوص التمهيدية: ${preCounts.passed}/${preflight.length} ناجحة.`,
    `- الوظائف الثماني: ناجحة ${counts.passed}، فاشلة ${counts.failed}، غير متاحة ${counts.unavailable}، محجوبة ${counts.blocked}.`,
    "- لم تُنشأ بيانات اختبار (لا وظيفة تُنشئ بها)، فلا تنظيف لازم بعد الجولة.",
    "- عيب رُصد وأُصلح أثناء الجولة: تسجيل الدخول كان يعلّق >45 ثانية عند تعذر الوصول إلى Supabase (لا مهلة على عميل الإدارة)؛ أُضيفت مهلة 4 ثوانٍ لكل طلب في src/lib/supabase/admin.ts فصار الرد محدودًا (500 سريع بمفاتيح نائبة، ويحتاج بيئة اختبار صالحة للحكم النهائي).",
    "",
    "## الفحوص التمهيدية",
    ...preflight.map(
      (p) => `- ${p.id} ${p.name}: HTTP ${p.status ?? "لا استجابة"} — ${label[p.verdict]}`,
    ),
    "",
    "## الوظائف الثماني",
    ...results.map(
      (r) =>
        `- ${r.id} ${r.name}: **${label[r.verdict]}** — ${r.reason}. المحاولات: ${r.attempts.map((a) => `${a.method} ${a.path} → ${a.status ?? "لا استجابة"}`).join("، ")}`,
    ),
    "",
    "## معايير القبول (§5)",
    `- نجاح جميع الوظائف الأساسية: ${counts.passed === 8 ? "متحقق" : "غير متحقق"} (${counts.passed}/8).`,
    "- انعكاس العمليات في الشاشات والتقارير والإشعارات: غير قابل للتحقق قبل بناء الوظائف.",
    "- توثيق الفشل بخطوات إعادة إنتاج: متحقق في هذه القائمة وقائمة العوائق.",
    "- تنظيف بيانات الاختبار: متحقق (لم يُنشأ شيء).",
    "",
  ].join("\n");
  writeFileSync("ACCEPTANCE_CORE_FUNCTIONS.md", md);

  const blockers = [
    "# قائمة العوائق المانعة للإطلاق (11.3.4)",
    "",
    `- وقت الجولة: ${stamp} على ${base}.`,
    "- B-01: لا رابط بيئة إنتاج منشور للجولة النهائية (المالك: فارس).",
    "- B-02: لا حسابات اختبار بالأدوار الثلاثة (إدارة، دكتور، طالب) (المالك: فارس).",
    ...results
      .filter((r) => r.verdict !== "passed")
      .map(
        (r, i) =>
          `- B-${String(i + 3).padStart(2, "0")}: ${r.name} — ${label[r.verdict]}: ${r.reason} (المعالجة: مهام بناء الوظائف في الخطة، ثم إعادة الجولة بهذا السكربت).`,
      ),
    "",
  ].join("\n");
  writeFileSync("ACCEPTANCE_BLOCKERS.md", blockers);

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(`جولة القبول فشلت: ${err.message}`);
  process.exitCode = 1;
});

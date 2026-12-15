#!/usr/bin/env node
/**
 * مراقب أخطاء UniAxis — مهمة «مراقبة الأخطاء» §3.1–3.4.
 *
 * مصادر المراقبة: خادم الويب والخدمات الخلفية وقاعدة البيانات عبر
 * فحوص HTTP (افتراضيًا /api/health)، وسجلات التطبيق (JSON من
 * error-logger) عبر MONITOR_LOG_FILES، وموارد المضيف (قرص/ذاكرة).
 * التنبيهات: webhook اختياري MONITOR_WEBHOOK_URL (قناة مسؤول التشغيل)؛
 * بلا webhook تُطبع التنبيهات وتُسجَّل فقط — لا ادعاء وصول.
 * السجل: قيود JSONL في MONITOR_REGISTER (افتراضي artifacts/monitoring/error-register.jsonl).
 *
 * الاستخدام:
 *   node scripts/monitoring/error-monitor.mjs [--self-test-alert]
 * البيئة:
 *   MONITOR_TARGETS="web=http://localhost:3000/api/health,db=https://<ref>.supabase.co/auth/v1/health"
 *   MONITOR_LOG_FILES="/var/log/uniaxis/app.log"
 *   MONITOR_WEBHOOK_URL="https://…"  MONITOR_DISK_THRESHOLD=85  MONITOR_MEM_THRESHOLD=90
 *   MONITOR_REPEAT_THRESHOLD=5  MONITOR_REPEAT_WINDOW_MIN=10
 * رمز الخروج: 0 سليم، 2 توجد تنبيهات حرجة، 1 خطأ تشغيل المراقب نفسه.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, statfsSync } from "node:fs";
import { freemem, totalmem } from "node:os";
import { dirname } from "node:path";
import {
  adenTimestamp,
  buildDailySummary,
  buildRegisterEntry,
  classifyError,
  evaluateResource,
  findRepeatedPatterns,
  parseLogLine,
} from "./monitor-core.mjs";

const env = process.env;
const registerPath = env.MONITOR_REGISTER ?? "artifacts/monitoring/error-register.jsonl";
const webhookUrl = env.MONITOR_WEBHOOK_URL ?? "";
const repeatThreshold = Number(env.MONITOR_REPEAT_THRESHOLD ?? 5);
const repeatWindow = Number(env.MONITOR_REPEAT_WINDOW_MIN ?? 10);

function parseTargets(raw) {
  const fallback = "web=http://localhost:3000/api/health";
  return (raw?.trim() ? raw : fallback)
    .split(",")
    .map((part) => {
      const eq = part.indexOf("=");
      return eq > 0
        ? { name: part.slice(0, eq).trim(), url: part.slice(eq + 1).trim() }
        : { name: "target", url: part.trim() };
    })
    .filter((t) => t.url);
}

async function checkTarget({ name, url }) {
  const started = Date.now();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    const ok = res.status < 500;
    return {
      name,
      url,
      status: res.status,
      ok,
      latencyMs: Date.now() - started,
      ...(ok
        ? {}
        : {
            error: {
              kind: name === "db" ? "database_down" : "service_down",
              unit: name,
              httpStatus: res.status,
              message: `فحص ${name} أعاد HTTP ${res.status}`,
              timestamp: adenTimestamp(),
            },
          }),
    };
  } catch (err) {
    return {
      name,
      url,
      status: null,
      ok: false,
      latencyMs: Date.now() - started,
      error: {
        kind: name === "db" ? "database_down" : "service_down",
        unit: name,
        message: `تعذر الوصول إلى ${name}: ${err.cause?.code ?? err.name}`,
        timestamp: adenTimestamp(),
      },
    };
  }
}

function scanLogFiles() {
  const files = (env.MONITOR_LOG_FILES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const entries = [];
  const scanned = [];
  for (const file of files) {
    if (!existsSync(file)) {
      scanned.push({ file, found: false, errors: 0 });
      continue;
    }
    const lines = readFileSync(file, "utf8").split("\n").slice(-5000);
    let count = 0;
    for (const line of lines) {
      const parsed = parseLogLine(line, file);
      if (parsed) {
        entries.push(parsed);
        count++;
      }
    }
    scanned.push({ file, found: true, errors: count });
  }
  return { entries, scanned };
}

function checkResources() {
  const diskPath = env.MONITOR_DISK_PATH ?? ".";
  let disk = null;
  try {
    const st = statfsSync(diskPath);
    const total = st.blocks * st.bsize;
    const free = st.bavail * st.bsize;
    disk = evaluateResource("disk", total - free, total, Number(env.MONITOR_DISK_THRESHOLD ?? 85));
  } catch {
    disk = null;
  }
  const memory = evaluateResource(
    "memory",
    totalmem() - freemem(),
    totalmem(),
    Number(env.MONITOR_MEM_THRESHOLD ?? 90),
  );
  return [disk, memory].filter(Boolean);
}

async function sendAlert(alert) {
  if (!webhookUrl)
    return { channel: "none", delivered: false, reason: "MONITOR_WEBHOOK_URL غير مضبوط" };
  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(alert),
      signal: AbortSignal.timeout(10_000),
    });
    return {
      channel: "webhook",
      delivered: res.status >= 200 && res.status < 300,
      status: res.status,
    };
  } catch (err) {
    return { channel: "webhook", delivered: false, reason: err.cause?.code ?? err.name };
  }
}

function appendRegister(entries) {
  if (!entries.length) return;
  mkdirSync(dirname(registerPath), { recursive: true });
  appendFileSync(registerPath, entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
}

function readRegister() {
  if (!existsSync(registerPath)) return [];
  return readFileSync(registerPath, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

async function main() {
  const selfTest = process.argv.includes("--self-test-alert");
  const alerts = [];

  if (selfTest) {
    const alert = {
      type: "self_test",
      severity: "minor",
      at: adenTimestamp(),
      message: "تنبيه اختبار من مراقب أخطاء UniAxis — تأكيد وصول قناة مسؤول التشغيل",
    };
    const delivery = await sendAlert(alert);
    console.log(JSON.stringify({ selfTest: true, alert, delivery }, null, 2));
    process.exitCode = delivery.delivered ? 0 : 2;
    return;
  }

  const targets = [];
  for (const target of parseTargets(env.MONITOR_TARGETS)) {
    targets.push(await checkTarget(target));
  }
  const { entries: logEntries, scanned } = scanLogFiles();
  const resources = checkResources();
  const patterns = findRepeatedPatterns(logEntries, {
    threshold: repeatThreshold,
    windowMinutes: repeatWindow,
  });

  const registerEntries = [];
  for (const target of targets) {
    if (!target.ok && target.error) {
      registerEntries.push(
        buildRegisterEntry(target.error, {
          impact: "الخدمة لا تستجيب — يؤثر على عمل المستخدمين",
          treatmentTask: "معالجة مشكلات التشغيل",
        }),
      );
      alerts.push({
        type: "service_down",
        severity: "critical",
        unit: target.name,
        at: adenTimestamp(),
        message: target.error.message,
      });
    }
  }
  for (const pattern of patterns) {
    alerts.push({
      type: "repeated_errors",
      severity: pattern.severity,
      unit: pattern.unit,
      at: adenTimestamp(),
      message: `تكرر خطأ ${pattern.maxInWindow} مرة خلال ${pattern.windowMinutes} دقيقة في ${pattern.unit}: ${pattern.sampleMessage}`,
    });
    registerEntries.push(
      buildRegisterEntry(
        {
          unit: pattern.unit,
          level: "error",
          httpStatus: pattern.severity === "critical" ? 500 : 400,
          message: `نمط متكرر ×${pattern.maxInWindow}: ${pattern.sampleMessage}`,
          timestamp: adenTimestamp(),
        },
        { impact: "نمط خطأ متكرر من وحدة واحدة", treatmentTask: "معالجة مشكلات التشغيل" },
      ),
    );
  }
  for (const resource of resources) {
    if (resource.alert) {
      alerts.push({
        type: "resource_threshold",
        severity: resource.severity,
        unit: resource.name,
        at: adenTimestamp(),
        message: `${resource.name} عند ${resource.percent}% (العتبة ${resource.thresholdPercent}%)`,
      });
      registerEntries.push(
        buildRegisterEntry(
          {
            unit: resource.name,
            level: resource.severity === "critical" ? "error" : "warn",
            message: `استهلاك ${resource.name} ${resource.percent}%`,
            timestamp: adenTimestamp(),
          },
          { impact: "اقتراب نفاد مورد تشغيلي", treatmentTask: "معالجة مشكلات التشغيل" },
        ),
      );
    }
  }
  // أخطاء السجلات الحرجة المفردة تدخل السجل مصنفة حتى بلا نمط متكرر.
  for (const entry of logEntries) {
    if (classifyError(entry) === "critical") {
      registerEntries.push(
        buildRegisterEntry(entry, {
          impact: "خطأ حرج في سجلات التطبيق",
          treatmentTask: "معالجة مشكلات التشغيل",
        }),
      );
    }
  }

  appendRegister(registerEntries);
  const deliveries = [];
  for (const alert of alerts) deliveries.push({ alert: alert.type, ...(await sendAlert(alert)) });

  const summary = buildDailySummary(readRegister());
  const report = {
    checkedAt: adenTimestamp(),
    timezone: "Asia/Aden",
    targets,
    logFiles: scanned,
    logErrorsFound: logEntries.length,
    resources,
    repeatedPatterns: patterns,
    alerts,
    alertDeliveries: deliveries,
    registerPath,
    registerAppended: registerEntries.length,
    dailySummary: {
      date: summary.date,
      total: summary.total,
      bySeverity: summary.bySeverity,
      open: summary.open,
    },
  };
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = alerts.some((a) => a.severity === "critical") ? 2 : 0;
}

main().catch((err) => {
  console.error(`مراقب الأخطاء فشل: ${err.message}`);
  process.exitCode = 1;
});

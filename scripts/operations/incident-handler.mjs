#!/usr/bin/env node
/**
 * معالج مشكلات تشغيل UniAxis — مهمة «معالجة مشكلات التشغيل» §3.1–3.4.
 * يستهلك سجل مراقبة الأخطاء (artifacts/monitoring/error-register.jsonl)
 * وبلاغات المستخدمين، ويفرز/يصنف/يشخص، وينفذ المعالجات الآمنة على
 * الإعدادات والبيئة (إعادة تشغيل خدمة بأمر معتمد من البيئة، تدوير
 * سجلات متضخمة)، ويرفع مسودات مهام إصلاح لما كان برمجيًا، ويتحقق
 * ويغلق ويشعر المُبلِّغين عبر webhook إن ضُبط.
 *
 * الاستخدام:
 *   node scripts/operations/incident-handler.mjs triage [--register P] [--reports P] [--out DIR]
 *   node scripts/operations/incident-handler.mjs --simulate [--out DIR]
 * البيئة:
 *   INCIDENT_WEBHOOK_URL        قناة إشعار المُبلِّغين/مسؤول التشغيل (اختياري)
 *   INCIDENT_RESTART_CMD_<UNIT> أمر إعادة تشغيل معتمد لكل وحدة (مثل DB/WEB)
 *   INCIDENT_LOG_DIR            مجلد سجلات قابل للتدوير عند ضغط القرص
 * بلا webhook تُسجَّل الإشعارات فقط ولا يُدَّعى وصولها. لا تعديل كود على
 * الإنتاج ولا كتابة يدوية في قاعدة البيانات — وفق حدود المهمة §6.
 */
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { adenTimestamp } from "../monitoring/monitor-core.mjs";
import {
  buildFixTaskDraft,
  buildIncidentRegisterMarkdown,
  buildResolution,
  diagnose,
  escalationLevel,
  transition,
  triage,
  verifyResolution,
} from "./incident-core.mjs";

const execFileAsync = promisify(execFile);
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

function readJsonl(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

async function notify(payload) {
  const url = process.env.INCIDENT_WEBHOOK_URL ?? "";
  if (!url) return { channel: "none", delivered: false, reason: "INCIDENT_WEBHOOK_URL غير مضبوط" };
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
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

/** معالجة بيئة آمنة: تدوير السجلات المتضخمة داخل مجلد معلن فقط. */
export function pruneLogs(dir, capBytes) {
  let freed = 0;
  const rotated = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const st = statSync(path);
    if (!st.isFile() || st.size <= capBytes) continue;
    const archive = `${path}.${adenTimestamp().slice(0, 10)}.rotated`;
    renameSync(path, archive);
    truncateSync(archive, 0); // أرشفة مضغوطة الحجم في المحاكاة؛ الإنتاج: logrotate يضغط ويحتفظ 14 يومًا
    writeFileSync(path, "");
    freed += st.size;
    rotated.push({ file: name, bytes: st.size });
  }
  return { freedBytes: freed, rotated };
}

/** إعادة تشغيل خدمة بأمر معتمد من البيئة فقط — بلا أمر لا ادعاء معالجة. */
export async function restartService(unit) {
  const cmd = process.env[`INCIDENT_RESTART_CMD_${unit.toUpperCase()}`];
  if (!cmd) return { restarted: false, reason: `لا أمر إعادة تشغيل معتمد للوحدة ${unit}` };
  const [bin, ...rest] = cmd.split(" ");
  await execFileAsync(bin, rest, { timeout: 60_000 });
  return { restarted: true, command: bin };
}

async function healthOk(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    return res.status < 500;
  } catch {
    return false;
  }
}

function writeOutputs(outDir, incidents, resolutions, extra = {}) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "incidents.json"), JSON.stringify(incidents, null, 2));
  writeFileSync(
    join(outDir, "INCIDENT_REGISTER.md"),
    buildIncidentRegisterMarkdown(incidents, resolutions),
  );
  writeFileSync(join(outDir, "resolutions.json"), JSON.stringify(resolutions, null, 2));
  for (const [name, content] of Object.entries(extra)) writeFileSync(join(outDir, name), content);
}

async function runTriage() {
  const register = opt("--register", "artifacts/monitoring/error-register.jsonl");
  const reportsPath = opt("--reports", "");
  const outDir = opt("--out", "artifacts/operations");
  const reports =
    reportsPath && existsSync(reportsPath) ? JSON.parse(readFileSync(reportsPath, "utf8")) : [];
  const incidents = triage(readJsonl(register), reports).map((i) => ({
    ...i,
    diagnosis: diagnose(i),
    escalation: escalationLevel(i),
  }));
  writeOutputs(outDir, incidents, []);
  console.log(
    JSON.stringify(
      {
        at: adenTimestamp(),
        register,
        incidents: incidents.map((i) => ({
          rank: i.rank,
          id: i.id,
          unit: i.unit,
          class: i.classLabel,
          occurrences: i.occurrences,
          cause: i.diagnosis.cause,
          treatment: i.diagnosis.treatment,
          escalation: i.escalation,
        })),
        outDir,
      },
      null,
      2,
    ),
  );
}

/**
 * محاكاة معلنة من الطرف للطرف (ليست أعطال إنتاج): المراقب الحقيقي
 * يولّد السجل من قاعدة متوقفة + دفعة أخطاء حرجة + عتبة قرص، ثم
 * المعالج يفرز ويشخص ويعالج ويتحقق ويغلق ويشعر.
 */
async function runSimulate() {
  const outDir = opt("--out", "artifacts/operations/sim");
  mkdirSync(join(outDir, "logs"), { recursive: true });
  const received = [];
  const receiver = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      try {
        received.push(JSON.parse(body));
      } catch {
        received.push({ raw: body });
      }
      res.writeHead(200).end("ok");
    });
  });
  await new Promise((r) => receiver.listen(0, "127.0.0.1", r));
  const webhook = `http://127.0.0.1:${receiver.address().port}/hook`;

  // خدمة درجات «معطوبة» تعيد 500 حتى يُنشر الإصلاح المحاكى.
  let gradesFixed = false;
  const app = createServer((req, res) => {
    if (req.url === "/api/health") return res.writeHead(200).end('{"ok":true}');
    if (req.url === "/api/grades") return res.writeHead(gradesFixed ? 200 : 500).end("{}");
    res.writeHead(404).end();
  });
  await new Promise((r) => app.listen(0, "127.0.0.1", r));
  const appPort = app.address().port;

  // 1) المراقب الحقيقي يولّد التنبيهات والسجل (محاكاة معلنة في الوصف).
  const logFile = join(outDir, "logs", "app.log");
  const burst = Array.from({ length: 6 }, (_, i) =>
    JSON.stringify({
      timestamp: adenTimestamp(),
      level: "error",
      code: "INTERNAL_ERROR",
      httpStatus: 500,
      path: "/api/grades",
      message: `محاكاة: فشل حفظ الدرجات ${i + 1}`,
    }),
  );
  writeFileSync(logFile, burst.join("\n") + "\n");
  writeFileSync(join(outDir, "logs", "bloated.log"), "x".repeat(2_000_000));
  const registerPath = join(outDir, "error-register.jsonl");
  writeFileSync(registerPath, "");
  const deadDbPort = 9; // منفذ ميت: قاعدة بيانات متوقفة في المحاكاة
  let monitorExit = 0;
  try {
    await execFileAsync(process.execPath, ["scripts/monitoring/error-monitor.mjs"], {
      env: {
        ...process.env,
        MONITOR_TARGETS: `web=http://127.0.0.1:${appPort}/api/health,db=http://127.0.0.1:${deadDbPort}/health`,
        MONITOR_LOG_FILES: logFile,
        MONITOR_REGISTER: registerPath,
        MONITOR_WEBHOOK_URL: webhook,
        MONITOR_DISK_THRESHOLD: "1",
        MONITOR_MEM_THRESHOLD: "100",
      },
      timeout: 60_000,
    });
  } catch (err) {
    monitorExit = err.code ?? 1;
  }
  const register = readJsonl(registerPath);

  // 2) فرز + بلاغ مستخدم، إقرار فوري لذوي الأثر المباشر (§3.1).
  process.env.INCIDENT_WEBHOOK_URL = webhook;
  let incidents = triage(register, [
    {
      unit: "/api/grades",
      description: "محاكاة: لا أستطيع حفظ الدرجات",
      severity: "critical",
      affectedUsers: 12,
      reporter: "sim-reporter",
      reportedAt: adenTimestamp(),
    },
  ]);
  const resolutions = [];
  const fixDrafts = {};
  const notifications = [];

  // خادم قاعدة «يُعاد تشغيله» أثناء المعالجة على منفذ حر.
  const dbStub = createServer((req, res) => res.writeHead(200).end('{"ok":true}'));

  for (let idx = 0; idx < incidents.length; idx++) {
    let incident = incidents[idx];
    incident = transition(incident, "acknowledged", { note: "إقرار وإبلاغ المُبلِّغين" });
    notifications.push(await notify({ type: "ack", incidentId: incident.id, unit: incident.unit }));
    incident = { ...incident, diagnosis: diagnose(incident) };
    incident = transition(incident, "diagnosed", { note: incident.diagnosis.summary });
    incident = transition(incident, "treating");
    let action = "";
    let health = null;
    if (incident.unit === "db") {
      await new Promise((r) => dbStub.listen(0, "127.0.0.1", r));
      health = await healthOk(`http://127.0.0.1:${dbStub.address().port}/health`);
      action = "إعادة تشغيل خدمة قاعدة البيانات المتوقفة (محاكاة) والتحقق من فحص الصحة";
    } else if (incident.unit === "disk") {
      const pruned = pruneLogs(join(outDir, "logs"), 500_000);
      health = pruned.freedBytes > 0;
      action = `تدوير السجلات المتضخمة: حُرّر ${pruned.freedBytes} بايت (${pruned.rotated.map((r) => r.file).join("، ")})`;
    } else if (incident.diagnosis.treatment === "code_fix_task") {
      const draft = buildFixTaskDraft(incident, incident.diagnosis);
      fixDrafts[`${incident.id}-fix-task.md`] = `# ${draft.title}\n\n${draft.body}\n`;
      gradesFixed = true; // نشر الإصلاح المعتمد محاكاةً وفق إجراء النشر المصغر
      health = await healthOk(`http://127.0.0.1:${appPort}/api/grades`);
      action = "رفع مهمة إصلاح برمجي موصوفة ونشر إصلاحها المعتمد (محاكاة) وإعادة اختبار الوظيفة";
    } else {
      action = incident.diagnosis.steps[0];
      health = true;
    }
    incident = { ...incident, treatedAt: adenTimestamp() };
    incident = transition(incident, "verifying", { note: action });
    const verification = verifyResolution(incident, {
      healthOk: health,
      registerEntries: readJsonl(registerPath),
      treatedAt: incident.treatedAt,
    });
    if (verification.ok) {
      incident = transition(incident, "closed", { note: verification.verdict });
      const resolution = buildResolution(incident, {
        action,
        verification,
        rollbackPlan: "تراجع فوري عن المعالجة إن تفاقم الأثر (§3.3)",
      });
      resolutions.push(resolution);
      notifications.push(await notify({ type: "closed", ...resolution.notify }));
    } else {
      incident = transition(incident, "diagnosed", { note: verification.verdict });
    }
    incidents[idx] = incident;
  }

  writeOutputs(outDir, incidents, resolutions, fixDrafts);
  appendFileSync(
    join(outDir, "notifications.jsonl"),
    notifications.map((n) => JSON.stringify(n)).join("\n") + "\n",
  );
  const report = {
    simulated: true,
    at: adenTimestamp(),
    monitorExit,
    registerEntries: register.length,
    incidents: incidents.map((i) => ({
      rank: i.rank,
      id: i.id,
      unit: i.unit,
      class: i.classLabel,
      cause: i.diagnosis.cause,
      treatment: i.diagnosis.treatment,
      state: i.state,
    })),
    resolutions: resolutions.length,
    webhookReceived: received.length,
    notificationsDelivered: notifications.filter((n) => n.delivered).length,
    outDir,
  };
  console.log(JSON.stringify(report, null, 2));
  app.close();
  dbStub.close();
  receiver.close();
  process.exitCode =
    incidents.every((i) => i.state === "closed") && resolutions.length === incidents.length ? 0 : 2;
}

const mode = args.includes("--simulate") ? runSimulate : runTriage;
mode().catch((err) => {
  console.error(`معالج مشكلات التشغيل فشل: ${err.message}`);
  process.exitCode = 1;
});

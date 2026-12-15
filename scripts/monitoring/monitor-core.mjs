/**
 * نواة مراقبة أخطاء UniAxis (مهمة «مراقبة الأخطاء»).
 * منطق نقي قابل للاختبار: تصنيف الأخطاء، كشف الأنماط المتكررة،
 * عتبات الموارد، وبناء سجل الأخطاء والملخص اليومي.
 * لا أسرار هنا: قناة التنبيه تأتي من البيئة في طبقة CLI.
 */

export const SEVERITIES = ["critical", "medium", "minor"];

/** توقيت الجامعة (Asia/Aden) بصيغة ISO مع الإزاحة، لتسهيل التتبع. */
export function adenTimestamp(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Aden",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}+03:00`;
}

/**
 * تصنيف خطأ واحد: حرج يؤثر على العمل، متوسط يؤثر جزئيًا، بسيط تجميلي.
 * - توقف خدمة/قاعدة بيانات أو 5xx أو استثناء غير معالج: حرج.
 * - 4xx متكرر أو تحذير تشغيلي: متوسط.
 * - غير ذلك: بسيط.
 */
export function classifyError(entry) {
  const status = Number(entry.httpStatus ?? entry.status ?? 0);
  const level = String(entry.level ?? "").toLowerCase();
  const code = String(entry.code ?? "").toUpperCase();
  if (
    entry.kind === "service_down" ||
    entry.kind === "database_down" ||
    status >= 500 ||
    code === "INTERNAL_ERROR" ||
    /uncaught|unhandled|fatal/i.test(String(entry.message ?? ""))
  ) {
    return "critical";
  }
  if (level === "error" || level === "warn" || (status >= 400 && status < 500)) {
    return "medium";
  }
  return "minor";
}

/** بصمة نمط الخطأ: الوحدة + الرمز + أول 80 حرفًا من الرسالة بعد تعقيم الأرقام. */
export function errorFingerprint(entry) {
  const unit = entry.unit ?? entry.path ?? "unknown";
  const code = entry.code ?? entry.httpStatus ?? entry.level ?? "unknown";
  const message = String(entry.message ?? "")
    .replace(/\d+/g, "#")
    .slice(0, 80);
  return `${unit}|${code}|${message}`;
}

/**
 * كشف الأنماط المتكررة داخل نافذة زمنية: بصمة تكررت >= threshold
 * خلال windowMinutes تُرفع كتنبيه «أخطاء حرجة متكررة».
 */
export function findRepeatedPatterns(entries, { threshold = 5, windowMinutes = 10 } = {}) {
  const byFingerprint = new Map();
  for (const entry of entries) {
    const fp = errorFingerprint(entry);
    if (!byFingerprint.has(fp)) byFingerprint.set(fp, []);
    byFingerprint.get(fp).push(entry);
  }
  const patterns = [];
  for (const [fingerprint, group] of byFingerprint) {
    const times = group
      .map((e) => Date.parse(e.timestamp))
      .filter((t) => Number.isFinite(t))
      .sort((a, b) => a - b);
    let maxInWindow = 0;
    for (let i = 0; i < times.length; i++) {
      let count = 0;
      for (let j = i; j < times.length; j++) {
        if (times[j] - times[i] <= windowMinutes * 60_000) count++;
        else break;
      }
      maxInWindow = Math.max(maxInWindow, count);
    }
    if (maxInWindow >= threshold) {
      patterns.push({
        fingerprint,
        unit: group[0].unit ?? group[0].path ?? "unknown",
        count: group.length,
        maxInWindow,
        windowMinutes,
        severity: classifyError(group[0]),
        sampleMessage: String(group[0].message ?? "").slice(0, 200),
      });
    }
  }
  return patterns.sort((a, b) => b.maxInWindow - a.maxInWindow);
}

/** تقييم عتبة مورد (قرص/ذاكرة): نسبة الاستخدام مقابل حد التنبيه. */
export function evaluateResource(name, usedBytes, totalBytes, thresholdPercent = 85) {
  const percent = totalBytes > 0 ? (usedBytes / totalBytes) * 100 : 0;
  return {
    name,
    usedBytes,
    totalBytes,
    percent: Math.round(percent * 10) / 10,
    thresholdPercent,
    alert: percent >= thresholdPercent,
    severity: percent >= 95 ? "critical" : percent >= thresholdPercent ? "medium" : "minor",
  };
}

/** تحليل سطر سجل واحد: JSON منظم (مخرجات error-logger) أو نص حر. */
export function parseLogLine(line, unit = "app") {
  const trimmed = line.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === "object" && (parsed.level || parsed.code)) {
      return {
        timestamp: parsed.timestamp ?? adenTimestamp(),
        unit: parsed.path ?? unit,
        level: parsed.level ?? "error",
        code: parsed.code,
        httpStatus: parsed.httpStatus,
        message: parsed.message ?? "",
        requestId: parsed.requestId,
      };
    }
  } catch {
    // سطر نصي حر — يُلتقط فقط إن حمل مؤشر خطأ صريحًا.
  }
  if (/\b(error|exception|fatal|unhandled|uncaught)\b/i.test(trimmed)) {
    return { timestamp: adenTimestamp(), unit, level: "error", message: trimmed.slice(0, 300) };
  }
  return null;
}

/** بناء قيد سجل أخطاء موحد: الوقت، الوحدة، الوصف، الأثر، التصنيف، مهمة المعالجة. */
export function buildRegisterEntry(entry, { impact = "", treatmentTask = null } = {}) {
  return {
    recordedAt: adenTimestamp(),
    occurredAt: entry.timestamp ?? adenTimestamp(),
    unit: entry.unit ?? entry.path ?? "unknown",
    description: String(entry.message ?? "").slice(0, 300),
    impact,
    severity: classifyError(entry),
    fingerprint: errorFingerprint(entry),
    treatmentTask,
    status: "open",
  };
}

/** ملخص يومي من قيود السجل: عدّ حسب التصنيف والوحدة والأنماط المتكررة. */
export function buildDailySummary(entries, { date } = {}) {
  const day = date ?? adenTimestamp().slice(0, 10);
  const todays = entries.filter((e) => String(e.recordedAt ?? "").startsWith(day));
  const bySeverity = { critical: 0, medium: 0, minor: 0 };
  const byUnit = {};
  for (const entry of todays) {
    if (bySeverity[entry.severity] !== undefined) bySeverity[entry.severity]++;
    byUnit[entry.unit] = (byUnit[entry.unit] ?? 0) + 1;
  }
  const patterns = findRepeatedPatterns(
    todays.map((e) => ({
      timestamp: e.occurredAt,
      unit: e.unit,
      message: e.description,
      level: e.severity === "critical" ? "error" : "warn",
    })),
    { threshold: 3, windowMinutes: 60 },
  );
  const open = todays.filter((e) => e.status === "open").length;
  const lines = [
    `# ملخص مراقبة الأخطاء اليومي — ${day} (Asia/Aden)`,
    "",
    `- إجمالي الأخطاء المسجلة: ${todays.length} (حرج ${bySeverity.critical}، متوسط ${bySeverity.medium}، بسيط ${bySeverity.minor})`,
    `- قيود مفتوحة بلا إغلاق: ${open}`,
    `- حالة الاستقرار: ${bySeverity.critical === 0 ? "مستقر — لا أخطاء حرجة" : "غير مستقر — توجد أخطاء حرجة مفتوحة"}`,
    "",
    "## حسب الوحدة",
    ...(Object.keys(byUnit).length
      ? Object.entries(byUnit)
          .sort((a, b) => b[1] - a[1])
          .map(([unit, count]) => `- ${unit}: ${count}`)
      : ["- لا أخطاء مسجلة اليوم."]),
    "",
    "## الأنماط المتكررة",
    ...(patterns.length
      ? patterns.map(
          (p) =>
            `- ${p.unit}: تكرر ${p.maxInWindow} مرة خلال ${p.windowMinutes} دقيقة — ${p.sampleMessage}`,
        )
      : ["- لا أنماط متكررة فوق العتبة."]),
    "",
  ];
  return {
    date: day,
    total: todays.length,
    bySeverity,
    byUnit,
    open,
    patterns,
    markdown: lines.join("\n"),
  };
}

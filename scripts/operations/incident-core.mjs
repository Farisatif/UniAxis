/**
 * نواة معالجة مشكلات التشغيل في UniAxis (مهمة «معالجة مشكلات التشغيل»).
 * منطق نقي قابل للاختبار يستهلك سجل مراقبة الأخطاء (JSONL) وبلاغات
 * المستخدمين: فرز وتصنيف وأولوية (§3.1)، تشخيص سبب (§3.2)، قرار
 * المعالجة: إعدادات/بيئة مباشرة أو مهمة إصلاح برمجي أو تراجع (§3.3)،
 * ودورة حياة حتى التحقق والإغلاق وإشعار المُبلِّغ (§3.4).
 * لا أسرار هنا؛ قنوات الإشعار وأوامر إعادة التشغيل تأتي من البيئة في CLI.
 */
import { adenTimestamp } from "../monitoring/monitor-core.mjs";

/** تصنيف المهمة §3.1 مقابل تصنيف المراقب. */
export const INCIDENT_CLASSES = {
  critical: { key: "blocking", label: "مانعة للعمل", ackMinutes: 15, resolveMinutes: 240 },
  medium: { key: "functional", label: "مؤثرة على وظيفة", ackMinutes: 120, resolveMinutes: 1440 },
  minor: { key: "simple", label: "بسيطة", ackMinutes: 1440, resolveMinutes: 4320 },
};

export const STATES = [
  "new",
  "acknowledged",
  "diagnosed",
  "treating",
  "verifying",
  "closed",
  "rolled_back",
];

/** انتقالات دورة الحياة المسموحة؛ الإغلاق لا يكون إلا بعد التحقق. */
const TRANSITIONS = {
  new: ["acknowledged"],
  acknowledged: ["diagnosed"],
  diagnosed: ["treating"],
  treating: ["verifying", "rolled_back"],
  verifying: ["closed", "diagnosed"],
  rolled_back: ["diagnosed"],
  closed: [],
};

export function transition(incident, next, { at = adenTimestamp(), note = "" } = {}) {
  const allowed = TRANSITIONS[incident.state] ?? [];
  if (!allowed.includes(next)) {
    throw new Error(
      `انتقال غير مسموح: ${incident.state} ← ${next} (المسموح: ${allowed.join("، ") || "لا شيء"})`,
    );
  }
  return {
    ...incident,
    state: next,
    history: [...(incident.history ?? []), { from: incident.state, to: next, at, note }],
    ...(next === "acknowledged" ? { acknowledgedAt: at } : {}),
    ...(next === "closed" ? { closedAt: at } : {}),
  };
}

/** درجة أولوية: التصنيف أولًا، ثم عدد المتأثرين، ثم التكرار. */
export function priorityScore(incident) {
  const base = { critical: 1000, medium: 400, minor: 100 }[incident.severity] ?? 100;
  return (
    base +
    Math.min(incident.affectedUsers ?? 0, 500) +
    Math.min((incident.occurrences ?? 1) * 10, 200)
  );
}

/**
 * §3.1 فرز: دمج قيود سجل المراقب وبلاغات المستخدمين في قائمة واحدة،
 * تجميع المتكرر بالبصمة، وترتيب بالأولوية (الأثر × المتأثرون × التكرار).
 */
export function triage(registerEntries = [], userReports = []) {
  const byKey = new Map();
  const add = (item) => {
    const key = item.fingerprint ?? `${item.unit}|${item.description}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.occurrences += 1;
      existing.affectedUsers = Math.max(existing.affectedUsers, item.affectedUsers ?? 0);
      existing.lastSeenAt = item.occurredAt ?? item.reportedAt ?? existing.lastSeenAt;
      if (item.reporter && !existing.reporters.includes(item.reporter))
        existing.reporters.push(item.reporter);
      return;
    }
    byKey.set(key, { ...item, occurrences: 1, reporters: item.reporter ? [item.reporter] : [] });
  };
  const ordered = [...registerEntries].sort(
    (a, b) =>
      String(a.description ?? "").startsWith("نمط متكرر") -
      String(b.description ?? "").startsWith("نمط متكرر"),
  );
  for (const e of ordered) {
    if (e.status === "closed") continue;
    // قيد «نمط متكرر» يصف نفس مشكلة قيودها المفردة — يُدمج فيها لا يُكرَّر.
    if (String(e.description ?? "").startsWith("نمط متكرر")) {
      const twin = [...byKey.values()].find((i) => i.unit === e.unit);
      if (twin) {
        twin.occurrences += 0;
        twin.pattern = e.description;
        continue;
      }
    }
    add({
      id: `INC-${byKey.size + 1}`,
      source: "error-monitor",
      unit: e.unit ?? "unknown",
      description: e.description ?? "",
      impact: e.impact ?? "",
      severity: e.severity ?? "minor",
      fingerprint: e.fingerprint,
      firstSeenAt: e.occurredAt ?? e.recordedAt,
      lastSeenAt: e.occurredAt ?? e.recordedAt,
      affectedUsers: e.affectedUsers ?? 0,
      state: "new",
      history: [],
    });
  }
  for (const r of userReports) {
    // بلاغ مستخدم عن وحدة فيها مشكلة حرجة مفتوحة يُلحق بها (مُبلِّغ + متأثرون).
    const twin = [...byKey.values()].find((i) => i.unit === r.unit && i.severity === "critical");
    if (twin) {
      twin.affectedUsers = Math.max(twin.affectedUsers, r.affectedUsers ?? 1);
      if (r.reporter && !twin.reporters.includes(r.reporter)) twin.reporters.push(r.reporter);
      twin.sources = [...new Set([...(twin.sources ?? [twin.source]), "user-report"])];
      continue;
    }
    add({
      id: `INC-${byKey.size + 1}`,
      source: "user-report",
      unit: r.unit ?? "unknown",
      description: r.description ?? "",
      impact: r.impact ?? "",
      severity: r.severity ?? "medium",
      fingerprint: r.fingerprint,
      firstSeenAt: r.reportedAt ?? adenTimestamp(),
      lastSeenAt: r.reportedAt ?? adenTimestamp(),
      affectedUsers: r.affectedUsers ?? 1,
      reporter: r.reporter,
      state: "new",
      history: [],
    });
  }
  return [...byKey.values()]
    .map((i) => ({
      ...i,
      class: INCIDENT_CLASSES[i.severity]?.key ?? "simple",
      classLabel: INCIDENT_CLASSES[i.severity]?.label ?? "بسيطة",
      priority: priorityScore(i),
    }))
    .sort((a, b) => b.priority - a.priority)
    .map((i, idx) => ({ ...i, rank: idx + 1 }));
}

/**
 * §3.2 تشخيص: طبيعة السبب (إعدادات بيئة / بيانات / كود / ضغط استخدام)
 * وقرار المعالجة §3.3. مشكلات الكود لا تُصلح على الإنتاج مباشرة —
 * تُرفع مهمة إصلاح؛ الحلول اليدوية في قاعدة البيانات ممنوعة إلا معتمدة.
 */
export function diagnose(incident) {
  const text = `${incident.unit} ${incident.description}`.toLowerCase();
  let cause, treatment, steps;
  if (
    /database_down|تعذر الوصول إلى db|قاعدة البيانات.*(متوقفة|لا تستجيب)|service_down|الخدمة لا تستجيب/.test(
      text,
    ) ||
    (["db", "web"].includes(incident.unit) && /تعذر الوصول|http 5\d\d/.test(text))
  ) {
    cause = "environment";
    treatment = "direct_env_fix";
    steps = [
      "تأكيد التوقف بفحص صحة مستقل وتحديد لحظة البدء من السجل",
      "فحص حالة الخدمة ومتغيرات البيئة وصلاحيات الملفات",
      "إعادة تشغيل الخدمة المتوقفة وفق إجراء التشغيل المعتمد",
      "التحقق من عودة فحص الصحة 200 ومراقبة السجل 15 دقيقة",
    ];
  } else if (/disk|قرص|memory|ذاكرة|استهلاك/.test(text)) {
    cause = "environment";
    treatment = "direct_env_fix";
    steps = [
      "تحديد أكبر مستهلكي المورد (سجلات/نسخ احتياطية/حاويات)",
      "تدوير/ضغط/أرشفة السجلات القديمة وفق سياسة logrotate — بلا حذف بيانات",
      "التحقق من نزول الاستخدام تحت العتبة وإعادة فحص المراقب",
      "إن تكرر: رفع مهمة توسعة/ضبط عتبات بخطة معتمدة",
    ];
  } else if (/permission|صلاحية|env|متغير|config|إعداد/.test(text)) {
    cause = "config";
    treatment = "direct_env_fix";
    steps = [
      "مقارنة الإعداد الحالي بالمطلوب في وثيقة الإعدادات",
      "تصحيح المتغير/الصلاحية وتسجيل القيمة قبل/بعد (بلا أسرار في السجل)",
      "إعادة تشغيل المكوّن المتأثر والتحقق من زوال الخطأ",
    ];
  } else if (/validation|بيانات مدخلة|قيمة غير صالحة|تكرار بيانات/.test(text)) {
    cause = "data";
    treatment = "approved_data_correction";
    steps = [
      "تحديد السجلات المتأثرة ونطاقها دون تعديل يدوي فوري",
      "إعداد تصحيح موثق ومعتمد (سكربت قابل للتراجع) قبل أي كتابة",
      "تنفيذ التصحيح والتحقق من سلامة البيانات المتأثرة",
    ];
  } else if (
    /نمط متكرر|http 5\d\d|internal_error|uncaught|unhandled/.test(text) ||
    incident.severity === "critical"
  ) {
    cause = "code";
    treatment = "code_fix_task";
    steps = [
      "إعادة إنتاج الخطأ وتثبيت خطواته وأثره",
      "رفع مهمة إصلاح برمجي موصوفة بدقة لفريق التطوير (لا تعديل مباشر على الإنتاج)",
      "نشر الإصلاح المعتمد وفق إجراء النشر المصغر ثم إعادة الاختبار",
    ];
  } else {
    cause = "usage_pressure";
    treatment = "monitor_and_plan";
    steps = [
      "مراقبة النمط دورة إضافية وقياس ارتباطه بضغط الاستخدام",
      "إن استمر فوق العتبة: ترحيل بخطة معتمدة (توسعة/تحسين أداء)",
    ];
  }
  return {
    cause,
    treatment,
    steps,
    diagnosedAt: adenTimestamp(),
    summary: `سبب ${{ environment: "بيئة/خدمة متوقفة", config: "إعدادات", data: "بيانات مدخلة", code: "خطأ برمجي", usage_pressure: "ضغط استخدام" }[cause]} — المعالجة: ${{ direct_env_fix: "مباشرة على الإعدادات/البيئة", code_fix_task: "مهمة إصلاح برمجي منفصلة", approved_data_correction: "تصحيح بيانات موثق ومعتمد فقط", monitor_and_plan: "مراقبة وترحيل بخطة معتمدة" }[treatment]}`,
  };
}

/** مسودة مهمة إصلاح برمجي (§3.3/§4.3) لما تجاوز الإعدادات. */
export function buildFixTaskDraft(incident, diagnosis) {
  return {
    title: `إصلاح: ${incident.description.slice(0, 80)} (${incident.unit})`,
    body: [
      `## المشكلة (من سجل مشكلات التشغيل ${incident.id})`,
      `- الوحدة: ${incident.unit} — التصنيف: ${incident.classLabel} — التكرار: ${incident.occurrences}`,
      `- الوصف: ${incident.description}`,
      `- الأثر: ${incident.impact || "غير محدد"}`,
      `- أول ظهور: ${incident.firstSeenAt} — آخر ظهور: ${incident.lastSeenAt}`,
      "",
      "## التشخيص",
      diagnosis.summary,
      ...diagnosis.steps.map((s, i) => `${i + 1}. ${s}`),
      "",
      "## معيار الإغلاق",
      "- إعادة اختبار الوظيفة المتأثرة بعد النشر ومراقبة السجل بلا تكرار.",
    ].join("\n"),
  };
}

/** تصعيد §3.1: تجاوز زمن الإقرار أو الحل حسب التصنيف يرفع المستوى. */
export function escalationLevel(incident, now = new Date()) {
  if (incident.state === "closed") return 0;
  const cls = INCIDENT_CLASSES[incident.severity] ?? INCIDENT_CLASSES.minor;
  const ageMin = (now - Date.parse(incident.firstSeenAt)) / 60_000;
  if (!Number.isFinite(ageMin)) return 0;
  if (ageMin > cls.resolveMinutes) return 2; // تجاوز الحل: مسؤول التشغيل + إدارة المشروع
  if (!incident.acknowledgedAt && ageMin > cls.ackMinutes) return 1; // تجاوز الإقرار
  return 0;
}

/**
 * §3.4 تحقق: زوال المشكلة = فحص صحة ناجح (إن وُجد) + لا تكرار للبصمة
 * في نافذة المراقبة بعد المعالجة. أي تكرار يعيد المشكلة للتشخيص.
 */
export function verifyResolution(
  incident,
  { healthOk = null, registerEntries = [], treatedAt } = {},
) {
  const since = Date.parse(treatedAt ?? incident.treatedAt ?? incident.lastSeenAt);
  const recurrences = registerEntries.filter(
    (e) =>
      e.fingerprint === incident.fingerprint && Date.parse(e.occurredAt ?? e.recordedAt) > since,
  ).length;
  const ok = healthOk !== false && recurrences === 0;
  return {
    ok,
    healthOk,
    recurrences,
    checkedAt: adenTimestamp(),
    verdict: ok
      ? "زالت المشكلة: لا تكرار بعد المعالجة" + (healthOk ? " وفحص الصحة ناجح" : "")
      : `لم تزل: تكرار ${recurrences} بعد المعالجة${healthOk === false ? " وفحص الصحة فاشل" : ""} — تعود للتشخيص`,
  };
}

/** قيد الحل النهائي (§3.4) + حمولة إشعار المُبلِّغين. */
export function buildResolution(incident, { action, verification, rollbackPlan = "" }) {
  return {
    incidentId: incident.id,
    unit: incident.unit,
    classLabel: incident.classLabel,
    cause: incident.diagnosis?.cause ?? null,
    action,
    rollbackPlan,
    verification,
    resolvedAt: adenTimestamp(),
    notify: {
      reporters: incident.reporters ?? [],
      message: `أُغلقت مشكلة «${incident.description.slice(0, 80)}» (${incident.classLabel}) بعد التحقق: ${verification.verdict}.`,
    },
  };
}

/** سجل المشكلات (§4.1/§4.4): قائمة مصنفة مرتبة بالأولوية مع الحالة. */
export function buildIncidentRegisterMarkdown(incidents, resolutions = []) {
  const lines = [
    `# سجل مشكلات التشغيل — ${adenTimestamp().slice(0, 10)} (Asia/Aden)`,
    "",
    "| # | المشكلة | الوحدة | التصنيف | التكرار | المتأثرون | الحالة | المصدر |",
    "|---|---------|--------|---------|---------|-----------|--------|--------|",
    ...incidents.map(
      (i) =>
        `| ${i.rank} | ${i.description.slice(0, 70).replaceAll("|", "/")} | ${i.unit} | ${i.classLabel} | ${i.occurrences} | ${i.affectedUsers} | ${i.state} | ${i.source} |`,
    ),
    "",
    "## الحلول الموثقة",
    ...(resolutions.length
      ? resolutions.map(
          (r) =>
            `- ${r.incidentId} (${r.unit}، ${r.classLabel}): ${r.action} — التحقق: ${r.verification.verdict} — ${r.resolvedAt}`,
        )
      : ["- لا حلول موثقة بعد."]),
    "",
  ];
  return lines.join("\n");
}

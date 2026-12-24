// UniAxis — خدمات التصويت
// مهمة Zeref «خدمات التصويت» — 23 ديسمبر 2026 (حصة عبدالرحمن الوصابي)
// النص الحي الكامل (أُعيد جلبه 23 ديسمبر عصرًا): تصويتات رسمية داخل
// الجامعة، مؤهلون ومرشحون/خيارات، إدلاء بسرية تامة ومنع تكرار، فرز
// وإعلان بشفافية قابلة للتدقيق. طبقة خدمة خادم فقط — لا شاشات.
// مرجع SRS: §1.4.5؛ §3.7.2 FR-084..FR-095؛ BR-006/007/008.
// السرية بنيويًا: سجل المشاركة (من صوّت) منفصل تمامًا عن ورقة الاقتراع
// (ماذا اختار) — لا حقل يربط الهوية بالاختيار، وبلا توقيت دقيق في الورقة.
// النموذج نفسه في supabase/10_voting_model.sql (لم يُشغَّل حيًا بعد).

export const POLL_TYPES = Object.freeze([
  "election", // انتخاب ممثلي الطلاب
  "referendum", // استفتاء إداري
  "exam_schedule", // التصويت على جداول الاختبارات (§3.7.2)
  "survey", // استطلاع (§1.4.5)
]);
// 3.1: نوع التصويت اختيار واحد أو متعدد
export const CHOICE_TYPES = Object.freeze(["single", "multiple"]);
// 3.1: نطاق المؤهلين
export const ELIGIBILITY_SCOPES = Object.freeze([
  "department_students", // طلاب قسم معين
  "all_students", // كل الطلاب
  "faculty", // أعضاء هيئة التدريس
]);
// 3.2: حالات التصويت
export const POLL_STATUSES = Object.freeze([
  "draft", // مسودة
  "open", // مفتوح
  "closed", // مغلق
  "results_announced", // معلن النتائج
  "cancelled", // ملغي
]);

let seq = 0;
const nextId = (prefix) => `${prefix}-${++seq}`;
const fail = (message) => {
  throw new Error(message);
};
function parseDate(value, label) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) fail(`${label} غير صالح`);
  return d;
}

export function createVotingService({ now = () => new Date() } = {}) {
  const polls = new Map();
  const options = new Map();
  const eligible = new Map();
  const participation = new Map();
  const ballots = []; // { pollId, optionId } فقط — بلا هوية
  const auditLog = [];
  const notifications = [];

  const audit = (pollId, event, actor, at, detail = null) =>
    auditLog.push({ pollId, event, actor, at: at.toISOString(), detail });
  const notifyEligible = (poll, kind, at) => {
    for (const voterId of eligible.get(poll.id))
      notifications.push({ pollId: poll.id, voterId, kind, at: at.toISOString() });
  };
  function getPollOrFail(pollId) {
    const poll = polls.get(pollId);
    if (!poll) fail("التصويت غير موجود");
    return poll;
  }
  function publicPoll(poll) {
    return {
      id: poll.id,
      title: poll.title,
      description: poll.description,
      type: poll.type,
      choiceType: poll.choiceType,
      eligibilityScope: poll.eligibilityScope,
      departmentId: poll.departmentId,
      status: poll.status,
      startsAt: poll.startsAt.toISOString(),
      endsAt: poll.endsAt.toISOString(),
      createdBy: poll.createdBy,
      createdAt: poll.createdAt.toISOString(),
      openedAt: poll.openedAt?.toISOString() ?? null,
      closedAt: poll.closedAt?.toISOString() ?? null,
      cancelledAt: poll.cancelledAt?.toISOString() ?? null,
      cancelReason: poll.cancelReason,
      options: [...options.values()]
        .filter((o) => o.pollId === poll.id)
        .map(({ id, label, personId }) => ({ id, label, personId })),
      eligibleCount: eligible.get(poll.id).size,
      participantsCount: participation.get(poll.id).size,
      resultApproved: poll.approvedAt !== null,
      approvedBy: poll.approvedBy,
      approvedAt: poll.approvedAt?.toISOString() ?? null,
    };
  }

  // 3.1 إنشاء التصويت وتعريفه
  function createPoll({
    title,
    description = "",
    type,
    choiceType = "single",
    eligibilityScope = "all_students",
    departmentId = null,
    options: optionInputs,
    eligibleVoterIds,
    startsAt,
    endsAt,
    createdBy,
  } = {}) {
    if (!title?.trim()) fail("عنوان التصويت مطلوب");
    if (!POLL_TYPES.includes(type)) fail("نوع التصويت غير معتمد");
    if (!CHOICE_TYPES.includes(choiceType)) fail("نوع الاختيار يجب أن يكون واحدًا أو متعددًا");
    if (!ELIGIBILITY_SCOPES.includes(eligibilityScope)) fail("نطاق المؤهلين غير معتمد");
    if (eligibilityScope === "department_students" && !String(departmentId ?? "").trim())
      fail("يلزم تحديد القسم لنطاق طلاب قسم معين");
    if (!createdBy?.trim()) fail("الجهة المنشئة مطلوبة");
    const opts = (optionInputs ?? []).map((o) =>
      typeof o === "string"
        ? { label: o.trim(), personId: null, personEligible: true }
        : {
            label: o?.label?.trim(),
            personId: o?.personId ?? null,
            personEligible: o?.personEligible !== false,
          },
    );
    if (opts.length < 2 || opts.some((o) => !o.label))
      fail("يلزم خياران أو مرشحان على الأقل بأسماء غير فارغة");
    if (new Set(opts.map((o) => o.label)).size !== opts.length)
      fail("أسماء الخيارات أو المرشحين مكررة");
    // التحقق من أهلية المرشحين إن كانوا أشخاصًا
    const ineligible = opts.find((o) => o.personId && !o.personEligible);
    if (ineligible) fail(`المرشح «${ineligible.label}» غير مؤهل للترشح`);
    const voters = [
      ...new Set((eligibleVoterIds ?? []).map((v) => String(v).trim()).filter(Boolean)),
    ];
    if (voters.length === 0) fail("يلزم تحديد المؤهلين للتصويت");
    const start = parseDate(startsAt, "موعد بدء التصويت");
    const end = parseDate(endsAt, "موعد انتهاء التصويت");
    if (end <= start) fail("موعد انتهاء التصويت يجب أن يكون بعد موعد بدئه");

    const at = now();
    const poll = {
      id: nextId("poll"),
      title: title.trim(),
      description: description?.trim() ?? "",
      type,
      choiceType,
      eligibilityScope,
      departmentId: eligibilityScope === "department_students" ? String(departmentId).trim() : null,
      status: "draft",
      startsAt: start,
      endsAt: end,
      createdBy: createdBy.trim(),
      createdAt: at,
      openedAt: null,
      closedAt: null,
      cancelledAt: null,
      cancelReason: null,
      approvedBy: null,
      approvedAt: null,
      approvalNote: null,
    };
    polls.set(poll.id, poll);
    for (const o of opts) {
      const option = {
        id: nextId("option"),
        pollId: poll.id,
        label: o.label,
        personId: o.personId,
      };
      options.set(option.id, option);
    }
    eligible.set(poll.id, new Set(voters));
    participation.set(poll.id, new Map());
    audit(poll.id, "created", poll.createdBy, at);
    notifyEligible(poll, "new_poll", at); // FR-094
    return publicPoll(poll);
  }

  // 3.1: منع تعديل تعريف التصويت بعد بدئه إلا بإلغائه وإعادة إنشائه
  function updatePollDefinition(pollId, { title, description, by, at = now() } = {}) {
    const poll = getPollOrFail(pollId);
    if (!by?.trim()) fail("الجهة المعدِّلة مطلوبة");
    const when = parseDate(at, "وقت التعديل");
    if (poll.status !== "draft" || when >= poll.startsAt)
      fail("لا يمكن تعديل تعريف تصويت بدأ؛ ألغه وأعد إنشاءه");
    if (title !== undefined) {
      if (!title?.trim()) fail("عنوان التصويت مطلوب");
      poll.title = title.trim();
    }
    if (description !== undefined) poll.description = description?.trim() ?? "";
    audit(poll.id, "definition_updated", by.trim(), when);
    return publicPoll(poll);
  }

  // 3.2 دورة الحياة
  function openPoll(pollId, { by, at = now() } = {}) {
    const poll = getPollOrFail(pollId);
    if (!by?.trim()) fail("الجهة التي تفتح التصويت مطلوبة");
    if (poll.status !== "draft") fail("لا يمكن فتح تصويت ليس في حالة مسودة");
    poll.status = "open";
    poll.openedAt = parseDate(at, "وقت فتح التصويت");
    audit(poll.id, "opened", by.trim(), poll.openedAt); // FR-092
    return publicPoll(poll);
  }
  function closePoll(pollId, { by, at = now() } = {}) {
    const poll = getPollOrFail(pollId);
    if (!by?.trim()) fail("الجهة التي تغلق التصويت مطلوبة");
    if (poll.status !== "open") fail("لا يمكن إغلاق تصويت ليس مفتوحًا");
    poll.status = "closed";
    poll.closedAt = parseDate(at, "وقت إغلاق التصويت");
    audit(poll.id, "closed", by.trim(), poll.closedAt); // FR-092
    notifyEligible(poll, "poll_ended", poll.closedAt); // FR-094
    return publicPoll(poll);
  }
  // فتح تلقائي عند البداية وإغلاق تلقائي عند النهاية
  function syncLifecycle(pollId, { at = now() } = {}) {
    const poll = getPollOrFail(pollId);
    const when = parseDate(at, "وقت المزامنة");
    if (poll.status === "draft" && when >= poll.startsAt && when <= poll.endsAt)
      openPoll(pollId, { by: "system", at: when });
    else if (poll.status === "open" && when > poll.endsAt)
      closePoll(pollId, { by: "system", at: when });
    return publicPoll(poll);
  }
  // إلغاء تصويت جارٍ بسبب موثق مع الاحتفاظ بسجل العملية
  function cancelPoll(pollId, { by, reason, at = now() } = {}) {
    const poll = getPollOrFail(pollId);
    if (!by?.trim()) fail("الجهة التي تلغي التصويت مطلوبة");
    if (!reason?.trim()) fail("يلزم سبب موثق لإلغاء التصويت");
    if (!["draft", "open"].includes(poll.status))
      fail("لا يمكن إلغاء تصويت مغلق أو معلن النتائج أو ملغي");
    poll.status = "cancelled";
    poll.cancelledAt = parseDate(at, "وقت إلغاء التصويت");
    poll.cancelReason = reason.trim();
    audit(poll.id, "cancelled", by.trim(), poll.cancelledAt, poll.cancelReason);
    return publicPoll(poll);
  }

  // 3.3 الإدلاء وسرّيته
  function castVote(pollId, { voterId, optionId, optionIds, at = now() } = {}) {
    const poll = getPollOrFail(pollId);
    const when = parseDate(at, "وقت التصويت");
    if (["cancelled", "results_announced"].includes(poll.status)) fail("التصويت ليس مفتوحًا");
    if (when < poll.startsAt) fail("لم يبدأ التصويت بعد"); // FR-089/BR-007
    if (when > poll.endsAt) fail("انتهت مهلة التصويت"); // FR-089/BR-007
    syncLifecycle(pollId, { at: when }); // فتح تلقائي عند البداية (3.2)
    if (poll.status !== "open") fail("التصويت ليس مفتوحًا");
    const voter = String(voterId ?? "").trim();
    if (!voter) fail("هوية الناخب مطلوبة");
    if (!eligible.get(poll.id).has(voter)) fail("غير مؤهل للتصويت في هذا التصويت"); // FR-086 — حتى مع رابط مباشر
    if (participation.get(poll.id).has(voter)) fail("لقد صوّتَّ مسبقًا؛ صوت واحد كحد أقصى"); // FR-088/BR-006
    const chosen = [...new Set(optionIds ?? (optionId ? [optionId] : []))];
    if (chosen.length === 0) fail("يلزم اختيار خيار واحد على الأقل");
    if (poll.choiceType === "single" && chosen.length !== 1)
      fail("هذا تصويت اختيار واحد؛ اختر خيارًا واحدًا فقط");
    for (const id of chosen) {
      const option = options.get(id);
      if (!option || option.pollId !== poll.id) fail("الخيار المحدد غير موجود في هذا التصويت");
    }
    participation.get(poll.id).set(voter, when); // واقعة الإدلاء فقط
    for (const id of chosen) ballots.push({ pollId: poll.id, optionId: id });
    return { pollId: poll.id, participated: true, castAt: when.toISOString() };
  }
  const hasVoted = (pollId, voterId) => {
    getPollOrFail(pollId);
    return participation.get(pollId).has(String(voterId ?? "").trim());
  };
  const isEligible = (pollId, voterId) => {
    getPollOrFail(pollId);
    return eligible.get(pollId).has(String(voterId ?? "").trim());
  };

  // 3.4 الفرز والإعلان
  function computeResults(poll) {
    const pollBallots = ballots.filter((b) => b.pollId === poll.id);
    const total = pollBallots.length;
    const tally = [...options.values()]
      .filter((o) => o.pollId === poll.id)
      .map((o) => {
        const votes = pollBallots.filter((b) => b.optionId === o.id).length;
        return {
          optionId: o.id,
          label: o.label,
          votes,
          percentage: total === 0 ? 0 : Math.round((votes / total) * 10000) / 100,
        };
      })
      .sort((a, b) => b.votes - a.votes);
    const top = tally[0]?.votes ?? 0;
    const leaders = tally.filter((t) => t.votes === top && top > 0);
    const eligibleCount = eligible.get(poll.id).size;
    const participantsCount = participation.get(poll.id).size;
    return {
      pollId: poll.id,
      title: poll.title,
      status: poll.status,
      choiceType: poll.choiceType,
      eligibleCount,
      participantsCount,
      totalBallots: total,
      turnoutPercentage:
        eligibleCount === 0 ? 0 : Math.round((participantsCount / eligibleCount) * 10000) / 100,
      tally,
      tied: leaders.length > 1,
      tiedOptionIds: leaders.length > 1 ? leaders.map((t) => t.optionId) : [],
      leadingOptionId: leaders.length === 1 ? leaders[0].optionId : null,
      final: poll.approvedAt !== null,
      approvedBy: poll.approvedBy,
      approvedAt: poll.approvedAt?.toISOString() ?? null,
    };
  }
  // النتائج مخفية أثناء التصويت وتظهر بعد الإغلاق والإعلان المعتمد فقط
  function getResults(pollId) {
    const poll = getPollOrFail(pollId);
    if (poll.status !== "results_announced")
      fail("النتائج مخفية حتى إغلاق التصويت وإعلانها باعتماد رسمي");
    return computeResults(poll);
  }
  // اعتماد النتيجة وإعلانها (BR-008 / FR-093)
  function approveResult(pollId, { approvedBy, note = "", at = now() } = {}) {
    const poll = getPollOrFail(pollId);
    if (!approvedBy?.trim()) fail("الجهة المخولة بالاعتماد مطلوبة");
    if (poll.status === "results_announced") fail("النتيجة معتمدة مسبقًا");
    if (poll.status !== "closed") fail("لا تُعتمد نتيجة تصويت لم يُغلق بعد");
    poll.approvedBy = approvedBy.trim();
    poll.approvedAt = parseDate(at, "وقت الاعتماد");
    poll.approvalNote = note?.trim() || null;
    poll.status = "results_announced";
    audit(poll.id, "result_approved", poll.approvedBy, poll.approvedAt, poll.approvalNote);
    notifyEligible(poll, "result_approved", poll.approvedAt); // FR-094
    return computeResults(poll);
  }
  function getFinalResult(pollId) {
    const poll = getPollOrFail(pollId);
    if (!poll.approvedAt) fail("النتيجة ليست نهائية بعد؛ يلزم اعتماد الجهة المخولة أولًا");
    return computeResults(poll);
  }

  return {
    createPoll,
    updatePollDefinition,
    openPoll,
    closePoll,
    syncLifecycle,
    cancelPoll,
    castVote,
    hasVoted,
    isEligible,
    getPoll: (pollId) => publicPoll(getPollOrFail(pollId)),
    listPolls: () => [...polls.values()].map(publicPoll),
    getResults,
    approveResult,
    getFinalResult,
    getAuditLog: (pollId) => {
      getPollOrFail(pollId);
      return auditLog.filter((e) => e.pollId === pollId).map((e) => ({ ...e }));
    },
    getNotifications: (voterId) =>
      notifications
        .filter((n) => n.voterId === String(voterId ?? "").trim())
        .map((n) => ({ ...n })),
  };
}

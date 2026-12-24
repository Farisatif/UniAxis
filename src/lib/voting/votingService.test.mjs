import { test } from "node:test";
import assert from "node:assert/strict";
import { createVotingService, POLL_TYPES } from "./votingService.mjs";

const START = "2026-12-24T09:00:00+03:00";
const END = "2026-12-24T17:00:00+03:00";
const DURING = "2026-12-24T10:00:00+03:00";

function makePoll(svc, overrides = {}) {
  return svc.createPoll({
    title: "انتخاب ممثل طلاب المستوى الرابع",
    type: "election",
    options: ["مرشح أ", "مرشح ب", "مرشح ج"],
    eligibleVoterIds: ["stu-1", "stu-2", "stu-3", "stu-4"],
    startsAt: START,
    endsAt: END,
    createdBy: "head.it",
    ...overrides,
  });
}

test("إنشاء تصويت رسمي: خيارات ومؤهلون وبدء/انتهاء (FR-085، FR-086)", () => {
  const svc = createVotingService();
  const poll = makePoll(svc);
  assert.equal(poll.status, "draft");
  assert.equal(poll.options.length, 3);
  assert.equal(poll.eligibleCount, 4);
  assert.equal(poll.startsAt, new Date(START).toISOString());
  assert.ok(POLL_TYPES.includes("referendum"));
  assert.ok(POLL_TYPES.includes("exam_schedule"));
});

test("رفض إنشاء ناقص: بلا عنوان/نوع غير معتمد/خيار واحد/بلا مؤهلين/انتهاء قبل البدء", () => {
  const svc = createVotingService();
  assert.throws(() => makePoll(svc, { title: " " }), /عنوان/);
  assert.throws(() => makePoll(svc, { type: "other" }), /نوع/);
  assert.throws(() => makePoll(svc, { options: ["واحد"] }), /خياران/);
  assert.throws(() => makePoll(svc, { options: ["أ", "أ"] }), /مكررة/);
  assert.throws(() => makePoll(svc, { eligibleVoterIds: [] }), /المؤهلين/);
  assert.throws(() => makePoll(svc, { endsAt: START }), /بعد موعد بدئه/);
});

test("فتح وإغلاق مع تسجيل الوقت والجهة (FR-092) ورفض انتقالات غير صالحة", () => {
  const svc = createVotingService();
  const poll = makePoll(svc);
  assert.throws(() => svc.closePoll(poll.id, { by: "head.it" }), /ليس مفتوحًا/);
  const opened = svc.openPoll(poll.id, { by: "head.it", at: START });
  assert.equal(opened.status, "open");
  assert.equal(opened.openedAt, new Date(START).toISOString());
  assert.throws(() => svc.openPoll(poll.id, { by: "head.it" }), /مسودة/);
  const closed = svc.closePoll(poll.id, { by: "head.it", at: END });
  assert.equal(closed.status, "closed");
  assert.equal(closed.closedAt, new Date(END).toISOString());
  const events = svc.getAuditLog(poll.id).map((e) => e.event);
  assert.deepEqual(events, ["created", "opened", "closed"]);
});

test("إدلاء بسرية: الإيصال والمخرجات لا تربط الهوية بالاختيار", () => {
  const svc = createVotingService();
  const poll = makePoll(svc);
  svc.openPoll(poll.id, { by: "head.it", at: START });
  const receipt = svc.castVote(poll.id, {
    voterId: "stu-1",
    optionId: poll.options[0].id,
    at: DURING,
  });
  assert.equal(receipt.participated, true);
  assert.ok(!("optionId" in receipt));
  assert.equal(svc.hasVoted(poll.id, "stu-1"), true);
  const view = JSON.stringify(svc.getPoll(poll.id));
  assert.ok(!view.includes("stu-1"), "عرض التصويت لا يكشف هويات الناخبين");
});

test("منع التكرار: صوت واحد كحد أقصى (FR-088 / BR-006)", () => {
  const svc = createVotingService();
  const poll = makePoll(svc);
  svc.openPoll(poll.id, { by: "head.it", at: START });
  svc.castVote(poll.id, { voterId: "stu-1", optionId: poll.options[0].id, at: DURING });
  assert.throws(
    () => svc.castVote(poll.id, { voterId: "stu-1", optionId: poll.options[1].id, at: DURING }),
    /صوّتَّ مسبقًا/,
  );
});

test("رفض غير المؤهل (FR-086) وخيار غير موجود", () => {
  const svc = createVotingService();
  const poll = makePoll(svc);
  svc.openPoll(poll.id, { by: "head.it", at: START });
  assert.throws(
    () => svc.castVote(poll.id, { voterId: "stu-99", optionId: poll.options[0].id, at: DURING }),
    /غير مؤهل/,
  );
  assert.throws(
    () => svc.castVote(poll.id, { voterId: "stu-1", optionId: "option-x", at: DURING }),
    /غير موجود/,
  );
});

test("رفض قبل البدء وبعد الانتهاء (FR-089 / BR-007) وقبل الفتح", () => {
  const svc = createVotingService();
  const poll = makePoll(svc);
  assert.throws(
    () =>
      svc.castVote(poll.id, {
        voterId: "stu-1",
        optionId: poll.options[0].id,
        at: "2026-12-24T08:00:00+03:00",
      }),
    /لم يبدأ/,
  );
  svc.openPoll(poll.id, { by: "head.it", at: START });
  assert.throws(
    () =>
      svc.castVote(poll.id, {
        voterId: "stu-1",
        optionId: poll.options[0].id,
        at: "2026-12-24T08:59:00+03:00",
      }),
    /لم يبدأ/,
  );
  assert.throws(
    () =>
      svc.castVote(poll.id, {
        voterId: "stu-1",
        optionId: poll.options[0].id,
        at: "2026-12-24T17:01:00+03:00",
      }),
    /انتهت مهلة/,
  );
});

test("فرز شفاف: مجاميع ونسب ومشاركون دون كشف أصوات أفراد (FR-090، FR-091)", () => {
  const svc = createVotingService();
  const poll = makePoll(svc);
  svc.openPoll(poll.id, { by: "head.it", at: START });
  assert.throws(() => svc.getResults(poll.id), /مخفية/);
  svc.castVote(poll.id, { voterId: "stu-1", optionId: poll.options[0].id, at: DURING });
  svc.castVote(poll.id, { voterId: "stu-2", optionId: poll.options[0].id, at: DURING });
  svc.castVote(poll.id, { voterId: "stu-3", optionId: poll.options[1].id, at: DURING });
  svc.closePoll(poll.id, { by: "head.it", at: END });
  assert.throws(() => svc.getResults(poll.id), /مخفية/, "مخفية بعد الإغلاق قبل الإعلان المعتمد");
  svc.approveResult(poll.id, { approvedBy: "head.it", at: END });
  const r = svc.getResults(poll.id);
  assert.equal(r.totalBallots, 3);
  assert.equal(r.totalBallots, r.participantsCount, "مجموع الأصوات = عدد المشاركين");
  assert.equal(r.participantsCount, 3);
  assert.equal(r.eligibleCount, 4);
  assert.equal(r.turnoutPercentage, 75);
  assert.equal(r.tally[0].label, "مرشح أ");
  assert.equal(r.tally[0].votes, 2);
  assert.equal(r.tally[0].percentage, 66.67);
  assert.equal(r.leadingOptionId, poll.options[0].id);
  assert.equal(r.final, true);
  assert.ok(!JSON.stringify(r).includes("stu-"), "النتائج لا تكشف هويات");
});

test("التعادل يُعلَن بلا نتيجة تلقائية (FR-095)", () => {
  const svc = createVotingService();
  const poll = makePoll(svc);
  svc.openPoll(poll.id, { by: "head.it", at: START });
  svc.castVote(poll.id, { voterId: "stu-1", optionId: poll.options[0].id, at: DURING });
  svc.castVote(poll.id, { voterId: "stu-2", optionId: poll.options[1].id, at: DURING });
  svc.closePoll(poll.id, { by: "head.it", at: END });
  svc.approveResult(poll.id, { approvedBy: "head.it", at: END });
  const r = svc.getResults(poll.id);
  assert.equal(r.tied, true);
  assert.equal(r.tiedOptionIds.length, 2);
  assert.equal(r.leadingOptionId, null);
});

test("النتيجة لا تصبح نهائية دون اعتماد (BR-008 / FR-093)", () => {
  const svc = createVotingService();
  const poll = makePoll(svc);
  svc.openPoll(poll.id, { by: "head.it", at: START });
  assert.throws(() => svc.approveResult(poll.id, { approvedBy: "head.it" }), /لم يُغلق/);
  svc.castVote(poll.id, { voterId: "stu-1", optionId: poll.options[0].id, at: DURING });
  svc.closePoll(poll.id, { by: "head.it", at: END });
  assert.throws(() => svc.getFinalResult(poll.id), /ليست نهائية/);
  const approved = svc.approveResult(poll.id, {
    approvedBy: "head.it",
    note: "اعتماد رسمي",
    at: "2026-12-24T18:00:00+03:00",
  });
  assert.equal(approved.final, true);
  assert.equal(svc.getFinalResult(poll.id).approvedBy, "head.it");
  assert.throws(() => svc.approveResult(poll.id, { approvedBy: "head.it" }), /مسبقًا/);
});

test("إخطارات: تصويت جديد وانتهاء ونتيجة معتمدة للمؤهلين (FR-094)", () => {
  const svc = createVotingService();
  const poll = makePoll(svc);
  svc.openPoll(poll.id, { by: "head.it", at: START });
  svc.castVote(poll.id, { voterId: "stu-1", optionId: poll.options[0].id, at: DURING });
  svc.closePoll(poll.id, { by: "head.it", at: END });
  svc.approveResult(poll.id, { approvedBy: "head.it" });
  const kinds = svc.getNotifications("stu-2").map((n) => n.kind);
  assert.deepEqual(kinds, ["new_poll", "poll_ended", "result_approved"]);
  assert.deepEqual(svc.getNotifications("stu-99"), []);
});

test("تصويت جداول اختبارات (§3.7.2) واستفتاء إداري بنفس الخدمة", () => {
  const svc = createVotingService();
  const exam = makePoll(svc, {
    title: "التصويت على جدول الاختبارات النهائي",
    type: "exam_schedule",
    options: ["الجدول الأول", "الجدول الثاني", "الجدول الثالث"],
  });
  const ref = makePoll(svc, {
    title: "استفتاء إداري",
    type: "referendum",
    options: ["موافق", "غير موافق"],
  });
  assert.equal(svc.listPolls().length, 2);
  assert.equal(exam.options.length, 3); // FR-084: جدولان أو ثلاثة بديلة
  assert.equal(ref.type, "referendum");
});

test("نطاق الأهلية وأهلية المرشحين الأشخاص (3.1)", () => {
  const svc = createVotingService();
  assert.throws(() => makePoll(svc, { eligibilityScope: "department_students" }), /القسم/);
  const poll = makePoll(svc, {
    eligibilityScope: "department_students",
    departmentId: "IT",
    options: [
      { label: "مرشح أ", personId: "stu-10" },
      { label: "مرشح ب", personId: "stu-11" },
    ],
  });
  assert.equal(poll.eligibilityScope, "department_students");
  assert.equal(poll.departmentId, "IT");
  assert.throws(
    () =>
      makePoll(svc, {
        options: [{ label: "مرشح أ", personId: "stu-10", personEligible: false }, "مرشح ب"],
      }),
    /غير مؤهل للترشح/,
  );
  assert.throws(() => makePoll(svc, { eligibilityScope: "everyone" }), /نطاق/);
});

test("اختيار متعدد مقابل واحد (3.1)", () => {
  const svc = createVotingService();
  const multi = makePoll(svc, { choiceType: "multiple" });
  svc.openPoll(multi.id, { by: "head.it", at: START });
  svc.castVote(multi.id, {
    voterId: "stu-1",
    optionIds: [multi.options[0].id, multi.options[1].id],
    at: DURING,
  });
  assert.equal(svc.hasVoted(multi.id, "stu-1"), true);
  const single = makePoll(svc, { title: "تصويت آخر" });
  svc.openPoll(single.id, { by: "head.it", at: START });
  assert.throws(
    () =>
      svc.castVote(single.id, {
        voterId: "stu-1",
        optionIds: [single.options[0].id, single.options[1].id],
        at: DURING,
      }),
    /اختيار واحد/,
  );
});

test("منع تعديل التعريف بعد البدء وإلغاء موثق يحتفظ بالسجل (3.1/3.2)", () => {
  const svc = createVotingService();
  const poll = makePoll(svc);
  const edited = svc.updatePollDefinition(poll.id, {
    title: "عنوان معدّل قبل البدء",
    by: "head.it",
    at: "2026-12-24T08:00:00+03:00",
  });
  assert.equal(edited.title, "عنوان معدّل قبل البدء");
  svc.openPoll(poll.id, { by: "head.it", at: START });
  assert.throws(
    () => svc.updatePollDefinition(poll.id, { title: "تعديل ممنوع", by: "head.it", at: DURING }),
    /ألغه وأعد إنشاءه/,
  );
  assert.throws(() => svc.cancelPoll(poll.id, { by: "head.it", reason: " " }), /سبب موثق/);
  const cancelled = svc.cancelPoll(poll.id, {
    by: "head.it",
    reason: "خطأ في قائمة المرشحين",
    at: DURING,
  });
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.cancelReason, "خطأ في قائمة المرشحين");
  assert.ok(svc.getAuditLog(poll.id).some((e) => e.event === "cancelled"));
  assert.throws(
    () => svc.castVote(poll.id, { voterId: "stu-1", optionId: poll.options[0].id, at: DURING }),
    /ليس مفتوحًا/,
  );
});

test("فتح وإغلاق تلقائيان عند البداية والنهاية (3.2)", () => {
  const svc = createVotingService();
  const poll = makePoll(svc);
  assert.equal(svc.syncLifecycle(poll.id, { at: "2026-12-24T08:00:00+03:00" }).status, "draft");
  assert.equal(svc.syncLifecycle(poll.id, { at: DURING }).status, "open");
  svc.castVote(poll.id, { voterId: "stu-1", optionId: poll.options[0].id, at: DURING });
  assert.equal(svc.syncLifecycle(poll.id, { at: "2026-12-24T17:01:00+03:00" }).status, "closed");
});

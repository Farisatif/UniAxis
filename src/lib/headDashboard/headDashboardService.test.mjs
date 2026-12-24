import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createHeadDashboardStore,
  dashboardSectionState,
  getHeadDashboard,
  HeadDashboardAccessError,
} from "./headDashboardService.mjs";

const NOW = new Date("2026-12-23T12:00:00Z");
const HEAD = { id: "head-1", role: "head", departmentId: "it" };

function activeStore() {
  return createHeadDashboardStore({
    students: [
      { id: "s1", departmentId: "it", level: 3 },
      { id: "s2", departmentId: "it", level: 3 },
      { id: "s3", departmentId: "it", level: 2 },
    ],
    doctors: [{ id: "d1", departmentId: "it" }],
    courses: [{ id: "c1", departmentId: "it" }],
    sections: [
      {
        id: "sec1",
        departmentId: "it",
        name: "شعبة أ",
        level: 3,
        currentTerm: true,
        studentCount: 2,
      },
      {
        id: "sec-old",
        departmentId: "it",
        name: "شعبة قديمة",
        level: 3,
        currentTerm: false,
        studentCount: 9,
      },
    ],
    attendance: [
      { id: "a1", departmentId: "it", personType: "student", present: true },
      { id: "a2", departmentId: "it", personType: "student", present: false },
      { id: "a3", departmentId: "it", personType: "doctor", present: true },
    ],
    requests: [
      {
        id: "r-new",
        departmentId: "it",
        type: "absence_excuse",
        status: "pending",
        createdAt: "2026-12-23T06:00:00Z",
        title: "عذر حديث",
      },
      {
        id: "r-old",
        departmentId: "it",
        type: "schedule_change",
        status: "pending",
        createdAt: "2026-12-18T12:00:00Z",
        title: "تعديل قديم",
      },
      {
        id: "r-done",
        departmentId: "it",
        type: "absence_excuse",
        status: "approved",
        createdAt: "2026-12-20T12:00:00Z",
      },
    ],
    schedules: [
      { id: "sch1", departmentId: "it", status: "executed" },
      { id: "sch2", departmentId: "it", status: "scheduled" },
      { id: "sch3", departmentId: "it", status: "scheduled" },
    ],
    decisions: [
      {
        id: "dec1",
        departmentId: "it",
        headId: "head-1",
        title: "اعتماد عذر",
        decidedAt: "2026-12-22T10:00:00Z",
      },
      {
        id: "dec-other",
        departmentId: "it",
        headId: "head-2",
        title: "قرار غيره",
        decidedAt: "2026-12-23T10:00:00Z",
      },
    ],
    assignments: [{ id: "as1", departmentId: "it", sectionId: "sec1", doctorId: null }],
    conflicts: [{ id: "cf1", departmentId: "it", title: "تعارض قاعة" }],
  });
}

test("رئيس له نشاط: بطاقات ونسب وطلبات معلقة مرتبة أقدمية وتنبيهات", () => {
  const d = getHeadDashboard(activeStore(), HEAD, { now: NOW });
  assert.deepEqual(d.cards, { students: 3, doctors: 1, courses: 1, termSections: 1 });
  assert.equal(d.attendance.studentsRate, 50);
  assert.equal(d.attendance.doctorsRate, 100);
  assert.equal(d.pendingRequests.total, 2);
  assert.equal(d.pendingRequests.items[0].id, "r-old");
  assert.equal(d.pendingRequests.items[0].overdue, true);
  assert.deepEqual(d.pendingRequests.byType, { schedule_change: 1, absence_excuse: 1 });
  assert.deepEqual(d.schedules, { executed: 1, scheduledWeekly: 2 });
  assert.equal(d.distribution.byLevel[3], 2);
  assert.equal(d.distribution.bySection.length, 1);
  assert.equal(d.recentDecisions.length, 1);
  assert.equal(d.recentDecisions[0].id, "dec1");
  assert.deepEqual(
    d.alerts.map((a) => a.kind),
    ["overdue_request", "missing_assignment", "conflict"],
  );
  assert.ok(d.alerts.every((a) => a.href));
  assert.equal(d.quickLinks.length, 4);
  assert.equal(d.isEmpty, false);
});

test("قسم جديد بلا بيانات: أصفار ورسالة فراغ ونسب غير متاحة", () => {
  const d = getHeadDashboard(createHeadDashboardStore(), HEAD, { now: NOW });
  assert.equal(d.isEmpty, true);
  assert.ok(d.emptyMessage.includes("قسم جديد"));
  assert.deepEqual(d.cards, { students: 0, doctors: 0, courses: 0, termSections: 0 });
  assert.equal(d.attendance.studentsRate, null);
  assert.equal(d.pendingRequests.total, 0);
  assert.deepEqual(d.alerts, []);
});

test("عزل أقسام أخرى: لا تتسرب بيانات قسم آخر إلى اللوحة", () => {
  const store = activeStore();
  store.students.push({ id: "x1", departmentId: "cs", level: 1 });
  store.requests.push({
    id: "r-cs",
    departmentId: "cs",
    type: "absence_excuse",
    status: "pending",
    createdAt: "2026-12-01T12:00:00Z",
  });
  store.conflicts.push({ id: "cf-cs", departmentId: "cs", title: "تعارض خارجي" });
  const d = getHeadDashboard(store, HEAD, { now: NOW });
  assert.equal(d.cards.students, 3);
  assert.equal(d.pendingRequests.total, 2);
  assert.ok(!d.alerts.some((a) => a.title.includes("خارجي")));
});

test("غير الرئيس مرفوض، وحالات تحميل/فراغ برسائل بديلة", () => {
  assert.throws(
    () => getHeadDashboard(activeStore(), { id: "u1", role: "doctor", departmentId: "it" }),
    HeadDashboardAccessError,
  );
  assert.equal(dashboardSectionState({ loading: true }).state, "loading");
  assert.equal(dashboardSectionState({ items: [] }).state, "empty");
  assert.ok(dashboardSectionState({ items: [] }).message);
  assert.equal(dashboardSectionState({ items: [1] }).state, "ready");
});

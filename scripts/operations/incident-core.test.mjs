import assert from "node:assert/strict";
import test from "node:test";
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

const entry = (over = {}) => ({
  recordedAt: "2026-12-16T01:00:00+03:00",
  occurredAt: "2026-12-16T01:00:00+03:00",
  unit: "db",
  description: "تعذر الوصول إلى db",
  impact: "الخدمة لا تستجيب",
  severity: "critical",
  fingerprint: "db|down|x",
  status: "open",
  ...over,
});

test("triage merges duplicates, pattern entries and user reports, sorted by priority", () => {
  const incidents = triage(
    [
      entry(),
      entry({ description: "نمط متكرر ×6: تعذر الوصول إلى db", fingerprint: "db|500|y" }),
      entry({
        unit: "disk",
        description: "استهلاك disk 90%",
        severity: "medium",
        fingerprint: "disk|warn|z",
      }),
      entry({ status: "closed", fingerprint: "old" }),
    ],
    [
      {
        unit: "db",
        description: "النظام لا يفتح",
        severity: "critical",
        affectedUsers: 30,
        reporter: "u1",
      },
    ],
  );
  assert.equal(incidents.length, 2);
  assert.equal(incidents[0].unit, "db");
  assert.equal(incidents[0].classLabel, "مانعة للعمل");
  assert.equal(incidents[0].affectedUsers, 30);
  assert.deepEqual(incidents[0].reporters, ["u1"]);
  assert.equal(incidents[1].classLabel, "مؤثرة على وظيفة");
});

test("diagnose routes environment, disk, config, data and code correctly", () => {
  assert.equal(
    diagnose({ unit: "db", description: "تعذر الوصول إلى db", severity: "critical" }).treatment,
    "direct_env_fix",
  );
  assert.equal(
    diagnose({ unit: "disk", description: "استهلاك disk 96%", severity: "critical" }).cause,
    "environment",
  );
  assert.equal(
    diagnose({ unit: "web", description: "permission denied صلاحية ملف", severity: "medium" })
      .cause,
    "config",
  );
  assert.equal(
    diagnose({ unit: "students", description: "بيانات مدخلة قيمة غير صالحة", severity: "medium" })
      .treatment,
    "approved_data_correction",
  );
  const code = diagnose({
    unit: "/api/grades",
    description: "نمط متكرر HTTP 500",
    severity: "critical",
  });
  assert.equal(code.cause, "code");
  assert.equal(code.treatment, "code_fix_task");
});

test("lifecycle enforces order, rollback path, and closure only after verification", () => {
  let i = { state: "new", history: [] };
  assert.throws(() => transition(i, "closed"), /غير مسموح/);
  i = transition(i, "acknowledged");
  i = transition(i, "diagnosed");
  i = transition(i, "treating");
  i = transition(i, "rolled_back");
  i = transition(i, "diagnosed");
  i = transition(i, "treating");
  i = transition(i, "verifying");
  i = transition(i, "closed");
  assert.equal(i.state, "closed");
  assert.ok(i.acknowledgedAt && i.closedAt);
  assert.equal(i.history.length, 8);
});

test("escalation follows ack/resolve targets per class", () => {
  const base = { severity: "critical", state: "new", firstSeenAt: "2026-12-16T00:00:00+03:00" };
  assert.equal(escalationLevel(base, new Date("2026-12-16T00:10:00+03:00")), 0);
  assert.equal(escalationLevel(base, new Date("2026-12-16T00:20:00+03:00")), 1);
  assert.equal(
    escalationLevel({ ...base, acknowledgedAt: "x" }, new Date("2026-12-16T05:00:00+03:00")),
    2,
  );
  assert.equal(
    escalationLevel({ ...base, state: "closed" }, new Date("2026-12-17T00:00:00+03:00")),
    0,
  );
});

test("verifyResolution detects recurrence after treatment", () => {
  const incident = { fingerprint: "db|down|x", treatedAt: "2026-12-16T02:00:00+03:00" };
  assert.equal(verifyResolution(incident, { healthOk: true, registerEntries: [entry()] }).ok, true);
  const again = entry({ occurredAt: "2026-12-16T02:30:00+03:00" });
  const bad = verifyResolution(incident, { healthOk: true, registerEntries: [again] });
  assert.equal(bad.ok, false);
  assert.equal(bad.recurrences, 1);
  assert.equal(verifyResolution(incident, { healthOk: false }).ok, false);
});

test("fix-task draft and resolution carry diagnosis, verification and reporter notice", () => {
  const [incident] = triage([
    entry({ unit: "/api/grades", description: "HTTP 500 حفظ الدرجات", fingerprint: "g|500|x" }),
  ]);
  const diagnosis = diagnose(incident);
  const draft = buildFixTaskDraft(incident, diagnosis);
  assert.match(draft.title, /إصلاح/);
  assert.match(draft.body, /معيار الإغلاق/);
  const resolution = buildResolution(
    { ...incident, diagnosis, reporters: ["u1"] },
    { action: "نشر الإصلاح", verification: { ok: true, verdict: "زالت" } },
  );
  assert.equal(resolution.cause, "code");
  assert.deepEqual(resolution.notify.reporters, ["u1"]);
  const md = buildIncidentRegisterMarkdown([{ ...incident, state: "closed" }], [resolution]);
  assert.match(md, /سجل مشكلات التشغيل/);
  assert.match(md, /الحلول الموثقة/);
});

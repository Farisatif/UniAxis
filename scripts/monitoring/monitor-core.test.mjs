import assert from "node:assert/strict";
import { test } from "node:test";
import {
  adenTimestamp,
  buildDailySummary,
  buildRegisterEntry,
  classifyError,
  evaluateResource,
  findRepeatedPatterns,
  parseLogLine,
} from "./monitor-core.mjs";

test("adenTimestamp carries +03:00 offset", () => {
  assert.match(adenTimestamp(new Date("2026-12-15T22:00:00Z")), /\+03:00$/);
});

test("classifyError: service down and 5xx are critical, 4xx medium, info minor", () => {
  assert.equal(classifyError({ kind: "service_down", message: "down" }), "critical");
  assert.equal(classifyError({ httpStatus: 500, level: "error" }), "critical");
  assert.equal(classifyError({ httpStatus: 404, level: "warn" }), "medium");
  assert.equal(classifyError({ level: "info", message: "started" }), "minor");
});

test("findRepeatedPatterns flags a burst inside the window only", () => {
  const base = Date.parse("2026-12-16T01:00:00+03:00");
  const burst = Array.from({ length: 6 }, (_, i) => ({
    timestamp: new Date(base + i * 60_000).toISOString(),
    unit: "/api/auth/login",
    code: "INTERNAL_ERROR",
    httpStatus: 500,
    level: "error",
    message: "boom 123",
  }));
  const spread = Array.from({ length: 6 }, (_, i) => ({
    timestamp: new Date(base + i * 3_600_000).toISOString(),
    unit: "/api/other",
    code: "X",
    level: "warn",
    message: "slow",
  }));
  const patterns = findRepeatedPatterns([...burst, ...spread], { threshold: 5, windowMinutes: 10 });
  assert.equal(patterns.length, 1);
  assert.equal(patterns[0].unit, "/api/auth/login");
  assert.equal(patterns[0].maxInWindow, 6);
});

test("evaluateResource alerts at threshold and escalates at 95%", () => {
  assert.equal(evaluateResource("disk", 50, 100, 85).alert, false);
  assert.equal(evaluateResource("disk", 90, 100, 85).severity, "medium");
  assert.equal(evaluateResource("disk", 97, 100, 85).severity, "critical");
});

test("parseLogLine reads structured error-logger JSON and ignores plain info", () => {
  const parsed = parseLogLine(
    JSON.stringify({
      level: "error",
      timestamp: "2026-12-16T01:00:00+03:00",
      path: "/api/health",
      code: "INTERNAL_ERROR",
      httpStatus: 500,
      message: "x",
    }),
  );
  assert.equal(parsed.unit, "/api/health");
  assert.equal(parseLogLine("[request] GET / 200"), null);
});

test("register entry + daily summary count severities and open items", () => {
  const entry = buildRegisterEntry(
    { kind: "database_down", unit: "db", message: "db unreachable", timestamp: adenTimestamp() },
    { impact: "توقف", treatmentTask: "معالجة مشكلات التشغيل" },
  );
  assert.equal(entry.severity, "critical");
  assert.equal(entry.status, "open");
  const summary = buildDailySummary([entry]);
  assert.equal(summary.total, 1);
  assert.equal(summary.bySeverity.critical, 1);
  assert.match(summary.markdown, /غير مستقر/);
});

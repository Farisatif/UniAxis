#!/usr/bin/env node
/** ملخص يومي بحالة الأخطاء من سجل المراقبة (§3.4). الاستخدام: node scripts/monitoring/daily-summary.mjs [YYYY-MM-DD] */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { buildDailySummary } from "./monitor-core.mjs";

const registerPath = process.env.MONITOR_REGISTER ?? "artifacts/monitoring/error-register.jsonl";
const entries = existsSync(registerPath)
  ? readFileSync(registerPath, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean)
  : [];
const summary = buildDailySummary(entries, { date: process.argv[2] });
const outPath = `artifacts/monitoring/daily-summary-${summary.date}.md`;
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, summary.markdown);
console.log(summary.markdown);
console.log(`كُتب الملخص إلى ${outPath}`);

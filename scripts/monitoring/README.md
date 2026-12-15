# مراقبة الأخطاء — UniAxis

تنفيذ مهمة «مراقبة الأخطاء» (اكتشاف وتوثيق فقط؛ الإصلاح في «معالجة مشكلات التشغيل»).

## مصادر المراقبة (§3.1)

| المصدر                        | الآلية                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| خادم الويب                    | `GET /api/health` عبر `MONITOR_TARGETS=web=…`                                       |
| الخدمات الخلفية               | أي هدف HTTP إضافي في `MONITOR_TARGETS`                                              |
| قاعدة البيانات                | فحص صحة Supabase Auth: `db=https://zvlmbemqkfpqrrutoqdh.supabase.co/auth/v1/health` |
| أخطاء الواجهة/التطبيق المُبلغة | سجلات JSON من `src/lib/errors/error-logger.ts` عبر `MONITOR_LOG_FILES`              |
| القرص والذاكرة                | عتبات `MONITOR_DISK_THRESHOLD` / `MONITOR_MEM_THRESHOLD`                            |

- مستويات التسجيل: أخطاء 5xx وغير المتوقعة `error` مع stack، والمتوقعة 4xx `warn` — بلا أجسام طلبات أو ترويسات، ومع تعقيم القيم الحساسة (error-logger).
- تدوير السجلات: `infra/monitoring/uniaxis-logrotate` (يومي، 14 نسخة، ضغط، حد 50M).
- توقيت السجلات والتنبيهات: Asia/Aden (+03:00) في كل قيود المراقب وملخصاته.

## التنبيهات (§3.2)

- توقف خدمة خلفية أو قاعدة بيانات (فشل فحص الهدف أو 5xx): تنبيه حرج.
- تكرار أخطاء خلال نافذة قصيرة (`MONITOR_REPEAT_THRESHOLD` خلال `MONITOR_REPEAT_WINDOW_MIN`): تنبيه نمط متكرر.
- اقتراب نفاد القرص أو ارتفاع الذاكرة فوق العتبة: تنبيه مورد (حرج عند 95%).
- القناة: `MONITOR_WEBHOOK_URL` إلى مسؤول التشغيل. اختبار الوصول فعليًا:
  `node scripts/monitoring/error-monitor.mjs --self-test-alert`
  بلا webhook مضبوط تُسجَّل التنبيهات في السجل فقط ولا يُدَّعى وصولها.

## المتابعة والسجل (§3.3–3.4)

- جدول المتابعة: كل 5 دقائق خلال التشغيل الأولي (`infra/monitoring/uniaxis-error-monitor.timer`)، ومراجعة الملخص اليومي صباحًا.
- التصنيف: حرج / متوسط / بسيط (`classifyError` في `monitor-core.mjs`).
- سجل الأخطاء: قيود JSONL (الوقت، الوحدة، الوصف، الأثر، التصنيف، مهمة المعالجة «معالجة مشكلات التشغيل»، الحالة) في `MONITOR_REGISTER`.
- الملخص اليومي: `node scripts/monitoring/daily-summary.mjs` يكتب `artifacts/monitoring/daily-summary-<date>.md`.

## التشغيل والاختبار

```bash
node --test scripts/monitoring/monitor-core.test.mjs
MONITOR_TARGETS="web=http://localhost:3000/api/health" node scripts/monitoring/error-monitor.mjs
```

رمز الخروج 2 عند وجود تنبيه حرج، فيصلح بوابةً في systemd/cron.

# تقرير إعادة اختبار الإصلاحات وانحدار المسارات المجاورة (Retest & Regression Report) — UniAxis

## 1. ملخص إعادة الاختبار (§3.3)

- **العيب المعاد اختباره:** **`DSK-001`** (مهمة `10.5.3` توافق أجهزة الكمبيوتر).
- **الالتزام المرجعي للإصلاح:** `a4e93a1` (`fix(desktop): add live Firefox audit, §3.2 DOM checks, / matrix rows, and DSK-001 fix`).
- **تاريخ وتوقيت إعادة الاختبار الفعلي:** `2026-12-09T21:13:27.519Z`.
- **النتيجة النهائية:** **مغلق بنجاح (`CLOSED — VERIFIED`)** مع اجتياز اختبارات الانحدار للمسارات المجاورة.

## 2. تفاصيل إعادة إنتاج `DSK-001` وإعادة اختباره بعد الإصلاح

| المرحلة                                                | خطوات التنفيذ والبيئة                                                                                                                                                                                                                                                                                                         | النتيجة المرصودة                                                                                                                                                                    |            الحكم             |
| :----------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------: |
| **1. إعادة الإنتاج قبل الإصلاح (الالتزام `444e332`)**  | مراجعة سجل `DSK-001` في `DESKTOP_COMPATIBILITY.md` ومقارنة لقطات `desktop-chrome-1920x1080.png` و`desktop-edge-1920x1080.png`؛ وُجد تناقض بين ادعاء وجود «فرق تنعيم خطوط» وبين التطابق البايتي الفعلي، مع غياب تشغيل `Firefox` وغياب صفوف الصفحة الرئيسة `/`.                                                                  | السجل غير دقيق ومرفوض في إرجاع `#1` لمهمة `10.5.3`.                                                                                                                                 | تم تأكيد المشكلة قبل الإصلاح |
| **2. إعادة الاختبار بعد الإصلاح (الالتزام `a4e93a1`)** | تنفيذ `npm run test:desktop` و`npx vitest run src/lib/desktop/desktopCompatibility.test.ts` على خادم Next.js الفعلي (`127.0.0.1:3097`) عبر المتصفحات الثلاثة: Google Chrome (`159.0.8154.58`)، Microsoft Edge (`158.0.4370.61`)، وMozilla Firefox (`159.0`) بدقات `1366x768` و`1920x1080` و`2560x1440` على `/` و`/dashboard`. | اجتياز `18/18` قياساً (`0` عناصر مقصوصة، `scrollWidth === viewportWidth` في جميع الدقات)، تطابق بايتي بين لقطتي Chrome وEdge (`38972` بايت)، وتصحيح نص `DSK-001` إلى «لا فرق مرصود». | **اجتاز — مغلق (`CLOSED`)**  |

## 3. اختبار الانحدار للمسارات المجاورة (§3.3)

لضمان عدم تأثر المسارات المجاورة بالتعديلات المطبّقة في المستودع، نُفّذ اختبار انحدار على مجموعات توافق الهواتف والأجهزة اللوحية:

| المسار / الوحدة المجاورة                               | ملف الاختبار                                   | عدد الاختبارات |      النتيجة      |
| :----------------------------------------------------- | :--------------------------------------------- | :------------: | :---------------: |
| توافق أجهزة الكمبيوتر والمتصفحات (`/` و`/dashboard`)   | `src/lib/desktop/desktopCompatibility.test.ts` |    `5 / 5`     | **ناجح (`PASS`)** |
| توافق الهواتف المحمولة (`360px–440px` عمودي وأفقي)     | `src/lib/mobile/mobileCompatibility.test.ts`   |    `5 / 5`     | **ناجح (`PASS`)** |
| توافق الأجهزة اللوحية (`8"` و`10"` و`11"` عمودي وأفقي) | `src/lib/tablet/tabletCompatibility.test.ts`   |    `5 / 5`     | **ناجح (`PASS`)** |

## 4. المخرجات الفعلية لتشغيل إعادة الاختبار والانحدار

### أ. مخرج إعادة اختبار `DSK-001` (`desktopCompatibility.test.ts`)

```text
RUN  v2.1.9 C:/Users/hp/UniAxis

 [PASS] src/lib/desktop/desktopCompatibility.test.ts (5 tests) 24ms

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  00:13:32
   Duration  1.20s (transform 120ms, setup 0ms, collect 122ms, tests 24ms, environment 1ms, prepare 338ms)


The CJS build of Vite's Node API is deprecated. See https://vite.dev/guide/troubleshooting.html#vite-cjs-node-api-deprecated for more details.
```

### ب. مخرج اختبار الانحدار للمسارات المجاورة (`mobile` و `tablet`)

```text
RUN  v2.1.9 C:/Users/hp/UniAxis

 [PASS] src/lib/tablet/tabletCompatibility.test.ts (5 tests) 29ms
 [PASS] src/lib/mobile/mobileCompatibility.test.ts (5 tests) 32ms

 Test Files  2 passed (2)
      Tests  10 passed (10)
   Start at  00:13:37
   Duration  1.16s (transform 179ms, setup 0ms, collect 221ms, tests 61ms, environment 1ms, prepare 763ms)


The CJS build of Vite's Node API is deprecated. See https://vite.dev/guide/troubleshooting.html#vite-cjs-node-api-deprecated for more details.
```

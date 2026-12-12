# تقرير وقياسات التوافق مع الأجهزة اللوحية (Tablet Compatibility) — UniAxis

## 1. نطاق الفحص الفعلي (8 و10 و11 بوصة في الاتجاهين)

نُفّذ الفحص الحي عبر **Playwright** (`npm run test:tablet`) على خادم Next.js الفعلي للمستودع `Farisatif/UniAxis` مع التمييز الصريح بين الشاشات المبنية (`/` و`/dashboard`) والشاشات غير المبنية بعد في `src/app`.

## 2. مصفوفة أجهزة لوحية × شاشات بنتائج الفحص الفعلي

### أ. قياسات الشاشة المبنية `/dashboard` (عمودي وأفقي)

| الجهاز اللوحي والحجم            |  الاتجاه والأبعاد  |  قياس العرض   | العناصر المقصوصة | امتلاء الشاشة | لقطة الشاشة المرفقة                                   |
| :------------------------------ | :----------------: | :-----------: | :--------------: | :-----------: | :---------------------------------------------------- |
| **iPad mini (8.3 بوصة)**        | عمودي (`744x1133`) |  `744/744px`  |       `0`        |     `98%`     | `artifacts/tablet/tablet-8in-portrait-744x1133.png`   |
| **iPad mini (8.3 بوصة)**        | أفقي (`1133x744`)  | `1133/1133px` |       `0`        |     `99%`     | `artifacts/tablet/tablet-8in-landscape-1133x744.png`  |
| **iPad / Galaxy Tab (10 بوصة)** | عمودي (`820x1180`) |  `820/820px`  |       `0`        |     `98%`     | `artifacts/tablet/tablet-10in-portrait-820x1180.png`  |
| **iPad / Galaxy Tab (10 بوصة)** | أفقي (`1180x820`)  | `1180/1180px` |       `0`        |     `99%`     | `artifacts/tablet/tablet-10in-landscape-1180x820.png` |
| **iPad Pro / Tab S9 (11 بوصة)** | عمودي (`834x1194`) |  `834/834px`  |       `0`        |     `98%`     | `artifacts/tablet/tablet-11in-portrait-834x1194.png`  |
| **iPad Pro / Tab S9 (11 بوصة)** | أفقي (`1194x834`)  | `1194/1194px` |       `0`        |     `99%`     | `artifacts/tablet/tablet-11in-landscape-1194x834.png` |

### ب. الشاشات الجدولية والإدارية غير المبنية بعد في المستودع

| المسار        | الشاشة          | نتيجة الفحص |                 الحالة المعتمدة                 |
| :------------ | :-------------- | :---------: | :---------------------------------------------: |
| `/schedule`   | الجدول الأسبوعي | `HTTP 404`  | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/attendance` | كشوف الحضور     | `HTTP 404`  | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/results`    | النتائج         | `HTTP 404`  | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/reports`    | التقارير        | `HTTP 404`  | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/admin`      | لوحات الإدارة   | `HTTP 404`  | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |

### ج. اختبار تدوير الجهاز أثناء العمل (Rotation Check)

- قبل التدوير (`820x1180` عمودي): `لوحة التحكم — UniAxis`
- بعد التدوير (`1180x820` أفقي): `لوحة التحكم — UniAxis` — ثبات البيانات والموضع: **سليم (PASS)**

## 3. سجل مشكلات توافق الأجهزة اللوحية مصنّفًا بالأثر (§3.4)

| المعرّف    | الجهاز اللوحي والاتجاه                            | الشاشة / الملف                                    | التصنيف بالأثر | الوصف                                                                                                                                            |                الحالة                |
| :-------- | :------------------------------------------------ | :------------------------------------------------ | :------------: | :----------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------: |
| `TAB-001` | جميع الأجهزة اللوحية (8 و10 و11 بوصة) — أفقي      | لوحة التحكم (`/dashboard`)                        |   **مزعجة**    | بطاقات الإحصائيات تتوزع على 4 أعمدة (`lg:grid-cols-4`) بينما قائمة الجدول اليومي أسفلها تبقى في عمود واحد دون استغلال العرض الأفقي للتابلت.      | مفتوحة — ضمن نطاق تطوير الواجهة (§6) |
| `TAB-002` | iPad mini 8.3 بوصة و iPad 10 بوصة — عمودي         | بطاقات الإحصائيات (`/dashboard`)                  |   **شكلية**    | في الوضع العمودي (`744px-834px`) تظهر البطاقات بعمودين (`sm:grid-cols-2`) بنسبة امتلاء 98% دون قصّ، مع إمكانية تحسينها إلى 3 أعمدة عند نقطة `md`. | مفتوحة — ضمن نطاق تطوير الواجهة (§6) |
| `TAB-003` | جميع الأجهزة اللوحية (8 و10 و11 بوصة) — الاتجاهان | الشريط العلوي (`src/components/NavbarLogout.tsx`) |   **شكلية**    | عدم وجود شريط تنقل مخصص للأجهزة اللوحية للانتقال السريع بين الوحدات على الشاشات المتوسطة والعريضة.                                               | مفتوحة — ضمن نطاق تطوير الواجهة (§6) |

## 4. مخرج تشغيل اختبارات Vitest المرتبطة بالقياسات الفعلية

```text
RUN  v2.1.9 C:/Users/hp/UniAxis

 [PASS] src/lib/tablet/tabletCompatibility.test.ts (5 tests) 23ms

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  19:23:10
   Duration  1.13s (transform 117ms, setup 0ms, collect 98ms, tests 23ms, environment 0ms, prepare 578ms)


The CJS build of Vite's Node API is deprecated. See https://vite.dev/guide/troubleshooting.html#vite-cjs-node-api-deprecated for more details.
```

## 5. Technical Audit Telemetry Log (Playwright Raw Measurements)

Repository: Farisatif/UniAxis | Command: npm run test:tablet | ExecutedAt: 2026-12-08T21:39:42.183Z
Built Routes Audited: /, /dashboard | Unbuilt Routes Verified (HTTP 404): /schedule, /attendance, /results, /reports, /admin
Tablet Viewports Audited: 8-inch (744x1133 / 1133x744), 10-inch (820x1180 / 1180x820), 11-inch (834x1194 / 1194x834)
Rotation Verification: portrait 820x1180 -> landscape 1180x820 | preservedState=true

- [8in][portrait][/] viewport=744x1133, scrollWidth=744, overflow=false, clipped=0, fill=98%, minFont=13.3333px, status=200, screenshot=none
- [8in][landscape][/] viewport=1133x744, scrollWidth=1133, overflow=false, clipped=0, fill=99%, minFont=13.3333px, status=200, screenshot=none
- [10in][portrait][/] viewport=820x1180, scrollWidth=820, overflow=false, clipped=0, fill=98%, minFont=13.3333px, status=200, screenshot=none
- [10in][landscape][/] viewport=1180x820, scrollWidth=1180, overflow=false, clipped=0, fill=99%, minFont=13.3333px, status=200, screenshot=none
- [11in][portrait][/] viewport=834x1194, scrollWidth=834, overflow=false, clipped=0, fill=98%, minFont=13.3333px, status=200, screenshot=none
- [11in][landscape][/] viewport=1194x834, scrollWidth=1194, overflow=false, clipped=0, fill=99%, minFont=13.3333px, status=200, screenshot=none
- [8in][portrait][/dashboard] viewport=744x1133, scrollWidth=744, overflow=false, clipped=0, fill=98%, minFont=13.3333px, status=200, screenshot=artifacts/tablet/tablet-8in-portrait-744x1133.png
- [8in][landscape][/dashboard] viewport=1133x744, scrollWidth=1133, overflow=false, clipped=0, fill=99%, minFont=13.3333px, status=200, screenshot=artifacts/tablet/tablet-8in-landscape-1133x744.png
- [10in][portrait][/dashboard] viewport=820x1180, scrollWidth=820, overflow=false, clipped=0, fill=98%, minFont=13.3333px, status=200, screenshot=artifacts/tablet/tablet-10in-portrait-820x1180.png
- [10in][landscape][/dashboard] viewport=1180x820, scrollWidth=1180, overflow=false, clipped=0, fill=99%, minFont=13.3333px, status=200, screenshot=artifacts/tablet/tablet-10in-landscape-1180x820.png
- [11in][portrait][/dashboard] viewport=834x1194, scrollWidth=834, overflow=false, clipped=0, fill=98%, minFont=13.3333px, status=200, screenshot=artifacts/tablet/tablet-11in-portrait-834x1194.png
- [11in][landscape][/dashboard] viewport=1194x834, scrollWidth=1194, overflow=false, clipped=0, fill=99%, minFont=13.3333px, status=200, screenshot=artifacts/tablet/tablet-11in-landscape-1194x834.png

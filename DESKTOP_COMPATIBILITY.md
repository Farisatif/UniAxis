# تقرير وقياسات التوافق مع أجهزة الكمبيوتر والمتصفحات (Desktop Compatibility) — UniAxis

## 1. المتصفحات المشمولة في الفحص الفعلي (§3.1)

| المتصفح             |     الإصدار     | مسار التنفيذ (`executablePath`)                                            | حالة الفحص                        |
| :------------------ | :-------------: | :------------------------------------------------------------------------- | :-------------------------------- |
| **Google Chrome**   | `159.0.8154.58` | `C:\Program Files\Google\Chrome\Application\chrome.exe`                    | تم الفحص التلقائي الكامل          |
| **Microsoft Edge**  | `158.0.4370.61` | `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`             | تم الفحص التلقائي الكامل          |
| **Mozilla Firefox** |     `159.0`     | `C:\Users\hp\AppData\Local\ms-playwright\firefox-1572\firefox\firefox.exe` | تم الفحص التلقائي الكامل          |
| **Apple Safari**    |      macOS      | غير متاح على Windows 11                                                    | موثّق حسب نطاق المهمة («حيث يتاح») |

## 2. مصفوفة متصفحات × شاشات بنتائج التوافق (§4.1)

### أ. قياسات الشاشتين المبنيتين `/` و `/dashboard` عبر Chrome و Edge و Firefox (18 قياساً)

| المتصفح             | الشاشة                   |    الدقة    |  قياس العرض   | العناصر المقصوصة | لقطة الشاشة المرفقة                               |
| :------------------ | :----------------------- | :---------: | :-----------: | :--------------: | :------------------------------------------------ |
| **Google Chrome**   | الصفحة الرئيسة (/)       | `1366x768`  | `1366/1366px` |       `0`        | `مقاس رقمياً`                                      |
| **Google Chrome**   | الصفحة الرئيسة (/)       | `1920x1080` | `1920/1920px` |       `0`        | `مقاس رقمياً`                                      |
| **Google Chrome**   | الصفحة الرئيسة (/)       | `2560x1440` | `2560/2560px` |       `0`        | `مقاس رقمياً`                                      |
| **Google Chrome**   | لوحة التحكم (/dashboard) | `1366x768`  | `1366/1366px` |       `0`        | `artifacts/desktop/desktop-chrome-1366x768.png`   |
| **Google Chrome**   | لوحة التحكم (/dashboard) | `1920x1080` | `1920/1920px` |       `0`        | `artifacts/desktop/desktop-chrome-1920x1080.png`  |
| **Google Chrome**   | لوحة التحكم (/dashboard) | `2560x1440` | `2560/2560px` |       `0`        | `مقاس رقمياً`                                      |
| **Microsoft Edge**  | الصفحة الرئيسة (/)       | `1366x768`  | `1366/1366px` |       `0`        | `مقاس رقمياً`                                      |
| **Microsoft Edge**  | الصفحة الرئيسة (/)       | `1920x1080` | `1920/1920px` |       `0`        | `مقاس رقمياً`                                      |
| **Microsoft Edge**  | الصفحة الرئيسة (/)       | `2560x1440` | `2560/2560px` |       `0`        | `مقاس رقمياً`                                      |
| **Microsoft Edge**  | لوحة التحكم (/dashboard) | `1366x768`  | `1366/1366px` |       `0`        | `artifacts/desktop/desktop-edge-1366x768.png`     |
| **Microsoft Edge**  | لوحة التحكم (/dashboard) | `1920x1080` | `1920/1920px` |       `0`        | `artifacts/desktop/desktop-edge-1920x1080.png`    |
| **Microsoft Edge**  | لوحة التحكم (/dashboard) | `2560x1440` | `2560/2560px` |       `0`        | `مقاس رقمياً`                                      |
| **Mozilla Firefox** | الصفحة الرئيسة (/)       | `1366x768`  | `1366/1366px` |       `0`        | `مقاس رقمياً`                                      |
| **Mozilla Firefox** | الصفحة الرئيسة (/)       | `1920x1080` | `1920/1920px` |       `0`        | `مقاس رقمياً`                                      |
| **Mozilla Firefox** | الصفحة الرئيسة (/)       | `2560x1440` | `2560/2560px` |       `0`        | `مقاس رقمياً`                                      |
| **Mozilla Firefox** | لوحة التحكم (/dashboard) | `1366x768`  | `1366/1366px` |       `0`        | `artifacts/desktop/desktop-firefox-1366x768.png`  |
| **Mozilla Firefox** | لوحة التحكم (/dashboard) | `1920x1080` | `1920/1920px` |       `0`        | `artifacts/desktop/desktop-firefox-1920x1080.png` |
| **Mozilla Firefox** | لوحة التحكم (/dashboard) | `2560x1440` | `2560/2560px` |       `0`        | `مقاس رقمياً`                                      |

### ب. فحص عناصر العرض التفاعلية والجدولية (§3.2) على `/` و `/dashboard`

| الشاشة                   | النوافذ المنبثقة/الحوارات | الجداول | حاويات التمرير الأفقي العريضة | أعمدة التثبيت (`sticky`) | النتيجة الموثّقة بالدليل                                                                                                       |
| :----------------------- | :-----------------------: | :-----: | :---------------------------: | :----------------------: | :---------------------------------------------------------------------------------------------------------------------------- |
| الصفحة الرئيسة (/)       |            `0`            |   `0`   |              `0`              |           `0`            | الشاشة لا تحتوي على نوافذ منبثقة/حوارات أو جداول عريضة قابلة للتمرير أو أعمدة تثبيت في المرحلة الحالية (مؤكدة بفحص DOM الحي). |
| لوحة التحكم (/dashboard) |            `0`            |   `0`   |              `0`              |           `0`            | الشاشة لا تحتوي على نوافذ منبثقة/حوارات أو جداول عريضة قابلة للتمرير أو أعمدة تثبيت في المرحلة الحالية (مؤكدة بفحص DOM الحي). |

### ج. اختبار التكبير داخل المتصفح (125% و 150%) والطباعة ولوحة المفاتيح (§3.3)

| المتصفح             | نسبة التكبير | قياس العرض بعد التكبير |     النتيجة     |
| :------------------ | :----------: | :--------------------: | :-------------: |
| **Google Chrome**   |    `125%`    |     `1366/1366px`      | **سليم (PASS)** |
| **Google Chrome**   |    `150%`    |     `1366/1366px`      | **سليم (PASS)** |
| **Microsoft Edge**  |    `125%`    |     `1366/1366px`      | **سليم (PASS)** |
| **Microsoft Edge**  |    `150%`    |     `1366/1366px`      | **سليم (PASS)** |
| **Mozilla Firefox** |    `125%`    |     `1366/1366px`      | **سليم (PASS)** |
| **Mozilla Firefox** |    `150%`    |     `1366/1366px`      | **سليم (PASS)** |

- **اختبار الطباعة (`@media print`):** التخطيط يلتزم بعرض الصفحة دون تجاوز (`scrollWidth <= viewportWidth`) في كل من Chrome و Edge و Firefox.
- **اختبار التنقل بلوحة المفاتيح (`Tab`):** التركيز ينتقل بين العناصر التفاعلية بنجاح دون تعارض مع اختصارات المتصفح في المتصفحات الثلاثة.

### د. الشاشات غير المبنية بعد في المستودع (5 مسارات)

| المسار        | الشاشة             | نتيجة الفحص |                 الحالة المعتمدة                 |
| :------------ | :----------------- | :---------: | :---------------------------------------------: |
| `/login`      | تسجيل الدخول       | `HTTP 404`  | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/attendance` | تسجيل وكشوف الحضور | `HTTP 404`  | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/results`    | النتائج            | `HTTP 404`  | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/requests`   | اعتماد الطلبات     | `HTTP 404`  | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/reports`    | التقارير والتصدير  | `HTTP 404`  | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |

## 3. سجل فروقات المتصفحات مصنّفًا بالأثر (§4.2)

| المعرّف    | المتصفحات                                          |                 الدقة                  | الشاشة             | التصنيف بالأثر | الوصف                                                                                                                                                   |         حالة المراجعة         |
| :-------- | :------------------------------------------------- | :------------------------------------: | :----------------- | :------------: | :------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------: |
| `DSK-001` | Google Chrome vs Microsoft Edge vs Mozilla Firefox | `1366x768` و `1920x1080` و `2560x1440` | `/` و `/dashboard` |   **طفيفة**    | **لا فرق مرصود** — تطابق تام في البنية والأبعاد والعرض بين المتصفحات الثلاثة (`0` عناصر مقصوصة وبدون تمرير أفقي، وتطابق بايتي بين لقطتي Chrome و Edge). |     مغلقة — لا فرق مرصود      |
| `DSK-002` | Apple Safari                                       |               سطح المكتب               | جميع الشاشات       |   **طفيفة**    | بيئة التنفيذ الحالية تعمل على Windows 11 حيث لا يتوفر Safari رسمياً، وموثّق حسب شرط المهمة (§3.1 «حيث يتاح»).                                             | خارج بيئة نظام التشغيل — موثّق |

## 4. مخرج تشغيل اختبارات Vitest المرتبطة بالقياسات الفعلية

```text
RUN  v2.1.9 C:/Users/hp/UniAxis

 [PASS] src/lib/desktop/desktopCompatibility.test.ts (5 tests) 16ms

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  19:52:18
   Duration  809ms (transform 120ms, setup 0ms, collect 55ms, tests 16ms, environment 0ms, prepare 326ms)


The CJS build of Vite's Node API is deprecated. See https://vite.dev/guide/troubleshooting.html#vite-cjs-node-api-deprecated for more details.
```

## 5. Technical Audit Telemetry Log (Playwright Cross-Browser Measurements)

Repository: Farisatif/UniAxis | Command: npm run test:desktop | ExecutedAt: 2026-12-09T16:52:15.993Z
Browsers Audited (3): Google Chrome, Microsoft Edge, Mozilla Firefox (Apple Safari macOS-only)
Built Routes Audited (2): / and /dashboard | Resolutions (3): 1366x768, 1920x1080, 2560x1440 | Matrix Rows: 18
Unbuilt Routes Audited (5): /login, /attendance, /results, /requests, /reports (all HTTP 404)
Zoom Checks: 125% and 150% PASS | Print Media Check: PASS | Keyboard Tab Navigation: PASS

- [chrome][/][1366x768] scrollWidth=1366, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [chrome][/][1920x1080] scrollWidth=1920, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [chrome][/][2560x1440] scrollWidth=2560, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [chrome][/dashboard][1366x768] scrollWidth=1366, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=artifacts/desktop/desktop-chrome-1366x768.png
- [chrome][/dashboard][1920x1080] scrollWidth=1920, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=artifacts/desktop/desktop-chrome-1920x1080.png
- [chrome][/dashboard][2560x1440] scrollWidth=2560, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [edge][/][1366x768] scrollWidth=1366, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [edge][/][1920x1080] scrollWidth=1920, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [edge][/][2560x1440] scrollWidth=2560, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [edge][/dashboard][1366x768] scrollWidth=1366, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=artifacts/desktop/desktop-edge-1366x768.png
- [edge][/dashboard][1920x1080] scrollWidth=1920, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=artifacts/desktop/desktop-edge-1920x1080.png
- [edge][/dashboard][2560x1440] scrollWidth=2560, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [firefox][/][1366x768] scrollWidth=1366, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [firefox][/][1920x1080] scrollWidth=1920, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [firefox][/][2560x1440] scrollWidth=2560, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [firefox][/dashboard][1366x768] scrollWidth=1366, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=artifacts/desktop/desktop-firefox-1366x768.png
- [firefox][/dashboard][1920x1080] scrollWidth=1920, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=artifacts/desktop/desktop-firefox-1920x1080.png
- [firefox][/dashboard][2560x1440] scrollWidth=2560, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none

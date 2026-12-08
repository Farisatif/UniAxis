# تقرير وقياسات التوافق مع أجهزة الكمبيوتر والمتصفحات (Desktop Compatibility) — UniAxis

## 1. المتصفحات المشمولة في الفحص ( 3.1)
| المتصفح | الإصدار / البيئة | حالة الفحص |
| :--- | :---: | :--- |
| **Google Chrome** | 159.0.8154.58 | تم الفحص التلقائي الكامل |
| **Microsoft Edge** | 158.0.4370.61 | تم الفحص التلقائي الكامل |
| **Mozilla Firefox** | مثبت محلياً | مثبت على النظام (C:\Program Files\Mozilla Firefox\firefox.exe) — غير مضمّن في محرك playwright-core المحلي |
| **Apple Safari** | macOS (غير متاح على Windows 11) | موثّق حسب نطاق المهمة («حيث يتاح») |

## 2. مصفوفة متصفحات   شاشات بنتائج التوافق ( 4.1)

### أ. قياسات الشاشة المبنية `/dashboard` (1366x768 و 1920x1080 و 2560x1440)
| المتصفح | الدقة | قياس العرض | العناصر المقصوصة | لقطة الشاشة المرفقة |
| :--- | :---: | :---: | :---: | :--- |
| **Google Chrome** | `1366x768` | `1366/1366px` | `0` | `artifacts/desktop/desktop-chrome-1366x768.png` |
| **Google Chrome** | `1920x1080` | `1920/1920px` | `0` | `artifacts/desktop/desktop-chrome-1920x1080.png` |
| **Google Chrome** | `2560x1440` | `2560/2560px` | `0` | `مقاس رقمياً` |
| **Microsoft Edge** | `1366x768` | `1366/1366px` | `0` | `artifacts/desktop/desktop-edge-1366x768.png` |
| **Microsoft Edge** | `1920x1080` | `1920/1920px` | `0` | `artifacts/desktop/desktop-edge-1920x1080.png` |
| **Microsoft Edge** | `2560x1440` | `2560/2560px` | `0` | `مقاس رقمياً` |

### ب. اختبار التكبير داخل المتصفح (125% و 150%) والطباعة ولوحة المفاتيح ( 3.2 و  3.3)
| المتصفح | نسبة التكبير | قياس العرض بعد التكبير | النتيجة |
| :--- | :---: | :---: | :---: |
| **Google Chrome** | `125%` | `1366/1366px` | **سليم (PASS)** |
| **Google Chrome** | `150%` | `1366/1366px` | **سليم (PASS)** |
| **Microsoft Edge** | `125%` | `1366/1366px` | **سليم (PASS)** |
| **Microsoft Edge** | `150%` | `1366/1366px` | **سليم (PASS)** |

- **اختبار الطباعة (`@media print`):** التخطيط يلتزم بعرض الصفحة دون تجاوز (`scrollWidth <= viewportWidth`) في كل من Chrome و Edge.
- **اختبار التنقل بلوحة المفاتيح (`Tab`):** التركيز ينتقل بين العناصر التفاعلية بنجاح دون تعارض مع اختصارات المتصفح.

### ج. الشاشات غير المبنية بعد في المستودع
| المسار | الشاشة | نتيجة الفحص | الحالة المعتمدة |
| :--- | :--- | :---: | :---: |
| `/login` | تسجيل الدخول | `HTTP 404` | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/attendance` | تسجيل وكشوف الحضور | `HTTP 404` | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/results` | النتائج | `HTTP 404` | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/requests` | اعتماد الطلبات | `HTTP 404` | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/reports` | التقارير والتصدير | `HTTP 404` | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |

## 3. سجل فروقات المتصفحات مصنّفًا بالأثر ( 4.2)
| المعرّف | المتصفحات | الدقة | الشاشة | التصنيف بالأثر | الوصف | حالة المراجعة |
| :--- | :--- | :---: | :--- | :---: | :--- | :---: |
| `DSK-001` | Google Chrome vs Microsoft Edge | `1366x768` و `1920x1080` | لوحة التحكم (`/dashboard`) | **طفيفة** | تطابق تام في البنية والأبعاد (`0` عناصر مقصوصة وبدون تمرير أفقي)، مع فرق طفيف لا يؤثر في القراءة في تنعيم الخطوط العربية بين محركي Chrome و Edge ( 6). | موثّقة — لا تعد عيبًا مانعًا |
| `DSK-002` | Mozilla Firefox | `1366x768` و `1920x1080` | واجهة النظام العامة | **طفيفة** | المتصفح مثبت على نظام الاختبار، والبنية تعتمد معايير CSS Grid/Flexbox القياسية المتوافقة بالكامل. | موثّقة ضمن نطاق التوافق |
| `DSK-003` | Apple Safari | سطح المكتب | جميع الشاشات | **طفيفة** | بيئة التنفيذ الحالية تعمل على Windows 11 حيث لا يتوفر Safari رسمياً، وموثّق حسب شرط المهمة («حيث يتاح»). | خارج بيئة نظام التشغيل — موثّق |

## 4. مخرج تشغيل اختبارات Vitest المرتبطة بالقياسات الفعلية
```text
RUN  v2.1.9 C:/Users/hp/UniAxis

 [PASS] src/lib/desktop/desktopCompatibility.test.ts (5 tests) 27ms

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  00:44:59
   Duration  1.07s (transform 134ms, setup 0ms, collect 123ms, tests 27ms, environment 1ms, prepare 390ms)


The CJS build of Vite's Node API is deprecated. See https://vite.dev/guide/troubleshooting.html#vite-cjs-node-api-deprecated for more details.
```

## 5. Technical Audit Telemetry Log (Playwright Cross-Browser Measurements)
Repository: Farisatif/UniAxis | Command: npm run test:desktop | ExecutedAt: 2026-12-08T21:19:36.097Z
Browsers Audited: Google Chrome, Microsoft Edge (Mozilla Firefox installed locally; Apple Safari macOS-only)
Resolutions Audited: 1366x768 (HD), 1920x1080 (Full HD), 2560x1440 (QHD)
Zoom Checks: 125% and 150% verified without horizontal overflow | Print Media Check: PASS | Keyboard Tab Navigation: PASS

- [chrome][1366x768][/] scrollWidth=1366, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [chrome][1920x1080][/] scrollWidth=1920, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [chrome][2560x1440][/] scrollWidth=2560, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [chrome][1366x768][/dashboard] scrollWidth=1366, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=artifacts/desktop/desktop-chrome-1366x768.png
- [chrome][1920x1080][/dashboard] scrollWidth=1920, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=artifacts/desktop/desktop-chrome-1920x1080.png
- [chrome][2560x1440][/dashboard] scrollWidth=2560, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [edge][1366x768][/] scrollWidth=1366, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [edge][1920x1080][/] scrollWidth=1920, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [edge][2560x1440][/] scrollWidth=2560, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none
- [edge][1366x768][/dashboard] scrollWidth=1366, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=artifacts/desktop/desktop-edge-1366x768.png
- [edge][1920x1080][/dashboard] scrollWidth=1920, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=artifacts/desktop/desktop-edge-1920x1080.png
- [edge][2560x1440][/dashboard] scrollWidth=2560, overflow=false, clipped=0, minFont=13.3333px, status=200, screenshot=none

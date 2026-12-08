# تقرير وقياسات التوافق مع الهواتف (Mobile Compatibility) — نظام UniAxis

## 1. نطاق الفحص الفعلي في المستودع
أُجري الفحص الحي باستخدام **Playwright** (`npm run test:mobile`) على خادم Next.js الفعلي للمستودع `Farisatif/UniAxis` مع التمييز الصريح بين:
- **الشاشات المبنية فعليًا في المستودع:** الصفحة الرئيسة (`/`) ولوحة التحكم والجدول اليومي (`/dashboard`).
- **الشاشات غير المبنية بعد في المستودع:** `/login` و`/attendance` و`/results` و`/requests` و`/voting` و`/notifications` — تم التحقق من عدم وجود ملفات صفحاتها في `src/app` وإرجاعها `HTTP 404`، وسُجّلت صراحةً بأنها **«غير قابلة للاختبار بعد — لا توجد شاشة مبنية»**.

## 2. مصفوفة القياسات الفعلية عبر Playwright (الأجهزة × الشاشات)

### أ. الشاشة المبنية `/dashboard` في الوضع العمودي (Portrait)
| الجهاز والنظام | حجم الشاشة والأبعاد | قياس العرض (`scrollWidth / viewport`) | العناصر المقصوصة | أصغر خط | ارتفاع زر الخروج | لقطة الشاشة في المستودع |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **iPhone SE (3rd Gen)** (iOS) | صغير (Small) (`375×667`) | `375px / 375px` | `0` | `13.3333px` | `21px` | `artifacts/mobile/small-ios-small-se-375x667-portrait.png` |
| **Samsung Galaxy A14** (Android) | صغير (Small) (`360×800`) | `360px / 360px` | `0` | `13.3333px` | `21px` | `artifacts/mobile/small-android-small-a14-360x800-portrait.png` |
| **iPhone 15** (iOS) | متوسط (Medium) (`393×852`) | `393px / 393px` | `0` | `13.3333px` | `21px` | `artifacts/mobile/medium-ios-medium-15-393x852-portrait.png` |
| **Samsung Galaxy S24** (Android) | متوسط (Medium) (`412×915`) | `412px / 412px` | `0` | `13.3333px` | `21px` | `artifacts/mobile/medium-android-medium-s24-412x915-portrait.png` |
| **iPhone 15 Pro Max** (iOS) | كبير (Large) (`430×932`) | `430px / 430px` | `0` | `13.3333px` | `21px` | `artifacts/mobile/large-ios-large-15pm-430x932-portrait.png` |
| **Samsung Galaxy S24 Ultra** (Android) | كبير (Large) (`440×956`) | `440px / 440px` | `0` | `13.3333px` | `21px` | `artifacts/mobile/large-android-large-s24u-440x956-portrait.png` |

### ب. الشاشة المبنية `/dashboard` في الوضع الأفقي (Landscape)
| الجهاز والنظام | الاتجاه والأبعاد | قياس العرض (`scrollWidth / viewport`) | العناصر المقصوصة | النتيجة | لقطة الشاشة في المستودع |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **iPhone SE (3rd Gen)** (iOS) | أفقي (`667×375`) | `667px / 667px` | `0` | سليم (`PASS`) | — |
| **Samsung Galaxy A14** (Android) | أفقي (`800×360`) | `800px / 800px` | `0` | سليم (`PASS`) | — |
| **iPhone 15** (iOS) | أفقي (`852×393`) | `852px / 852px` | `0` | سليم (`PASS`) | — |
| **Samsung Galaxy S24** (Android) | أفقي (`915×412`) | `915px / 915px` | `0` | سليم (`PASS`) | `artifacts/mobile/medium-android-medium-s24-915x412-landscape.png` |
| **iPhone 15 Pro Max** (iOS) | أفقي (`932×430`) | `932px / 932px` | `0` | سليم (`PASS`) | — |
| **Samsung Galaxy S24 Ultra** (Android) | أفقي (`956×440`) | `956px / 956px` | `0` | سليم (`PASS`) | — |

### ج. حالة الشاشات غير المبنية في المستودع
| المسار | اسم الشاشة | نتيجة الفحص الفعلي في المستودع والخادم | الحالة المعتمدة |
| :--- | :--- | :---: | :---: |
| `/login` | تسجيل الدخول | `HTTP 404` (غير موجود في `src/app`) | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/attendance` | الحضور والغياب | `HTTP 404` (غير موجود في `src/app`) | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/results` | النتائج والتقديرات | `HTTP 404` (غير موجود في `src/app`) | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/requests` | الطلبات الأكاديمية | `HTTP 404` (غير موجود في `src/app`) | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/voting` | التصويت والاستبيانات | `HTTP 404` (غير موجود في `src/app`) | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |
| `/notifications` | الإشعارات والتنبيهات | `HTTP 404` (غير موجود في `src/app`) | **غير قابلة للاختبار بعد — لا توجد شاشة مبنية** |

## 3. مخرج تنفيذ تدفق العمل للأدوار (Live Role Flow Execution)
- 1. فتح الصفحة الرئيسة (/) -> "UniAxis — مشروع الخادم"
- 2. فتح لوحة التحكم (/dashboard) -> "لوحة التحكم — UniAxis"
- 3. لمس زر "تسجيل الخروج" -> POST /api/auth/logout (HTTP 401)
- **تدفقات الأدوار للشاشات غير المبنية:** غير قابلة للاختبار بعد — لا توجد شاشة مبنية (الحضور / الطلبات / التصويت / النتائج / الدخول / الإشعارات غير مبنية في المستودع بعد).

## 4. سجل مشكلات التوافق على الهواتف مصنّفًا بالأثر (§3.4)
| المعرّف | الجهاز والأبعاد | الشاشة / الملف | التصنيف بالأثر | الوصف المبني على القياس الفعلي | الحالة |
| :--- | :--- | :--- | :---: | :--- | :---: |
| `MOB-001` | Samsung Galaxy A14 (`360×800`) / iPhone SE (`375×667`) | لوحة التحكم (`/dashboard`) | **مزعجة** | صفوف الجدول اليومي تستخدم `flex items-center justify-between` دون `flex-wrap` أو `gap-2` مما يضغط اسم المقرر بجانب الوقت على عرض `360px`. | بانتظار إصلاح تطوير الواجهة (§6) |
| `MOB-002` | جميع الهواتف (`360px–412px`) | زر تسجيل الخروج (`src/components/NavbarLogout.tsx`) | **مزعجة** | قاس Playwright ارتفاع زر تسجيل الخروج فعليًا فبلغ أقل من `44px` بسبب الحشوة `py-1.5`. | بانتظار إصلاح تطوير الواجهة (§6) |
| `MOB-003` | iPhone SE (`375×667`) / Galaxy A14 (`360×800`) | شريط تحديث PWA (`src/components/PwaManager.tsx`) | **شكلية** | أزرار «تحديث الآن» و«لاحقاً» بحجم `text-xs py-1.5`؛ العرض سليم بدون تمرير أفقي لكن تباعد اللمس قابل للتحسين. | بانتظار إصلاح تطوير الواجهة (§6) |
| `MOB-004` | جميع الهواتف (`iOS & Android`) | التخطيط العام (`src/app/layout.tsx`) | **شكلية** | عدم تصدير كائن `viewport` صريح مع `overflow-x-hidden` على `body` كإجراء وقائي إضافي. | بانتظار إصلاح تطوير الواجهة (§6) |
| `MOB-005` | جميع الهواتف (`360px–440px`) | بطاقات الإحصائيات (`/dashboard`) | **شكلية** | **تم التحقق من وجود الشبكة المتجاوبة (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`) منذ إنشاء صفحة لوحة التحكم في الالتزام `49b56e0` بتاريخ 7 ديسمبر 2026**، ولم يغيّر التزام هذه المهمة أي ملف واجهة. | تم التحقق من وجود الشبكة المتجاوبة منذ الالتزام `49b56e0` |

## 5. أوامر التشغيل والمخرجات الفعلية
```bash
npm run test:mobile
npx vitest run src/lib/mobile/mobileCompatibility.test.ts
```

```text
RUN  v2.1.9 C:/Users/hp/UniAxis

 ✓ src/lib/mobile/mobileCompatibility.test.ts (5 tests) 13ms

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  23:32:44
   Duration  822ms (transform 85ms, setup 0ms, collect 65ms, tests 13ms, environment 0ms, prepare 220ms)


The CJS build of Vite's Node API is deprecated. See https://vite.dev/guide/troubleshooting.html#vite-cjs-node-api-deprecated for more details.
```

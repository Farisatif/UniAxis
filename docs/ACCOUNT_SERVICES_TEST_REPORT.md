# تقرير اختبارات الوحدة — خدمات الحسابات (UniAxis)

- **الفرع:** `feat/account-services-unit-tests`
- **الأداة:** `vitest` (v2.1.9) ببيانات مصنّعة معزولة بالكامل (`vi.mock`) دون أي بيانات حقيقية أو تعديل على كود الخدمات أو الشاشات.
- **النتيجة الإجمالية:** **14 ملف اختبار ناجح (14/14)** — **104 اختبارات ناجحة (104/104)** — **0 فاشلة**.

## 1. ملخص التغطية حسب الأولوية

| الأولوية | الخدمة | ملفات الاختبار | عدد الاختبارات | النتيجة |
| :--- | :--- | :--- | :---: | :---: |
| 1 | **تسجيل الدخول** | `src/app/api/auth/login/route.test.ts`، `src/lib/auth/loginAdapter.test.ts`، `src/lib/auth/loginForm.test.ts`، `src/lib/auth/rateLimit.test.ts`، `src/lib/auth/identity.test.ts` | 56 | ناجح (56/56) |
| 2 | **كلمات المرور وإعادة التعيين** | `src/lib/auth/password.test.ts`، `src/app/api/admin/users/[id]/reset-password/route.test.ts` | 7 | ناجح (7/7) |
| 3 | **تعطيل الحساب وتفعيله** | `src/app/api/admin/users/[id]/status/route.test.ts` | 4 | ناجح (4/4) |
| 4 | **إنشاء الحساب وتحديثه وربط الأدوار الستة** | `src/services/user.service.test.ts`، `src/app/api/admin/users/route.test.ts`، `src/app/api/admin/users/[id]/route.test.ts` | 22 | ناجح (22/22) |
| 5 | **تسجيل الخروج والجلسات** | `src/app/api/auth/logout/route.test.ts`، `src/lib/auth/session.test.ts`، `src/lib/auth/sessionStore.test.ts` | 15 | ناجح (15/15) |
| **الإجمالي** | — | **14 ملفاً** | **104** | **104/104 (100%)** |

## 2. التحقق من الحالات الإلزامية الصريحة

- **منع الحساب المعطّل من الدخول:** مُغطَّى في `login/route.test.ts` (يرجع `403 ACCOUNT_DISABLED` ولا يزيد عدّاد المحاولات).
- **تكرار البريد الإلكتروني / اسم المستخدم:** مُغطَّى في `admin/users/route.test.ts` (`POST`) و`admin/users/[id]/route.test.ts` (`PATCH`) بإرجاع `409 CONFLICT`.
- **ربط الأدوار الستة عند إنشاء الحساب:** مُغطَّى في `admin/users/route.test.ts` لكل من: `student`, `doctor`, `secretary`, `department_supervisor`, `department_head`, `system_admin`.
- **تعطيل الحساب وتفعيله:** مُغطَّى في `admin/users/[id]/status/route.test.ts` (`disabled`, `active`, رفض أي حالة أخرى بـ `422`, وإرجاع `404` لغير الموجود).
- **إعادة تعيين كلمة المرور:** مُغطَّى في `admin/users/[id]/reset-password/route.test.ts` (نجاح بكلمة مرور صالحة، ورفض الغائبة بـ `422`).
- **انتهاء الجلسة عند تسجيل الخروج:** مُغطَّى في `logout/route.test.ts` و`session.test.ts` و`sessionStore.test.ts`.
- **حالات حدّية لكل خدمة:** تشمل القيم الفارغة/غير النصية، الحدود الدنيا والقصوى لكلمة المرور، تجاهل قيم `status`/`sortBy` غير المعروفة، وتجاوز حد المحاولات (`429 RATE_LIMITED`).

## 3. سجل العيوب المكتشفة

- **عدد العيوب المفتوحة في طبقة خدمات الحسابات المختبرة:** `0`.
- **ملاحظة غير معطّلة:** ملف `src/app/api/auth/login/route.test.ts` يظهر تحذير `JSON مشوّه` في `stderr` ضمن اختبار حالة الفشل المتوقعة (سلوك مقصود للتحقق من معالجة الأخطاء).
- تم التأكد من عدم تعديل أي ملف في كود الخدمات أو الشاشات؛ التغييرات تقتصر على ملفات الاختبارات الأربعة الجديدة وهذا التقرير فقط.

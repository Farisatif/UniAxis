@'
# خريطة ربط الخدمات — UniAxis (بيئة الإنتاج)

تاريخ التوثيق: 2026-12-25
الفرع: `docs/service-integration-map`
حالة المهمة: موثّق — بانتظار إدخال مفتاحَي Supabase على Vercel من قِبل مالك الحسابات.

## 1. المكونات وعناوين الاتصال (Environment Map)

| المكون | العنوان / المعرّف | الحالة | ملاحظات |
| --- | --- | --- | --- |
| الواجهة الأمامية (Frontend) | `https://uni-axis.vercel.app` | تعمل | تعرض الواجهات `/login`, `/dashboard`, `/student`, `/secretary`, `/doctors`, `/students` |
| مشروع Vercel | `uni-axis` (فريق `fares77808-8834`) | مربوط | أُعيد نشره من `main` بعد ربطه بصف تشغيل الإنتاج |
| فحص سلامة الخادم | `GET https://uni-axis.vercel.app/api/health` | يعمل | يرجع `{"service":"uniaxis-backend","status":"ok","version":"0.1.0"}` |
| قاعدة البيانات والمصادقة | Supabase (مشروع الفريق) | متصلة جزئياً | `NEXT_PUBLIC_SUPABASE_URL` مضبوط على Vercel |
| تسجيل الدخول | `POST https://uni-axis.vercel.app/api/auth/login` | `500 Internal Server Error` | بانتظار مفتاحَي Supabase في Vercel |

## 2. متغيرات البيئة على Vercel (Production & Preview)

| المتغير | الحالة | المسؤول عن الإدخال |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | مضبوط | الإدارة / الوكيل |
| `AUTH_SECRET` | مضبوط (قيمة جديدة) | الإدارة / الوكيل |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **معلّق** | مالك الحسابات (يُدخل مباشرة من Supabase إلى Vercel) |
| `SUPABASE_SERVICE_ROLE_KEY` | **معلّق** | مالك الحسابات (يُدخل مباشرة من Supabase إلى Vercel) |

> **تنبيه أمني:** لا تُلصق أي مفاتيح أو كلمات مرور في المستودع أو في أي محادثة.

## 3. تقرير التحقق والتدفقات المتكاملة

1. **فحص الواجهة والخادم (`/api/health`):**
   - النتيجة: نجاح (`status: ok`، `version: 0.1.0`).
2. **فحص قاعدة بيانات المستخدمين (Supabase Auth):**
   - الحالة الأولية: `0 users` في `Authentication → Users`.
   - الإجراء: إنشاء حساب اختبار واحد مفعّل (`Auto Confirm`) للتحقق الحي: `g7g11110@gmail.com` (دون تضمين كلمة المرور).
3. **فحص تسجيل الدخول الحي (`/login`):**
   - النتيجة: فشل مع رسالة «تعذّر الاتصال، حاول مرة أخرى».
   - استجابة الخادم: `POST https://uni-axis.vercel.app/api/auth/login → 500 (Internal Server Error)`.
   - السبب الجذري المؤكد: مشروع Vercel `uni-axis` كان بدون متغيرات بيئة (`0` متغير). تم ضبط `NEXT_PUBLIC_SUPABASE_URL` و`AUTH_SECRET`، ويبقى إدخال `NEXT_PUBLIC_SUPABASE_ANON_KEY` و`SUPABASE_SERVICE_ROLE_KEY` ثم إعادة نشر واحدة ليعمل الدخول.

## 4. بنود خارج الإنجاز الفعلي حالياً (للتصريح الشفاف عند التسليم)

- **مصادقة الإنتاج وتدفق القراءة/الكتابة المصادَق من الواجهة:** متوقف على إدخال مفتاحَي Supabase في Vercel وإعادة النشر.
- **خدمة البريد (SMTP) وتخزين الملفات والمرفقات:** غير مربوطة ضمن بيئة الإنتاج الحالية؛ يجب تأكيد إعداداتها ومفاتيحها من مالك الحسابات عند الحاجة.
'@ | Set-Content -Path "docs/SERVICE_INTEGRATION_MAP.md" -Encoding UTF8
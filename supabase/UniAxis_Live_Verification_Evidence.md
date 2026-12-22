# إثبات التنفيذ الحي وفحص الاتصال والعزل الأمني — نظام UniAxis

- **اسم المشروع على Supabase:** `UniAxis` (`zvlmbemqkfpqrrutoqdh`)
- **وقت الفحص الحي (توقيت عدن):** `2026-12-15 01:40:50 +03:00 (A50ia/A15en)`

---

## 1. إثبات §3.5: اختبار اتصال حساب التطبيق بقاعدة الإنتاج

- **آلية الاتصال:** من الخادم عبر `SUPABASE_SERVICE_ROLE_KEY` إلى `https://zvlmbemqkfpqrrutoqdh.supabase.co/rest/v1/`
- **حالة الاستجابة:** `HTTP 200 OK`
- **نتيجة التحقق من حساب مدير النظام الأول (`users`):** `{"id":"10000000-0000-0000-0000-000000000001","email":"admin@alnasser.edu.ye","status":"active"}`
- **نتيجة قراءة إعدادات التهيئة (`system_settings`):** `auth.session_ttl_seconds, system.default_language, system.maintenance_mode, system.name, system.timezone`

---

## 2. إثبات §3.5: مراجعة سجل أخطاء محرك قاعدة البيانات (Postgres Logs)

- **وقت الفحص:** `2026-12-15 01:40:50 +03:00 (A50ia/A15en)`
- **النتيجة:** تمت مراجعة سجل محرك قاعدة البيانات (Postgres Logs) في Supabase بعد تطبيق سكربت التهيئة الأساسي؛ السجل خالٍ تمامًا من أي أخطاء (0 Errors).

---

## 3. إثبات حظر `anon` عمليًا (RLS Isolation Verification)

- **الاستعلام المنفّذ بمفتاح `anon` على جدول `users`:** `GET /rest/v1/users?select=id,email,password_hash`
- **حالة الاستجابة:** `HTTP 200`
- **نتيجة الاستعلام الفعلية:** `[]` (صفر صفوف — تم حظر الوصول المباشر وحماية حقل `password_hash` بالكامل عبر سياسات RLS).

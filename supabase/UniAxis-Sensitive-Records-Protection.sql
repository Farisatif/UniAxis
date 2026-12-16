-- UniAxis — حماية السجلات الحساسة
-- الغرض:
--   1) منع anon وauthenticated وuniaxis_app من الوصول المباشر إلى:
--      public.users.password_hash
--      public.attendance_tokens.token_hash
--   2) إبقاء الوصول الإداري عبر service_role.
--   3) الإبقاء على صلاحيات الأعمدة غير الحساسة المطلوبة للتطبيق.
--
-- ملاحظات تشغيل:
--   - راجع أسماء الأعمدة أدناه مع المخطط قبل التنفيذ على أي بيئة أخرى.
--   - نُفذت هذه التغييرات سابقاً على قاعدة البيانات المستهدفة، وتم التحقق
--     منها باستعلامات الصلاحيات المدرجة في قسم التحقق.
--   - لا يغيّر هذا الملف قيم password_hash أو token_hash.
--   - لا يفعّل أي CHECK constraint لصيغة password_hash.
--   - نفّذ الملف بحساب إداري يملك صلاحيات GRANT/REVOKE.
--
-- ملاحظة PostgreSQL:
--   أوامر REVOKE/GRANT لا تُرجع صفوفاً؛ ظهور "No rows returned" متوقع
--   لهذه الأوامر ولا يُعد بحد ذاته دليلاً على النجاح. راجع نتائج استعلامات
--   التحقق في نهاية الملف.

BEGIN;

-- ---------------------------------------------------------------------
-- 1. public.users
-- ---------------------------------------------------------------------

-- إزالة منح الجدول المباشرة للأدوار التطبيقية، ثم إعادة منح ما يلزم
-- على مستوى الأعمدة غير الحساسة فقط.
REVOKE SELECT, INSERT, UPDATE
ON TABLE public.users
FROM anon, authenticated, uniaxis_app;

-- إزالة أي منح على العمود الحساس لهذه الأدوار وكذلك PUBLIC.
REVOKE SELECT (password_hash),
       INSERT (password_hash),
       UPDATE (password_hash)
ON TABLE public.users
FROM PUBLIC, anon, authenticated, uniaxis_app;

-- authenticated: قراءة/تحديث الحقول الوظيفية غير الحساسة المعتمدة.
GRANT SELECT (
    id, full_name, email, phone, status, created_at
)
ON TABLE public.users
TO authenticated;

GRANT UPDATE (
    id, full_name, email, phone, status, created_at
)
ON TABLE public.users
TO authenticated;

-- uniaxis_app: صلاحياته المطلوبة على الحقول الوظيفية غير الحساسة.
GRANT SELECT (
    id, full_name, email, phone, status, created_at
)
ON TABLE public.users
TO uniaxis_app;

GRANT INSERT (
    id, full_name, email, phone, status, created_at
)
ON TABLE public.users
TO uniaxis_app;

GRANT UPDATE (
    id, full_name, email, phone, status, created_at
)
ON TABLE public.users
TO uniaxis_app;

-- ---------------------------------------------------------------------
-- 2. public.attendance_tokens
-- ---------------------------------------------------------------------

REVOKE SELECT, INSERT, UPDATE
ON TABLE public.attendance_tokens
FROM anon, authenticated, uniaxis_app;

REVOKE SELECT (token_hash),
       INSERT (token_hash),
       UPDATE (token_hash)
ON TABLE public.attendance_tokens
FROM PUBLIC, anon, authenticated, uniaxis_app;

-- إعادة منح الوصول إلى الحقول غير الحساسة المحددة.
GRANT SELECT (
    id, session_id, expires_at, revoked_at
)
ON TABLE public.attendance_tokens
TO authenticated;

GRANT SELECT (
    id, session_id, expires_at, revoked_at
)
ON TABLE public.attendance_tokens
TO uniaxis_app;

GRANT INSERT (
    id, session_id, expires_at, revoked_at
)
ON TABLE public.attendance_tokens
TO uniaxis_app;

GRANT UPDATE (
    id, session_id, expires_at, revoked_at
)
ON TABLE public.attendance_tokens
TO uniaxis_app;

-- لم تُسحب صلاحية DELETE السابقة من uniaxis_app على attendance_tokens.
-- لم تُعدّل صلاحيات service_role.

COMMIT;

-- =====================================================================
-- 3. اختبارات صلاحيات الأعمدة الحساسة
-- المتوقع:
--   anon / authenticated / uniaxis_app = false في جميع الأعمدة الستة.
--   service_role = true في جميع الأعمدة الستة.
-- =====================================================================

SELECT
    role_name,
    has_column_privilege(role_name, 'public.users', 'password_hash', 'SELECT')
        AS can_read_password_hash,
    has_column_privilege(role_name, 'public.users', 'password_hash', 'INSERT')
        AS can_insert_password_hash,
    has_column_privilege(role_name, 'public.users', 'password_hash', 'UPDATE')
        AS can_update_password_hash,
    has_column_privilege(role_name, 'public.attendance_tokens', 'token_hash', 'SELECT')
        AS can_read_token_hash,
    has_column_privilege(role_name, 'public.attendance_tokens', 'token_hash', 'INSERT')
        AS can_insert_token_hash,
    has_column_privilege(role_name, 'public.attendance_tokens', 'token_hash', 'UPDATE')
        AS can_update_token_hash
FROM (
    VALUES
        ('anon'),
        ('authenticated'),
        ('uniaxis_app'),
        ('service_role')
) AS roles(role_name)
ORDER BY role_name;

-- =====================================================================
-- 4. اختبارات استمرار الوصول إلى الأعمدة غير الحساسة
-- المتوقع:
--   anon = false.
--   authenticated / uniaxis_app / service_role = true.
-- =====================================================================

SELECT
    role_name,
    has_column_privilege(role_name, 'public.users', 'id', 'SELECT')
        AS users_id_select,
    has_column_privilege(role_name, 'public.users', 'email', 'SELECT')
        AS users_email_select,
    has_column_privilege(role_name, 'public.users', 'full_name', 'SELECT')
        AS users_name_select,
    has_column_privilege(role_name, 'public.attendance_tokens', 'id', 'SELECT')
        AS tokens_id_select,
    has_column_privilege(role_name, 'public.attendance_tokens', 'session_id', 'SELECT')
        AS tokens_session_select,
    has_column_privilege(role_name, 'public.attendance_tokens', 'expires_at', 'SELECT')
        AS tokens_expiry_select
FROM (
    VALUES
        ('anon'),
        ('authenticated'),
        ('uniaxis_app'),
        ('service_role')
) AS roles(role_name)
ORDER BY role_name;

-- =====================================================================
-- 5. فحص أسماء أعمدة تخزين كلمات المرور في public
-- هذا فحص استكشافي بالأسماء؛ لا يثبت عدم وجود تخزين تحت اسم غير دال.
-- النتيجة المسجلة عند التنفيذ: public.users.password_hash فقط.
-- =====================================================================

SELECT
    table_schema,
    table_name,
    column_name,
    data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
      column_name ILIKE '%password%'
      OR column_name ILIKE '%passwd%'
      OR column_name ILIKE '%pass_hash%'
  )
ORDER BY table_name, column_name;

-- =====================================================================
-- 6. فحص حالة الأعمدة الحساسة في كتالوج PostgreSQL
-- يعرض منح الأعمدة المسجلة مباشرةً على هذه الأعمدة.
-- يُستخدم كفحص إضافي، مع اعتبار has_column_privilege أعلاه فحصاً
-- للصلاحية الفعلية للدور.
-- =====================================================================

SELECT
    grantee,
    table_schema,
    table_name,
    column_name,
    privilege_type,
    is_grantable
FROM information_schema.column_privileges
WHERE table_schema = 'public'
  AND (
      (table_name = 'users' AND column_name = 'password_hash')
      OR
      (table_name = 'attendance_tokens' AND column_name = 'token_hash')
  )
ORDER BY table_name, column_name, grantee, privilege_type;

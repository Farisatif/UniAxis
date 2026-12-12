-- UniAxis — تفعيل Row Level Security (RLS) على كل جداول public
-- موجة إصلاح المدير 2026-12-13 (Wave B): RLS لم يكن مبدوءًا على 54 جدولًا،
-- ومفتاح anon كان الطريق الوحيد المفتوح نظريًا لأي قراءة عبر PostgREST.
--
-- ما يفعله هذا الملف:
--   1) دوال مساعدة تقرأ هوية التطبيق من مطالبات JWT (sub = users.id،
--      app_role = دور SRS) — بلا أي سرّ مكتوب.
--   2) تفعيل RLS على كل جدول في مخطط public ديناميكيًا (لا قائمة ثابتة
--      تنحرف عن الحي): الافتراضي بعدها الرفض الكامل لـ anon وauthenticated
--      ما لم توجد سياسة تسمح.
--   3) سياسة مدير نظام (app_role = 'admin') وصول كامل على كل جدول.
--   4) سياسات وصول ذاتي حيث الملكية غير ملتبسة (صف المستخدم نفسه،
--      روابط أدواره وأقسامه، ملف الطالب/المدرّس، إشعاراته، وسجلاته
--      الطلابية عبر students.user_id) — كل سياسة محروسة بفحص وجود
--      الجدول والعمود، فتُتخطى بتنبيه إن غابا ولا ينهار السكربت.
--   5) قراءة البيانات المرجعية (أدوار/أقسام/برامج/فصول/مقررات/قاعات)
--      لحامل مطالبة sub فقط.
--
-- ما لا يفعله — قرارات معلّقة عند فارس، بلا اختراع:
--   - PK-01: معنى user_roles.scope_id وإلزاميته غير محسوم؛ السياسات هنا
--     لا تفسّر scope_id ولا تلمسه. سياسات نطاق القسم/البرنامج تنتظر حسمه.
--   - أدوار SRS خمسة أم ستة (السكرتارية) غير محسوم؛ سياسات السكرتارية
--     والمشرف ورئيس القسم لم تُكتب حتى يُحسم العدد وصلاحيات كل دور.
--   - مطالبة app_role غير صادرة بعد: رمز التطبيق الحالي يحمل sub/sid
--     فقط، فسياسات الدور خاملة حتى يضيف إصدار الرمز مطالبة app_role
--     (أو يُعتمد Supabase Auth). الخمول آمن: الرفض هو الافتراضي.
--
-- ملاحظات تشغيل:
--   - service_role يتجاوز RLS بتصميم Supabase — مسار الدخول الخادمي
--     (قراءة users وكتابة audit_logs) لا يتأثر.
--   - ENABLE فقط بلا FORCE: مالك الجداول (postgres عبر محرر SQL) يبقى
--     قادرًا على مهام الأعضاء التطبيقية؛ FORCE قرار لاحق بعد استقرار
--     السياسات.
--   - آمن لإعادة التشغيل: كل خطوة idempotent (CREATE OR REPLACE /
--     DROP POLICY IF EXISTS قبل الإنشاء).
--   - التراجع: ALTER TABLE ... DISABLE ROW LEVEL SECURITY لكل جدول،
--     أو حذف السياسات بأسمائها أدناه — لا حذف بيانات في أي خطوة.
--
-- التطبيق: لصق كامل في Supabase SQL Editor لمشروع UniAxis
-- (ref zvlmbemqkfpqrrutoqdh) ثم تشغيل استعلامات التحقق في ذيل الملف.

-- ---------------------------------------------------------------------------
-- 1) دوال هوية التطبيق من مطالبات JWT
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.current_app_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(
    current_setting('request.jwt.claims', true)::jsonb ->> 'sub',
    ''
  )::uuid
$$;

CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(
    current_setting('request.jwt.claims', true)::jsonb ->> 'app_role',
    ''
  )
$$;

COMMENT ON FUNCTION public.current_app_user_id() IS
  'UniAxis: معرّف مستخدم التطبيق من مطالبة sub في JWT (users.id) أو NULL.';
COMMENT ON FUNCTION public.current_app_role() IS
  'UniAxis: دور SRS من مطالبة app_role في JWT أو NULL — خاملة حتى يصدرها إصدار الرمز.';

-- ---------------------------------------------------------------------------
-- 2) تفعيل RLS على كل جداول public + سياسة مدير النظام
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  LOOP
    EXECUTE format(
      'ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',
      t.tablename
    );
    EXECUTE format(
      'DROP POLICY IF EXISTS uniaxis_admin_all ON public.%I',
      t.tablename
    );
    EXECUTE format(
      'CREATE POLICY uniaxis_admin_all ON public.%I '
      'FOR ALL USING (public.current_app_role() = ''admin'') '
      'WITH CHECK (public.current_app_role() = ''admin'')',
      t.tablename
    );
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 3) سياسات الوصول الذاتي والمرجعي — محروسة بوجود الجدول والعمود
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  spec record;
BEGIN
  FOR spec IN
    SELECT * FROM (VALUES
      -- (الجدول، عمود الملكية، نوع السياسة)
      ('users',                'id',         'self_rw'),
      ('user_roles',           'user_id',    'self_read'),
      ('user_departments',     'user_id',    'self_read'),
      ('students',             'user_id',    'self_read'),
      ('instructors',          'user_id',    'self_read'),
      ('notifications',        'user_id',    'self_rw'),
      ('device_registrations', 'user_id',    'self_rw'),
      ('user_sessions',        'user_id',    'self_read')
    ) AS v(tbl, col, kind)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = spec.tbl
        AND column_name = spec.col
    ) THEN
      RAISE NOTICE 'RLS: تخطي % — الجدول أو عمود الملكية % غير موجود', spec.tbl, spec.col;
      CONTINUE;
    END IF;

    EXECUTE format(
      'DROP POLICY IF EXISTS uniaxis_self_select ON public.%I', spec.tbl
    );
    EXECUTE format(
      'CREATE POLICY uniaxis_self_select ON public.%I '
      'FOR SELECT USING (%I = public.current_app_user_id())',
      spec.tbl, spec.col
    );

    IF spec.kind = 'self_rw' THEN
      EXECUTE format(
        'DROP POLICY IF EXISTS uniaxis_self_update ON public.%I', spec.tbl
      );
      EXECUTE format(
        'CREATE POLICY uniaxis_self_update ON public.%I '
        'FOR UPDATE USING (%I = public.current_app_user_id()) '
        'WITH CHECK (%I = public.current_app_user_id())',
        spec.tbl, spec.col, spec.col
      );
    END IF;
  END LOOP;
END $$;

-- سجلات الطالب عبر students.user_id (student_id يشير إلى students.id)
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'student_enrollments',
    'attendance_records',
    'exam_student_assignments',
    'absence_excuses',
    'attendance_appeals'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = tbl
        AND column_name = 'student_id'
    ) THEN
      RAISE NOTICE 'RLS: تخطي % — عمود student_id غير موجود', tbl;
      CONTINUE;
    END IF;

    EXECUTE format(
      'DROP POLICY IF EXISTS uniaxis_student_self_select ON public.%I', tbl
    );
    EXECUTE format(
      'CREATE POLICY uniaxis_student_self_select ON public.%I '
      'FOR SELECT USING (EXISTS ('
      '  SELECT 1 FROM public.students s'
      '  WHERE s.id = %I.student_id'
      '    AND s.user_id = public.current_app_user_id()'
      '))',
      tbl, tbl
    );
  END LOOP;
END $$;

-- بيانات مرجعية: قراءة لحامل مطالبة sub فقط (لا anon)
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'roles',
    'permissions',
    'academic_departments',
    'academic_programs',
    'academic_terms',
    'academic_years',
    'courses',
    'rooms'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_tables
      WHERE schemaname = 'public' AND tablename = tbl
    ) THEN
      RAISE NOTICE 'RLS: تخطي مرجعي % — الجدول غير موجود', tbl;
      CONTINUE;
    END IF;

    EXECUTE format(
      'DROP POLICY IF EXISTS uniaxis_reference_select ON public.%I', tbl
    );
    EXECUTE format(
      'CREATE POLICY uniaxis_reference_select ON public.%I '
      'FOR SELECT USING (public.current_app_user_id() IS NOT NULL)',
      tbl
    );
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 4) تحقق — تُشغَّل بعد التطبيق وتُقارن النتائج
-- ---------------------------------------------------------------------------
-- كل جداول public مفعّلة RLS؟ (المتوقع: صفر صفوف)
--   SELECT tablename FROM pg_tables
--   WHERE schemaname = 'public' AND NOT rowsecurity;
--
-- عدد السياسات لكل جدول:
--   SELECT tablename, count(*) FROM pg_policies
--   WHERE schemaname = 'public' GROUP BY tablename ORDER BY tablename;
--
-- اختبار anon (بمفتاح anon عبر PostgREST): أي SELECT على users يجب أن
-- يعيد صفر صفوف أو خطأ صلاحية — لا بيانات.

-- UniAxis — تطبيق سياسات الوصول القاعدية (تنفيذ إداري 2026-12-16)
-- فوق أساس 04_rls.sql (RLS مفعّل على جداول public الـ54، الافتراضي الرفض).
-- النطاق قاعدي فقط: أدوار PostgreSQL ومنحها. أدوار مستخدمي التطبيق
-- (roles/permissions) خارج هذه المهمة، وسياسات السكرتارية/المشرف تنتظر
-- حسم عدد أدوار SRS (خمسة أم ستة) — لا اختراع هنا. PK-01 لا يُلمس.
-- لا أسرار في هذا الملف: الأدوار NOLOGIN، وكلمات مرور أي حساب دخول
-- تُعيَّن خارج السكربت والمستودع. التطبيق لا يتصل بحساب مالك جذري:
-- مساره الخادمي service_role (يتجاوز RLS بتصميم Supabase، خادمي فقط)
-- أو uniaxis_app عند اعتماد اتصال قاعدي مباشر.
-- آمن لإعادة التشغيل (idempotent)، ولا حذف بيانات في أي خطوة.
-- التطبيق: لصق كامل في Supabase SQL Editor لمشروع UniAxis
-- (ref zvlmbemqkfpqrrutoqdh) ثم استعلامات التحقق في الذيل.

-- ---------------------------------------------------------------------------
-- 1) الأدوار الجماعية بأقل امتياز (NOLOGIN — تُمنح لحسابات دخول خارج الملف)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'uniaxis_app') THEN
    CREATE ROLE uniaxis_app NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'uniaxis_reports') THEN
    CREATE ROLE uniaxis_reports NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'uniaxis_dba') THEN
    CREATE ROLE uniaxis_dba NOLOGIN;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2) سحب المنح الزائدة القائمة: PUBLIC وanon كليًا، وكتابة authenticated
--    منح Supabase الافتراضية تمنح anon/authenticated/service_role كل شيء؛
--    الزائد الفعلي هو anon (لا طريق له أصلًا) وكتابة authenticated خارج
--    سياسات الوصول الذاتي. service_role يبقى كما هو: مسار الخادم الوحيد
--    (قراءة users وكتابة audit_logs عند الدخول) وكسره يكسر الدخول.
-- ---------------------------------------------------------------------------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON ALL TABLES IN SCHEMA public FROM authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
-- قراءة authenticated تبقى لكنها محكومة بـRLS: لا صف إلا بسياسة تسمح.
GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
-- التعديل الذاتي فقط حيث توجد سياسة uniaxis_self_update في 04_rls.sql:
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','notifications','device_registrations'] LOOP
    IF EXISTS (SELECT 1 FROM pg_tables
               WHERE schemaname='public' AND tablename=t) THEN
      EXECUTE format('GRANT UPDATE ON public.%I TO authenticated', t);
    END IF;
  END LOOP;
END $$;

-- الامتيازات الافتراضية للجداول المستقبلية (لمنشئها الحالي postgres):
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT ON TABLES TO authenticated;

-- ---------------------------------------------------------------------------
-- 3) uniaxis_app — التطبيق التشغيلي، جدولًا جدولًا (54 جدولًا)
--    أ) تعريفات نظام وإعدادات: قراءة فقط (التغيير عبر uniaxis_dba/المدير)
--    ب) سجلات لا تُحذف: SELECT/INSERT/UPDATE بلا DELETE
--    ج) تشغيلية: SELECT/INSERT/UPDATE/DELETE
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  -- أ) قراءة فقط
  FOREACH t IN ARRAY ARRAY[
    'roles','permissions','role_permissions','system_settings',
    'academic_departments','academic_years','academic_terms'
  ] LOOP
    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename=t) THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM uniaxis_app', t);
      EXECUTE format('GRANT SELECT ON public.%I TO uniaxis_app', t);
    END IF;
  END LOOP;
  -- ب) سجلات: بلا حذف
  FOREACH t IN ARRAY ARRAY[
    'users','attendance_records','attendance_revisions','absence_excuses',
    'attendance_appeals','audit_logs','audit_changes',
    'exam_student_assignments','poll_votes','sync_operations',
    'sync_conflicts','data_versions','backup_jobs','data_import_jobs',
    'report_jobs','export_artifacts','notification_deliveries'
  ] LOOP
    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename=t) THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM uniaxis_app', t);
      EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO uniaxis_app', t);
    END IF;
  END LOOP;
  -- ج) تشغيلية: حذف مسموح (إلغاء تعيين/حجز/جلسة منتهية…)
  FOREACH t IN ARRAY ARRAY[
    'user_roles','user_departments','user_sessions','external_identities',
    'academic_programs','courses','students','instructors',
    'course_sections','student_enrollments','instructor_assignments',
    'rooms','room_availabilities','room_bookings','room_booking_revisions',
    'lectures','attendance_sessions','attendance_tokens',
    'attendance_policies','instructor_attendances','exams',
    'exam_room_assignments','exam_invigilators','schedule_polls',
    'poll_options','poll_results','schedule_approvals','notifications',
    'sync_checkpoints','device_registrations'
  ] LOOP
    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename=t) THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM uniaxis_app', t);
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO uniaxis_app', t);
    END IF;
  END LOOP;
END $$;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO uniaxis_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE ON TABLES TO uniaxis_app;

-- ---------------------------------------------------------------------------
-- 4) uniaxis_reports — قراءة تقارير فقط، بلا جداول حساسة
--    مستثناة: user_sessions, external_identities, device_registrations,
--    attendance_tokens, audit_logs, audit_changes, users (هوية/جلسات/تدقيق)
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM uniaxis_reports', t);
    IF t NOT IN ('user_sessions','external_identities','device_registrations',
                 'attendance_tokens','audit_logs','audit_changes','users') THEN
      EXECUTE format('GRANT SELECT ON public.%I TO uniaxis_reports', t);
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 5) uniaxis_dba — إدارة القاعدة (NOLOGIN؛ يُمنح مؤقتًا عند الترحيل فقط)
-- ---------------------------------------------------------------------------
GRANT ALL ON ALL TABLES IN SCHEMA public TO uniaxis_dba;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO uniaxis_dba;

-- ---------------------------------------------------------------------------
-- 6) تحقق — تُشغَّل بعد التطبيق وتُقارن بالمصفوفة في وثيقة المهمة
-- ---------------------------------------------------------------------------
-- V1: لا منح لـPUBLIC/anon، ولا كتابة لـauthenticated عدا UPDATE الذاتي،
--     ولا DELETE لـuniaxis_app على جداول السجلات، ولا كتابة للتقارير:
--   SELECT grantee, table_name, privilege_type
--   FROM information_schema.role_table_grants
--   WHERE table_schema='public'
--     AND grantee IN ('uniaxis_app','uniaxis_reports','uniaxis_dba',
--                     'PUBLIC','anon','authenticated')
--   ORDER BY grantee, table_name, privilege_type;
-- V2 عملي (داخل معاملة ثم ROLLBACK، بحساب له عضوية الأدوار أو postgres):
--   SET ROLE uniaxis_reports; SELECT count(*) FROM public.courses; -- مسموح
--   UPDATE public.courses SET id=id;  -- المتوقع: permission denied
--   RESET ROLE; SET ROLE uniaxis_app;
--   DELETE FROM public.attendance_records WHERE false; -- permission denied
--   DELETE FROM public.room_bookings WHERE false;      -- مسموح (0 صف)
--   RESET ROLE; SET ROLE anon;
--   SELECT count(*) FROM public.users; -- permission denied
--   RESET ROLE;

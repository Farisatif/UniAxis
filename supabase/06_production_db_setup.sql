-- UniAxis — إعداد قاعدة بيانات الإنتاج وبيانات التهيئة الأساسية (Database Setup)
-- مشروع Supabase: UniAxis (zvlmbemqkfpqrrutoqdh)

-- 1) ضبط المنطقة الزمنية للقاعدة والأدوار إلى توقيت الجامعة (Asia/Aden)
DO ;
BEGIN
  EXECUTE 'ALTER DATABASE postgres SET timezone TO ''Asia/Aden''';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'تخطي ALTER DATABASE — صلاحية غير متاحة';
END ;;

DO ;
BEGIN
  EXECUTE 'ALTER ROLE postgres SET timezone TO ''Asia/Aden''';
  EXECUTE 'ALTER ROLE authenticator SET timezone TO ''Asia/Aden''';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'تخطي ALTER ROLE — صلاحية غير متاحة';
END ;;

SET TIME ZONE 'Asia/Aden';

-- 2) تنظيف جميع بيانات الاختبار السابقة بالترتيب المرجعي الآمن (Child -> Parent)
DO ;
DECLARE
  v_test_user_ids uuid[];
  v_pass int := 0;
  v_deleted int := 0;
  v_total_deleted int := 0;
  r record;
BEGIN
  SELECT array_agg(id) INTO v_test_user_ids
  FROM public.users
  WHERE email IN (
    'login.test@alnasser.edu.ye',
    'login.disabled@alnasser.edu.ye',
    'uni-axis-test-student@example.invalid',
    'uni-axis-test-instructor@example.invalid'
  )
  OR id::text LIKE '90000000-%';

  IF v_test_user_ids IS NOT NULL THEN
    DELETE FROM public.audit_changes
    WHERE audit_log_id IN (SELECT id FROM public.audit_logs WHERE actor_id = ANY(v_test_user_ids));
    DELETE FROM public.audit_logs WHERE actor_id = ANY(v_test_user_ids);
    DELETE FROM public.user_sessions WHERE user_id = ANY(v_test_user_ids);
    DELETE FROM public.user_roles WHERE user_id = ANY(v_test_user_ids);
    DELETE FROM public.user_departments WHERE user_id = ANY(v_test_user_ids);
  END IF;

  DELETE FROM public.audit_logs WHERE actor_id IS NULL;
  DELETE FROM public.user_roles WHERE role_id::text LIKE '90000000-%' OR role_id = '98b1d2e8-789f-46bb-8860-ecfaa3b3762d';
  DELETE FROM public.role_permissions WHERE role_id::text LIKE '90000000-%' OR permission_id::text LIKE '90000000-%' OR role_id = '98b1d2e8-789f-46bb-8860-ecfaa3b3762d';
  DELETE FROM public.user_departments WHERE department_id::text LIKE '90000000-%' OR department_id = '9bbc7d2f-9b23-4908-bad5-67c463207cf9';

  -- حذف متدرج عبر جميع الجداول من الأبناء إلى الآباء لجميع المعرفات الاختبارية (90000000-...)
  LOOP
    v_pass := v_pass + 1;
    v_total_deleted := 0;

    FOR r IN
      SELECT c.table_name
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name
      WHERE c.table_schema = 'public'
        AND t.table_type = 'BASE TABLE'
        AND c.column_name = 'id'
        AND c.data_type = 'uuid'
      ORDER BY c.table_name
    LOOP
      BEGIN
        EXECUTE format('DELETE FROM public.%I WHERE id::text LIKE ''90000000-%%''', r.table_name);
        GET DIAGNOSTICS v_deleted = ROW_COUNT;
        v_total_deleted := v_total_deleted + v_deleted;
      EXCEPTION WHEN foreign_key_violation THEN
        NULL;
      END;
    END LOOP;

    EXIT WHEN v_total_deleted = 0 OR v_pass >= 15;
  END LOOP;

  IF v_test_user_ids IS NOT NULL THEN
    DELETE FROM public.users WHERE id = ANY(v_test_user_ids);
  END IF;

  DELETE FROM public.academic_departments
  WHERE id = '9bbc7d2f-9b23-4908-bad5-67c463207cf9' OR code = 'TEST';

  DELETE FROM public.roles
  WHERE id = '98b1d2e8-789f-46bb-8860-ecfaa3b3762d' OR name = 'test_role';
END ;;

-- 3) إدخال بيانات التهيئة الأساسية وحساب مدير النظام الأول
INSERT INTO public.roles (id, name, description)
VALUES (
  '10000000-0000-0000-0000-000000000010',
  'admin',
  'مدير النظام — صلاحيات إدارة البنية والإعدادات والمستخدمين والصلاحيات على مستوى النظام'
)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description;

INSERT INTO public.permissions (id, code, description)
VALUES
  ('10000000-0000-0000-0000-000000000101', 'system.manage',   'إدارة إعدادات النظام العامة وحالة التشغيل'),
  ('10000000-0000-0000-0000-000000000102', 'users.manage',    'إنشاء وتفعيل وتعطيل حسابات المستخدمين'),
  ('10000000-0000-0000-0000-000000000103', 'roles.manage',    'إدارة الأدوار والصلاحيات وربطها بالمستخدمين'),
  ('10000000-0000-0000-0000-000000000104', 'academic.manage', 'إدارة البنية الأكاديمية والأقسام والبرامج والفصول'),
  ('10000000-0000-0000-0000-000000000105', 'audit.view',      'الاطلاع على سجلات التدقيق والعمليات الأمنية')
ON CONFLICT (id) DO UPDATE
SET code = EXCLUDED.code,
    description = EXCLUDED.description;

INSERT INTO public.role_permissions (role_id, permission_id)
VALUES
  ('10000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-000000000101'),
  ('10000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-000000000102'),
  ('10000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-000000000103'),
  ('10000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-000000000104'),
  ('10000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-000000000105')
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO public.system_settings (id, scope_type, scope_id, setting_key, setting_value)
VALUES
  ('10000000-0000-0000-0000-000000000201', 'global', NULL, 'system.name',               '"UniAxis — نظام الإدارة الأكاديمية الذكي"'::jsonb),
  ('10000000-0000-0000-0000-000000000202', 'global', NULL, 'system.timezone',           '"Asia/Aden"'::jsonb),
  ('10000000-0000-0000-0000-000000000203', 'global', NULL, 'system.default_language',   '"ar"'::jsonb),
  ('10000000-0000-0000-0000-000000000204', 'global', NULL, 'auth.session_ttl_seconds',  '3600'::jsonb),
  ('10000000-0000-0000-0000-000000000205', 'global', NULL, 'system.maintenance_mode',   'false'::jsonb)
ON CONFLICT (id) DO UPDATE
SET scope_type = EXCLUDED.scope_type,
    scope_id = EXCLUDED.scope_id,
    setting_key = EXCLUDED.setting_key,
    setting_value = EXCLUDED.setting_value;

INSERT INTO public.users (id, full_name, email, phone, status, created_at, password_hash)
VALUES (
  '10000000-0000-0000-0000-000000000001',
  'مدير النظام الأول',
  'admin@alnasser.edu.ye',
  NULL,
  'active',
  now(),
  '<محفوظة خارج المستودع>'
)
ON CONFLICT (id) DO UPDATE
SET full_name = EXCLUDED.full_name,
    email = EXCLUDED.email,
    status = EXCLUDED.status,
    password_hash = EXCLUDED.password_hash;

DELETE FROM public.user_roles
WHERE user_id = '10000000-0000-0000-0000-000000000001'
  AND role_id = '10000000-0000-0000-0000-000000000010';

INSERT INTO public.user_roles (user_id, role_id, scope_id)
VALUES (
  '10000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000010',
  NULL
);

ANALYZE;

-- 4) التحقق النهائي من الجاهزية ومطابقة المعايير
SELECT '01. Database & Encoding' AS check_item,
       d.datname || ' | ' || pg_encoding_to_char(d.encoding) || ' | ' || d.datcollate AS status_value
FROM pg_database d WHERE d.datname = current_database()
UNION ALL
SELECT '02. Session & Configured TimeZone',
       'Session=' || current_setting('TimeZone') || ' | DB_Config=' || COALESCE(
         (SELECT array_to_string(setconfig, ', ') FROM pg_db_role_setting
          WHERE setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database()) AND setrole = 0),
         'unset'
       )
UNION ALL
SELECT '03. Schema Objects Summary',
       'Tables=' || (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE')
       || ' | PKs=' || (SELECT count(*) FROM pg_constraint WHERE contype = 'p' AND connamespace = 'public'::regnamespace)
       || ' | FKs=' || (SELECT count(*) FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace)
       || ' | Unique=' || (SELECT count(*) FROM pg_constraint WHERE contype = 'u' AND connamespace = 'public'::regnamespace)
       || ' | Indexes=' || (SELECT count(*) FROM pg_indexes WHERE schemaname = 'public')
UNION ALL
SELECT '04. Security & RLS Isolation',
       'RLS_Tables=' || (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity)
       || '/54 | Policies=' || (SELECT count(*) FROM pg_policies WHERE schemaname = 'public')
UNION ALL
SELECT '05. Seeded Roles & Permissions',
       'Roles=' || (SELECT count(*) FROM public.roles) || ' (' || (SELECT string_agg(name, ', ') FROM public.roles) || ')'
       || ' | Permissions=' || (SELECT count(*) FROM public.permissions)
       || ' | RolePerms=' || (SELECT count(*) FROM public.role_permissions)
UNION ALL
SELECT '06. Seeded System Settings',
       (SELECT count(*)::text FROM public.system_settings) || ' keys (' ||
       (SELECT string_agg(setting_key, ', ' ORDER BY setting_key) FROM public.system_settings) || ')'
UNION ALL
SELECT '07. First System Admin Account',
       (SELECT email || ' | status=' || status || ' | has_scrypt_hash=' || (password_hash LIKE '<محفوظة خارج المستودع>')::text
        FROM public.users WHERE id = '10000000-0000-0000-0000-000000000001')
UNION ALL
SELECT '08. Operational / Test Data Check',
       'Users=' || (SELECT count(*) FROM public.users)
       || ' | Departments=' || (SELECT count(*) FROM public.academic_departments)
       || ' | Students=' || (SELECT count(*) FROM public.students)
       || ' | Instructors=' || (SELECT count(*) FROM public.instructors)
       || ' | Courses=' || (SELECT count(*) FROM public.courses)
       || ' | AuditLogs=' || (SELECT count(*) FROM public.audit_logs)
ORDER BY check_item;

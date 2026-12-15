-- UniAxis — عزل بيانات الأقسام قاعديًا (تنفيذ إداري 2026-12-16)
-- فوق أساس 04_rls.sql. آلية التقييد: سياسة RESTRICTIVE لكل جدول خاضع
-- للعزل — تُجمع بـAND مع السياسات المتساهلة القائمة (ذاتي/مرجعي/مدير)
-- فتقيّد فعلًا، لا سياسة متساهلة إضافية تُجمع بـOR فلا تقيّد.
-- انتماء المستخدم لقسمه من user_departments (مرجع صريح قائم)، ولا تفسير
-- لـuser_roles.scope_id: قرار PK-01 مفتوح عند فارس ولا يُخترع هنا.
-- مدير النظام وحده يتجاوز (app_role='admin' داخل شرط السياسة نفسها،
-- لأن RESTRICTIVE تقيّد حتى سياسة المدير المتساهلة إن لم تستثنه).
-- service_role يتجاوز RLS بتصميم Supabase ومساره خادمي فقط.
-- مطالبة app_role غير صادرة بعد في رمز التطبيق: سياسات الدور خاملة
-- والرفض الافتراضي آمن حتى إصدارها؛ عزل القسم يعمل بمطالبة sub وحدها.
-- سياسات السكرتارية/المشرف/رئيس القسم تنتظر حسم أدوار SRS (5 أم 6).
-- آمن لإعادة التشغيل، محروس بوجود الجدول والعمود، بلا حذف بيانات.
-- التطبيق: لصق كامل في Supabase SQL Editor لمشروع UniAxis
-- (ref zvlmbemqkfpqrrutoqdh) ثم اختبار التسرب في الذيل.

-- ---------------------------------------------------------------------------
-- 1) دوال الاشتقاق SECURITY DEFINER: استعلامات الاشتقاق يجب ألا تخضع
--    لـRLS الجداول الوسيطة (course_sections بلا سياسة قراءة متساهلة
--    فتعود فارغة وتنهار السلسلة)، وsearch_path مثبّت ضد الخطف.
--    المالك postgres والجداول ENABLE بلا FORCE فيتجاوز مالكها RLS.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_department_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT department_id FROM public.user_departments
  WHERE user_id = public.current_app_user_id()
$$;

CREATE OR REPLACE FUNCTION public.dept_of_course(p_course uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT department_id FROM public.courses WHERE id = p_course
$$;

CREATE OR REPLACE FUNCTION public.dept_of_section(p_section uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT c.department_id FROM public.course_sections cs
  JOIN public.courses c ON c.id = cs.course_id WHERE cs.id = p_section
$$;

CREATE OR REPLACE FUNCTION public.dept_of_lecture(p_lecture uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT public.dept_of_section(section_id)
  FROM public.lectures WHERE id = p_lecture
$$;

CREATE OR REPLACE FUNCTION public.dept_of_exam(p_exam uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT public.dept_of_section(section_id)
  FROM public.exams WHERE id = p_exam
$$;

CREATE OR REPLACE FUNCTION public.dept_of_poll(p_poll uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT department_id FROM public.schedule_polls WHERE id = p_poll
$$;

CREATE OR REPLACE FUNCTION public.dept_of_room(p_room uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT department_id FROM public.rooms WHERE id = p_room
$$;

CREATE OR REPLACE FUNCTION public.dept_of_session(p_session uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT public.dept_of_lecture(lecture_id)
  FROM public.attendance_sessions WHERE id = p_session
$$;

CREATE OR REPLACE FUNCTION public.dept_of_attendance_record(p_record uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT public.dept_of_session(session_id)
  FROM public.attendance_records WHERE id = p_record
$$;

CREATE OR REPLACE FUNCTION public.dept_of_booking(p_booking uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT COALESCE(public.dept_of_lecture(lecture_id),
                  public.dept_of_room(room_id))
  FROM public.room_bookings WHERE id = p_booking
$$;

CREATE OR REPLACE FUNCTION public.user_in_my_departments(p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_departments ud
    WHERE ud.user_id = p_user
      AND ud.department_id IN (SELECT public.current_user_department_ids())
  )
$$;

-- تنفيذ الدوال لمن يحتاجه تقييم السياسات فقط، لا للعامة ولا anon:
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'current_user_department_ids()','dept_of_course(uuid)',
    'dept_of_section(uuid)','dept_of_lecture(uuid)','dept_of_exam(uuid)',
    'dept_of_poll(uuid)','dept_of_room(uuid)','dept_of_session(uuid)',
    'dept_of_attendance_record(uuid)','dept_of_booking(uuid)',
    'user_in_my_departments(uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC', f);
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM anon', f);
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION public.%s '
      'TO authenticated, uniaxis_app, uniaxis_reports', f);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 2) سياسات العزل التقييدية — كل جدول خاضع باسمه وقاعدة اشتقاقه
--    الشرط الموحد: مدير نظام، أو قسم الصف ضمن أقسام المستخدم الحالي.
--    صف قسمه NULL (مرجع ناقص) لا يمر لغير المدير: الرفض هو الافتراضي.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  spec record;
  cond text;
BEGIN
  FOR spec IN
    SELECT * FROM (VALUES
      -- department_id مباشر
      ('academic_programs','department_id'),
      ('courses','department_id'),
      ('rooms','department_id'),
      ('attendance_policies','department_id'),
      ('schedule_polls','department_id'),
      ('user_departments','department_id'),
      -- عبر المقرر/الشعبة
      ('course_sections','public.dept_of_course(course_id)'),
      ('lectures','public.dept_of_section(section_id)'),
      ('exams','public.dept_of_section(section_id)'),
      ('student_enrollments','public.dept_of_section(section_id)'),
      ('instructor_assignments','public.dept_of_section(section_id)'),
      -- عبر المحاضرة
      ('attendance_sessions','public.dept_of_lecture(lecture_id)'),
      ('instructor_attendances','public.dept_of_lecture(lecture_id)'),
      -- عبر الامتحان
      ('exam_student_assignments','public.dept_of_exam(exam_id)'),
      ('exam_invigilators','public.dept_of_exam(exam_id)'),
      -- عبر الاستطلاع
      ('poll_options','public.dept_of_poll(poll_id)'),
      ('poll_votes','public.dept_of_poll(poll_id)'),
      ('poll_results','public.dept_of_poll(poll_id)'),
      ('schedule_approvals','public.dept_of_poll(poll_id)'),
      -- عبر القاعة
      ('room_availabilities','public.dept_of_room(room_id)'),
      -- عبر جلسة الحضور وسجلها
      ('attendance_tokens','public.dept_of_session(session_id)'),
      ('attendance_records','public.dept_of_session(session_id)'),
      ('attendance_revisions',
       'public.dept_of_attendance_record(attendance_record_id)'),
      ('absence_excuses',
       'public.dept_of_attendance_record(attendance_record_id)'),
      ('attendance_appeals',
       'public.dept_of_attendance_record(attendance_record_id)'),
      -- عبر الحجز
      ('room_booking_revisions','public.dept_of_booking(booking_id)')
    ) AS v(tbl, dept_expr)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_tables
                   WHERE schemaname='public' AND tablename=spec.tbl) THEN
      RAISE NOTICE 'عزل: تخطي % — الجدول غير موجود', spec.tbl;
      CONTINUE;
    END IF;
    cond := format(
      '(public.current_app_role() = ''admin'' OR %s IN '
      '(SELECT public.current_user_department_ids()))', spec.dept_expr);
    EXECUTE format('DROP POLICY IF EXISTS dept_isolation ON public.%I', spec.tbl);
    EXECUTE format(
      'CREATE POLICY dept_isolation ON public.%I AS RESTRICTIVE '
      'FOR ALL USING %s WITH CHECK %s', spec.tbl, cond, cond);
  END LOOP;
END $$;

-- جداول بمرجعين قسميين: كل مرجع حاضر يجب أن يكون داخل أقسام المستخدم
-- (حجز قاعة قسم آخر لمحاضرة قسمي تسرب، وتخصيص قاعة امتحان كذلك).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public'
             AND tablename='room_bookings') THEN
    DROP POLICY IF EXISTS dept_isolation ON public.room_bookings;
    CREATE POLICY dept_isolation ON public.room_bookings AS RESTRICTIVE
      FOR ALL
      USING (public.current_app_role() = 'admin'
        OR ((room_id IS NULL OR public.dept_of_room(room_id) IN
               (SELECT public.current_user_department_ids()))
            AND (lecture_id IS NULL OR public.dept_of_lecture(lecture_id) IN
               (SELECT public.current_user_department_ids()))
            AND (room_id IS NOT NULL OR lecture_id IS NOT NULL)))
      WITH CHECK (public.current_app_role() = 'admin'
        OR ((room_id IS NULL OR public.dept_of_room(room_id) IN
               (SELECT public.current_user_department_ids()))
            AND (lecture_id IS NULL OR public.dept_of_lecture(lecture_id) IN
               (SELECT public.current_user_department_ids()))
            AND (room_id IS NOT NULL OR lecture_id IS NOT NULL)));
  END IF;
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public'
             AND tablename='exam_room_assignments') THEN
    DROP POLICY IF EXISTS dept_isolation ON public.exam_room_assignments;
    CREATE POLICY dept_isolation ON public.exam_room_assignments AS RESTRICTIVE
      FOR ALL
      USING (public.current_app_role() = 'admin'
        OR (public.dept_of_exam(exam_id) IN
              (SELECT public.current_user_department_ids())
            AND (room_id IS NULL OR public.dept_of_room(room_id) IN
              (SELECT public.current_user_department_ids()))))
      WITH CHECK (public.current_app_role() = 'admin'
        OR (public.dept_of_exam(exam_id) IN
              (SELECT public.current_user_department_ids())
            AND (room_id IS NULL OR public.dept_of_room(room_id) IN
              (SELECT public.current_user_department_ids()))));
  END IF;
END $$;

-- الأشخاص: انتماء الطالب/المدرّس من user_departments عبر user_id.
-- ملاحظة حدّية موثقة: شخص بلا صف انتماء لا يرى حتى ملفه الذاتي حتى
-- يُسند لقسم — إسناد القسم خطوة تهيئة إلزامية، والمدير يتجاوز دائمًا.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['students','instructors'] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema='public' AND table_name=t
                 AND column_name='user_id') THEN
      EXECUTE format('DROP POLICY IF EXISTS dept_isolation ON public.%I', t);
      EXECUTE format(
        'CREATE POLICY dept_isolation ON public.%I AS RESTRICTIVE FOR ALL '
        'USING (public.current_app_role() = ''admin'' '
        'OR public.user_in_my_departments(user_id)) '
        'WITH CHECK (public.current_app_role() = ''admin'' '
        'OR public.user_in_my_departments(user_id))', t);
    END IF;
  END LOOP;
END $$;

-- قراءة عضو القسم: سياسة متساهلة SELECT لحامل مطالبة sub على كل جدول
-- خاضع للعزل، والتقييدية أعلاه تحصرها بقسمه (AND). بلا هذه السياسة
-- جداول كالحجوزات وخيارات الاستطلاع محجوبة كليًا عن غير المدير لأن
-- 04_rls.sql لم يمنحها قراءة. الكتابة تبقى للمدير/الذاتي/service_role
-- حتى تُحسم أدوار SRS؛ العزل هنا يقيّد القراءة والكتابة معًا.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'academic_programs','courses','rooms','attendance_policies',
    'schedule_polls','user_departments','course_sections','lectures',
    'exams','student_enrollments','instructor_assignments',
    'attendance_sessions','instructor_attendances',
    'exam_student_assignments','exam_invigilators','poll_options',
    'poll_votes','poll_results','schedule_approvals','room_availabilities',
    'attendance_tokens','attendance_records','attendance_revisions',
    'absence_excuses','attendance_appeals','room_booking_revisions',
    'room_bookings','exam_room_assignments','students','instructors'
  ] LOOP
    IF EXISTS (SELECT 1 FROM pg_tables
               WHERE schemaname='public' AND tablename=t) THEN
      EXECUTE format('DROP POLICY IF EXISTS dept_member_select ON public.%I', t);
      EXECUTE format(
        'CREATE POLICY dept_member_select ON public.%I FOR SELECT '
        'USING (public.current_app_user_id() IS NOT NULL)', t);
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 3) المستثناة من العزل ومبررها (لا سياسة قسم عليها؛ RLS الأساسي قائم):
--    roles/permissions/role_permissions: تعريفات نظام عامة.
--    academic_departments: قائمة مرجعية لاختيار القسم، كتابتها للمدير.
--    academic_years/academic_terms: تقويم جامعي مشترك.
--    users/user_roles: هوية عامة بسياسات ذاتية؛ نطاق user_roles معلّق
--      على PK-01 فلا يُفسَّر هنا.
--    user_sessions/external_identities/device_registrations: ذاتية.
--    notifications/notification_deliveries: ذاتية عبر user_id.
--    report_jobs/export_artifacts/data_import_jobs/backup_jobs: وظائف
--      نظام/طالبها، لا بيانات قسم.
--    audit_logs/audit_changes/system_settings: تدقيق وإعدادات نظام،
--      للمدير وservice_role فقط عمليًا (لا سياسة متساهلة لغيرهما).
--    sync_operations/sync_checkpoints/sync_conflicts/data_versions:
--      بنية مزامنة ذاتية/نظامية.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 4) اختبار التسرب — يُشغَّل بحسابين تجريبيين من قسمين مختلفين
--    داخل جلسة SQL عيّن المطالبات ثم نفّذ كدور authenticated:
--      SELECT set_config('request.jwt.claims',
--        json_build_object('sub','<users.id لقسم أ>')::text, true);
--      SET ROLE authenticated;
--    T1 قراءة عابرة:  SELECT count(*) FROM public.courses
--       WHERE department_id NOT IN
--         (SELECT public.current_user_department_ids()); -- المتوقع 0
--    T2 عبر جدول ربط: SELECT count(*) FROM public.student_enrollments se
--       JOIN public.course_sections cs ON cs.id=se.section_id
--       JOIN public.courses c ON c.id=cs.course_id
--       WHERE c.department_id NOT IN
--         (SELECT public.current_user_department_ids()); -- المتوقع 0
--    T3 تجميعي: SELECT c.department_id, count(*) FROM public.lectures l
--       JOIN public.course_sections cs ON cs.id=l.section_id
--       JOIN public.courses c ON c.id=cs.course_id
--       GROUP BY c.department_id; -- المتوقع: قسم المستخدم فقط
--    T4 تعديل عابر (معاملة ثم ROLLBACK):
--       UPDATE public.courses SET department_id=department_id
--       WHERE department_id NOT IN
--         (SELECT public.current_user_department_ids()); -- UPDATE 0
--    T5 إدخال عابر: INSERT INTO public.courses(department_id)
--       VALUES ('<قسم آخر>'); -- المتوقع: رفض RLS أو صلاحية
--    كرر بمستخدم القسم الثاني، ثم بمطالبة app_role='admin' للتحقق من
--    تجاوز المدير وحده. RESET ROLE في النهاية.

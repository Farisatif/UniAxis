-- =========================================================================
-- UniAxis — 4.4.3 «ضمان التكامل المرجعي» — تدقيق شامل قابل لإعادة التشغيل
-- المشروع: UniAxis على Supabase (ref zvlmbemqkfpqrrutoqdh)، مخطط public.
-- النطاق (وصف المهمة 4.4.3): فحص اليتامى لكل علاقة، اتساق الأنواع واتجاه
-- العلاقات، اختبار المنع فعليًا لكل علاقة، وحالة القيود (معطّل/مؤجل/غير
-- مُتحقق). لا يغيّر هذا السكربت سلوك الحذف/التعديل (تلك مهمة 4.4.4،
-- مطبّقة في 05_fk_delete_update_rules.sql) ولا يعدّل أي بيانات: كل محاولات
-- المنع داخل معاملة واحدة تنتهي بـ ROLLBACK.
-- المرجع: خريطة المفاتيح الخارجية §5 (68 مرجعًا) في 01_foreign_keys.sql،
-- وقواعد الحذف/التعديل المعتمدة في 05_fk_delete_update_rules.sql (PR #16):
-- ON UPDATE RESTRICT للكل؛ ON DELETE: RESTRICT ‏54، CASCADE ‏11، SET NULL ‏3.
-- التشغيل: الصق الملف كاملًا في SQL Editor لمشروع UniAxis ثم Run.
-- المخرجات: جدول واحد 68 صفًا (صف لكل علاقة) + صف ملخص أخير (num = 0).
-- معيار النجاح: orphans = 0 و type_match و validated و prevention = PASS
-- في الصفوف الـ68 كلها، وملخص PASS.
-- =========================================================================

BEGIN;

CREATE TEMP TABLE ri_expected (
  num int PRIMARY KEY,
  conname text, child_table text, child_col text,
  parent_table text, parent_col text, expected_on_delete text
) ON COMMIT DROP;

INSERT INTO ri_expected VALUES
      (1, 'fk_user_roles_users', 'user_roles', 'user_id', 'users', 'id', 'RESTRICT'),
      (2, 'fk_user_roles_roles', 'user_roles', 'role_id', 'roles', 'id', 'RESTRICT'),
      (3, 'fk_role_permissions_roles', 'role_permissions', 'role_id', 'roles', 'id', 'CASCADE'),
      (4, 'fk_role_permissions_permissions', 'role_permissions', 'permission_id', 'permissions', 'id', 'RESTRICT'),
      (5, 'fk_user_departments_users', 'user_departments', 'user_id', 'users', 'id', 'RESTRICT'),
      (6, 'fk_user_departments_academic_departments', 'user_departments', 'department_id', 'academic_departments', 'id', 'RESTRICT'),
      (7, 'fk_user_sessions_users', 'user_sessions', 'user_id', 'users', 'id', 'CASCADE'),
      (8, 'fk_external_identities_users', 'external_identities', 'user_id', 'users', 'id', 'CASCADE'),
      (9, 'fk_students_users', 'students', 'user_id', 'users', 'id', 'RESTRICT'),
      (10, 'fk_instructors_users', 'instructors', 'user_id', 'users', 'id', 'RESTRICT'),
      (11, 'fk_academic_programs_academic_departments', 'academic_programs', 'department_id', 'academic_departments', 'id', 'RESTRICT'),
      (12, 'fk_academic_terms_academic_years', 'academic_terms', 'academic_year_id', 'academic_years', 'id', 'RESTRICT'),
      (13, 'fk_courses_academic_departments', 'courses', 'department_id', 'academic_departments', 'id', 'RESTRICT'),
      (14, 'fk_course_sections_courses', 'course_sections', 'course_id', 'courses', 'id', 'RESTRICT'),
      (15, 'fk_course_sections_academic_terms', 'course_sections', 'term_id', 'academic_terms', 'id', 'RESTRICT'),
      (16, 'fk_student_enrollments_students', 'student_enrollments', 'student_id', 'students', 'id', 'RESTRICT'),
      (17, 'fk_student_enrollments_course_sections', 'student_enrollments', 'section_id', 'course_sections', 'id', 'RESTRICT'),
      (18, 'fk_instructor_assignments_instructors', 'instructor_assignments', 'instructor_id', 'instructors', 'id', 'RESTRICT'),
      (19, 'fk_instructor_assignments_course_sections', 'instructor_assignments', 'section_id', 'course_sections', 'id', 'RESTRICT'),
      (20, 'fk_lectures_course_sections', 'lectures', 'section_id', 'course_sections', 'id', 'RESTRICT'),
      (21, 'fk_lectures_instructors', 'lectures', 'instructor_id', 'instructors', 'id', 'RESTRICT'),
      (22, 'fk_lectures_rooms', 'lectures', 'room_id', 'rooms', 'id', 'SET NULL'),
      (23, 'fk_attendance_sessions_lectures', 'attendance_sessions', 'lecture_id', 'lectures', 'id', 'RESTRICT'),
      (24, 'fk_attendance_tokens_attendance_sessions', 'attendance_tokens', 'session_id', 'attendance_sessions', 'id', 'CASCADE'),
      (25, 'fk_attendance_records_attendance_sessions', 'attendance_records', 'session_id', 'attendance_sessions', 'id', 'RESTRICT'),
      (26, 'fk_attendance_records_students', 'attendance_records', 'student_id', 'students', 'id', 'RESTRICT'),
      (27, 'fk_attendance_revisions_attendance_records', 'attendance_revisions', 'attendance_record_id', 'attendance_records', 'id', 'RESTRICT'),
      (28, 'fk_attendance_revisions_users', 'attendance_revisions', 'changed_by', 'users', 'id', 'RESTRICT'),
      (29, 'fk_absence_excuses_attendance_records', 'absence_excuses', 'attendance_record_id', 'attendance_records', 'id', 'RESTRICT'),
      (30, 'fk_absence_excuses_users', 'absence_excuses', 'submitted_by', 'users', 'id', 'RESTRICT'),
      (31, 'fk_attendance_appeals_attendance_records', 'attendance_appeals', 'attendance_record_id', 'attendance_records', 'id', 'RESTRICT'),
      (32, 'fk_attendance_appeals_users', 'attendance_appeals', 'submitted_by', 'users', 'id', 'RESTRICT'),
      (33, 'fk_attendance_policies_academic_departments', 'attendance_policies', 'department_id', 'academic_departments', 'id', 'RESTRICT'),
      (34, 'fk_instructor_attendances_lectures', 'instructor_attendances', 'lecture_id', 'lectures', 'id', 'RESTRICT'),
      (35, 'fk_instructor_attendances_instructors', 'instructor_attendances', 'instructor_id', 'instructors', 'id', 'RESTRICT'),
      (36, 'fk_rooms_academic_departments', 'rooms', 'department_id', 'academic_departments', 'id', 'RESTRICT'),
      (37, 'fk_room_availabilities_rooms', 'room_availabilities', 'room_id', 'rooms', 'id', 'CASCADE'),
      (38, 'fk_room_bookings_rooms', 'room_bookings', 'room_id', 'rooms', 'id', 'RESTRICT'),
      (39, 'fk_room_bookings_lectures', 'room_bookings', 'lecture_id', 'lectures', 'id', 'SET NULL'),
      (40, 'fk_room_bookings_users', 'room_bookings', 'created_by', 'users', 'id', 'RESTRICT'),
      (41, 'fk_room_booking_revisions_room_bookings', 'room_booking_revisions', 'booking_id', 'room_bookings', 'id', 'RESTRICT'),
      (42, 'fk_room_booking_revisions_users', 'room_booking_revisions', 'changed_by', 'users', 'id', 'RESTRICT'),
      (43, 'fk_exams_course_sections', 'exams', 'section_id', 'course_sections', 'id', 'RESTRICT'),
      (44, 'fk_exam_room_assignments_exams', 'exam_room_assignments', 'exam_id', 'exams', 'id', 'RESTRICT'),
      (45, 'fk_exam_room_assignments_rooms', 'exam_room_assignments', 'room_id', 'rooms', 'id', 'RESTRICT'),
      (46, 'fk_exam_student_assignments_exams', 'exam_student_assignments', 'exam_id', 'exams', 'id', 'RESTRICT'),
      (47, 'fk_exam_student_assignments_students', 'exam_student_assignments', 'student_id', 'students', 'id', 'RESTRICT'),
      (48, 'fk_exam_student_assignments_rooms', 'exam_student_assignments', 'room_id', 'rooms', 'id', 'SET NULL'),
      (49, 'fk_exam_invigilators_exams', 'exam_invigilators', 'exam_id', 'exams', 'id', 'RESTRICT'),
      (50, 'fk_exam_invigilators_instructors', 'exam_invigilators', 'instructor_id', 'instructors', 'id', 'RESTRICT'),
      (51, 'fk_schedule_polls_academic_departments', 'schedule_polls', 'department_id', 'academic_departments', 'id', 'RESTRICT'),
      (52, 'fk_schedule_polls_academic_terms', 'schedule_polls', 'term_id', 'academic_terms', 'id', 'RESTRICT'),
      (53, 'fk_poll_options_schedule_polls', 'poll_options', 'poll_id', 'schedule_polls', 'id', 'CASCADE'),
      (54, 'fk_poll_votes_schedule_polls', 'poll_votes', 'poll_id', 'schedule_polls', 'id', 'RESTRICT'),
      (55, 'fk_poll_votes_students', 'poll_votes', 'student_id', 'students', 'id', 'RESTRICT'),
      (56, 'fk_poll_votes_poll_options', 'poll_votes', 'option_id', 'poll_options', 'id', 'RESTRICT'),
      (57, 'fk_poll_results_schedule_polls', 'poll_results', 'poll_id', 'schedule_polls', 'id', 'CASCADE'),
      (58, 'fk_schedule_approvals_schedule_polls', 'schedule_approvals', 'poll_id', 'schedule_polls', 'id', 'RESTRICT'),
      (59, 'fk_schedule_approvals_users', 'schedule_approvals', 'approved_by', 'users', 'id', 'RESTRICT'),
      (60, 'fk_notification_deliveries_notifications', 'notification_deliveries', 'notification_id', 'notifications', 'id', 'CASCADE'),
      (61, 'fk_report_jobs_users', 'report_jobs', 'requested_by', 'users', 'id', 'RESTRICT'),
      (62, 'fk_export_artifacts_report_jobs', 'export_artifacts', 'report_job_id', 'report_jobs', 'id', 'CASCADE'),
      (63, 'fk_audit_logs_users', 'audit_logs', 'actor_id', 'users', 'id', 'RESTRICT'),
      (64, 'fk_audit_changes_audit_logs', 'audit_changes', 'audit_log_id', 'audit_logs', 'id', 'RESTRICT'),
      (65, 'fk_data_import_jobs_users', 'data_import_jobs', 'requested_by', 'users', 'id', 'RESTRICT'),
      (66, 'fk_sync_operations_users', 'sync_operations', 'user_id', 'users', 'id', 'RESTRICT'),
      (67, 'fk_sync_conflicts_sync_operations', 'sync_conflicts', 'operation_id', 'sync_operations', 'id', 'CASCADE'),
      (68, 'fk_device_registrations_users', 'device_registrations', 'user_id', 'users', 'id', 'CASCADE');

CREATE TEMP TABLE ri_results (
  num int, conname text, relation text,
  constraint_present boolean, validated boolean,
  is_deferrable boolean, initially_deferred boolean,
  fk_triggers_enabled text,
  actual_on_delete text, actual_on_update text,
  actions_match boolean,
  child_type text, parent_type text, type_match boolean,
  child_rows bigint, orphans bigint,
  prevention text, prevention_detail text
) ON COMMIT DROP;

DO $$
DECLARE
  e record;
  v_con record;
  v_child_type text; v_parent_type text;
  v_child_rows bigint; v_orphans bigint;
  v_triggers text;
  v_actual_del text; v_actual_upd text;
  v_prevention text; v_detail text;
  v_ctid tid; v_old uuid; v_fake uuid := gen_random_uuid();
  v_state text; v_msg text;
BEGIN
  FOR e IN SELECT * FROM ri_expected ORDER BY num LOOP
    -- 1) وجود القيد وحالته وأفعاله من الكتالوج
    SELECT c.convalidated, c.condeferrable, c.condeferred,
           c.confdeltype, c.confupdtype
      INTO v_con
      FROM pg_constraint c
      JOIN pg_class rel ON rel.oid = c.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
     WHERE nsp.nspname = 'public' AND rel.relname = e.child_table
       AND c.conname = e.conname AND c.contype = 'f';

    IF NOT FOUND THEN
      -- حتى مع غياب القيد: عدّ اليتامى فعليًا إن وُجد الجدولان
      v_child_rows := NULL; v_orphans := NULL;
      IF to_regclass('public.' || e.child_table) IS NOT NULL
         AND to_regclass('public.' || e.parent_table) IS NOT NULL THEN
        EXECUTE format('SELECT count(*) FROM public.%I', e.child_table)
          INTO v_child_rows;
        EXECUTE format(
          'SELECT count(*) FROM public.%I ch WHERE ch.%I IS NOT NULL '
          'AND NOT EXISTS (SELECT 1 FROM public.%I p WHERE p.%I = ch.%I)',
          e.child_table, e.child_col, e.parent_table, e.parent_col, e.child_col)
          INTO v_orphans;
      END IF;
      INSERT INTO ri_results VALUES (
        e.num, e.conname,
        e.child_table || '.' || e.child_col || ' -> ' || e.parent_table || '.' || e.parent_col,
        false, NULL, NULL, NULL, NULL, NULL, NULL, false,
        NULL, NULL, false, v_child_rows, v_orphans,
        'FAIL', 'القيد غير موجود في الكتالوج');
      CONTINUE;
    END IF;

    v_actual_del := CASE v_con.confdeltype
      WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT'
      WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL'
      WHEN 'd' THEN 'SET DEFAULT' END;
    v_actual_upd := CASE v_con.confupdtype
      WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT'
      WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL'
      WHEN 'd' THEN 'SET DEFAULT' END;

    -- مشغّلات FK الداخلية: يجب أن تكون مفعّلة (tgenabled = 'O')
    SELECT string_agg(DISTINCT t.tgenabled::text, ',')
      INTO v_triggers
      FROM pg_trigger t
     WHERE t.tgconstraint = (SELECT oid FROM pg_constraint
                              WHERE conname = e.conname
                                AND conrelid = ('public.' || e.child_table)::regclass);

    -- 2) اتساق الأنواع: نوع عمود الطفل مقابل نوع المفتاح المرجعي
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_child_type
      FROM pg_attribute a
     WHERE a.attrelid = ('public.' || e.child_table)::regclass
       AND a.attname = e.child_col;
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_parent_type
      FROM pg_attribute a
     WHERE a.attrelid = ('public.' || e.parent_table)::regclass
       AND a.attname = e.parent_col;

    -- 3) فحص اليتامى: أبناء بقيمة غير فارغة بلا أب مقابل
    EXECUTE format(
      'SELECT count(*) FROM public.%I', e.child_table) INTO v_child_rows;
    EXECUTE format(
      'SELECT count(*) FROM public.%I ch WHERE ch.%I IS NOT NULL '
      'AND NOT EXISTS (SELECT 1 FROM public.%I p WHERE p.%I = ch.%I)',
      e.child_table, e.child_col, e.parent_table, e.parent_col, e.child_col)
      INTO v_orphans;

    -- 4) اختبار المنع فعليًا لهذه العلاقة:
    --    إن وُجد صف ابن: محاولة تحديث رابطه إلى أب غير موجود.
    --    إن كان جدول الطفل فارغًا: محاولة إدخال ابن يتيم مباشرة.
    --    النجاح = رفض من القاعدة بـ SQLSTATE 23503 تحديدًا.
    v_prevention := NULL; v_detail := NULL; v_ctid := NULL;
    EXECUTE format(
      'SELECT ctid, %I FROM public.%I WHERE %I IS NOT NULL LIMIT 1',
      e.child_col, e.child_table, e.child_col) INTO v_ctid, v_old;
    BEGIN
      IF v_ctid IS NOT NULL THEN
        EXECUTE format('UPDATE public.%I SET %I = $1 WHERE ctid = $2',
                       e.child_table, e.child_col) USING v_fake, v_ctid;
        v_prevention := 'FAIL';
        v_detail := 'قُبل تحديث الرابط إلى أب غير موجود — القيد لا يمنع';
      ELSE
        EXECUTE format('INSERT INTO public.%I (%I) VALUES ($1)',
                       e.child_table, e.child_col) USING v_fake;
        v_prevention := 'FAIL';
        v_detail := 'قُبل إدخال ابن يتيم — القيد لا يمنع';
      END IF;
    EXCEPTION WHEN foreign_key_violation THEN
      v_prevention := 'PASS';
      GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_msg = MESSAGE_TEXT;
      v_detail := v_state || ': ' || v_msg;
    WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_msg = MESSAGE_TEXT;
      -- رفض آخر (NOT NULL/فرادة/فحص) قبل وصول محرك FK: لا يُحسب نجاحًا
      -- ولا فشلًا للقيد؛ يُسجَّل صراحة لمراجعته (يحدث فقط عند فراغ الطفل
      -- ووجود أعمدة إلزامية بلا قيم افتراضية).
      v_prevention := 'INCONCLUSIVE';
      v_detail := v_state || ': ' || v_msg;
    END;

    INSERT INTO ri_results VALUES (
      e.num, e.conname,
      e.child_table || '.' || e.child_col || ' -> ' || e.parent_table || '.' || e.parent_col,
      true, v_con.convalidated, v_con.condeferrable, v_con.condeferred,
      v_triggers, v_actual_del, v_actual_upd,
      (v_actual_del = e.expected_on_delete AND v_actual_upd = 'RESTRICT'),
      v_child_type, v_parent_type, (v_child_type = v_parent_type),
      v_child_rows, v_orphans, v_prevention, v_detail);
  END LOOP;
END $$;

-- أي قيد FK إضافي في public خارج خريطة الـ68؟ (اتجاه/علاقة غير موثقة)
SELECT
  r.num, r.conname, r.relation,
  r.constraint_present, r.validated,
  r.is_deferrable, r.initially_deferred, r.fk_triggers_enabled,
  r.actual_on_delete, r.actual_on_update, r.actions_match,
  r.child_type, r.parent_type, r.type_match,
  r.child_rows, r.orphans, r.prevention, r.prevention_detail
FROM ri_results r
UNION ALL
SELECT
  0, 'SUMMARY',
  format('علاقات مدققة %s/68 | يتامى مجموع %s | منع PASS %s | INCONCLUSIVE %s | FAIL %s | قيود FK إضافية خارج الخريطة %s',
    (SELECT count(*) FROM ri_results),
    (SELECT COALESCE(sum(orphans),0) FROM ri_results),
    (SELECT count(*) FROM ri_results WHERE prevention = 'PASS'),
    (SELECT count(*) FROM ri_results WHERE prevention = 'INCONCLUSIVE'),
    (SELECT count(*) FROM ri_results WHERE prevention = 'FAIL'),
    (SELECT count(*) FROM pg_constraint c
       JOIN pg_class rel ON rel.oid = c.conrelid
       JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
      WHERE nsp.nspname = 'public' AND c.contype = 'f'
        AND c.conname NOT IN (SELECT conname FROM ri_expected))),
  NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
  NULL, NULL, NULL, NULL, NULL,
  CASE WHEN (SELECT count(*) FROM ri_results
              WHERE constraint_present AND validated AND NOT is_deferrable
                AND type_match AND actions_match AND orphans = 0
                AND prevention = 'PASS') = 68
       THEN 'PASS' ELSE 'REVIEW' END,
  'PASS الكامل يشترط 68/68؛ أي INCONCLUSIVE يُراجَع يدويًا ولا يُخفى'
ORDER BY num;

ROLLBACK;

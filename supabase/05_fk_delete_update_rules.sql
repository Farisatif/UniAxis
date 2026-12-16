-- UniAxis — تحديد وفرض قواعد الحذف والتعديل (ON DELETE / ON UPDATE) على جميع القيود الـ 68
-- المرجع: supabase/01_foreign_keys.sql (§5 خريطة المفاتيح الخارجية المباشرة)
-- القاعدة الحاكمة:
--   1) ON UPDATE RESTRICT على جميع العلاقات الـ 68 لحماية ثبات المفاتيح الأساسية (UUID).
--   2) ON DELETE RESTRICT هو الافتراضي لحماية السجلات التاريخية (الطلاب، الدكاترة، المقررات، الحضور، الاختبارات، الأصوات المدلى بها، وسجل التدقيق)، مع اعتماد التعطيل عبر حقل الحالة (status) بدل الحذف الفعلي.
--   3) ON DELETE CASCADE محصور بالكيانات التقنية/المسودات العابرة فقط (الجلسات، رموز التحضير المؤقتة، خيارات تصويت مسودة بلا أصوات).
--   4) ON DELETE SET NULL محصور بالمراجع الاختيارية (مثل القاعة أو المحاضرة المرتبطة بحجز) بشرط أن يقبل العمود NULL.
-- آمن لإعادة التشغيل (Idempotent).

DO $$
DECLARE
  r record;
  v_nullable text;
  v_effective_del text;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      -- 1) الهوية والصلاحيات والأقسام
      (1,  'fk_user_roles_users',                        'user_roles',               'user_id',              'users',                'id', 'RESTRICT'),
      (2,  'fk_user_roles_roles',                        'user_roles',               'role_id',              'roles',                'id', 'RESTRICT'),
      (3,  'fk_role_permissions_roles',                  'role_permissions',         'role_id',              'roles',                'id', 'CASCADE'),
      (4,  'fk_role_permissions_permissions',            'role_permissions',         'permission_id',        'permissions',          'id', 'RESTRICT'),
      (5,  'fk_user_departments_users',                  'user_departments',         'user_id',              'users',                'id', 'RESTRICT'),
      (6,  'fk_user_departments_academic_departments',   'user_departments',         'department_id',        'academic_departments', 'id', 'RESTRICT'),
      (7,  'fk_user_sessions_users',                     'user_sessions',            'user_id',              'users',                'id', 'CASCADE'),
      (8,  'fk_external_identities_users',               'external_identities',      'user_id',              'users',                'id', 'CASCADE'),
      (9,  'fk_students_users',                          'students',                 'user_id',              'users',                'id', 'RESTRICT'),
      (10, 'fk_instructors_users',                       'instructors',              'user_id',              'users',                'id', 'RESTRICT'),

      -- 2) البنية الأكاديمية والمقررات والشعب والتسجيل
      (11, 'fk_academic_programs_academic_departments',  'academic_programs',        'department_id',        'academic_departments', 'id', 'RESTRICT'),
      (12, 'fk_academic_terms_academic_years',           'academic_terms',           'academic_year_id',     'academic_years',       'id', 'RESTRICT'),
      (13, 'fk_courses_academic_departments',            'courses',                  'department_id',        'academic_departments', 'id', 'RESTRICT'),
      (14, 'fk_course_sections_courses',                 'course_sections',          'course_id',            'courses',              'id', 'RESTRICT'),
      (15, 'fk_course_sections_academic_terms',          'course_sections',          'term_id',              'academic_terms',       'id', 'RESTRICT'),
      (16, 'fk_student_enrollments_students',            'student_enrollments',      'student_id',           'students',             'id', 'RESTRICT'),
      (17, 'fk_student_enrollments_course_sections',     'student_enrollments',      'section_id',           'course_sections',      'id', 'RESTRICT'),
      (18, 'fk_instructor_assignments_instructors',      'instructor_assignments',   'instructor_id',        'instructors',          'id', 'RESTRICT'),
      (19, 'fk_instructor_assignments_course_sections',  'instructor_assignments',   'section_id',           'course_sections',      'id', 'RESTRICT'),

      -- 3) المحاضرات والحضور والغياب والأعذار والتظلمات
      (20, 'fk_lectures_course_sections',                'lectures',                 'section_id',           'course_sections',      'id', 'RESTRICT'),
      (21, 'fk_lectures_instructors',                    'lectures',                 'instructor_id',        'instructors',          'id', 'RESTRICT'),
      (22, 'fk_lectures_rooms',                          'lectures',                 'room_id',              'rooms',                'id', 'SET NULL'),
      (23, 'fk_attendance_sessions_lectures',            'attendance_sessions',      'lecture_id',           'lectures',             'id', 'RESTRICT'),
      (24, 'fk_attendance_tokens_attendance_sessions',   'attendance_tokens',        'session_id',           'attendance_sessions',  'id', 'CASCADE'),
      (25, 'fk_attendance_records_attendance_sessions',  'attendance_records',       'session_id',           'attendance_sessions',  'id', 'RESTRICT'),
      (26, 'fk_attendance_records_students',             'attendance_records',       'student_id',           'students',             'id', 'RESTRICT'),
      (27, 'fk_attendance_revisions_attendance_records', 'attendance_revisions',     'attendance_record_id', 'attendance_records',   'id', 'RESTRICT'),
      (28, 'fk_attendance_revisions_users',              'attendance_revisions',     'changed_by',           'users',                'id', 'RESTRICT'),
      (29, 'fk_absence_excuses_attendance_records',      'absence_excuses',          'attendance_record_id', 'attendance_records',   'id', 'RESTRICT'),
      (30, 'fk_absence_excuses_users',                   'absence_excuses',          'submitted_by',         'users',                'id', 'RESTRICT'),
      (31, 'fk_attendance_appeals_attendance_records',   'attendance_appeals',       'attendance_record_id', 'attendance_records',   'id', 'RESTRICT'),
      (32, 'fk_attendance_appeals_users',                'attendance_appeals',       'submitted_by',         'users',                'id', 'RESTRICT'),
      (33, 'fk_attendance_policies_academic_departments','attendance_policies',      'department_id',        'academic_departments', 'id', 'RESTRICT'),
      (34, 'fk_instructor_attendances_lectures',         'instructor_attendances',   'lecture_id',           'lectures',             'id', 'RESTRICT'),
      (35, 'fk_instructor_attendances_instructors',      'instructor_attendances',   'instructor_id',        'instructors',          'id', 'RESTRICT'),

      -- 4) القاعات والمعامل والحجوزات
      (36, 'fk_rooms_academic_departments',              'rooms',                    'department_id',        'academic_departments', 'id', 'RESTRICT'),
      (37, 'fk_room_availabilities_rooms',               'room_availabilities',      'room_id',              'rooms',                'id', 'CASCADE'),
      (38, 'fk_room_bookings_rooms',                     'room_bookings',            'room_id',              'rooms',                'id', 'RESTRICT'),
      (39, 'fk_room_bookings_lectures',                  'room_bookings',            'lecture_id',           'lectures',             'id', 'SET NULL'),
      (40, 'fk_room_bookings_users',                     'room_bookings',            'created_by',           'users',                'id', 'RESTRICT'),
      (41, 'fk_room_booking_revisions_room_bookings',    'room_booking_revisions',   'booking_id',           'room_bookings',        'id', 'RESTRICT'),
      (42, 'fk_room_booking_revisions_users',            'room_booking_revisions',   'changed_by',           'users',                'id', 'RESTRICT'),

      -- 5) الاختبارات وتوزيع القاعات والطلاب والمراقبين
      (43, 'fk_exams_course_sections',                   'exams',                    'section_id',           'course_sections',      'id', 'RESTRICT'),
      (44, 'fk_exam_room_assignments_exams',             'exam_room_assignments',    'exam_id',              'exams',                'id', 'RESTRICT'),
      (45, 'fk_exam_room_assignments_rooms',             'exam_room_assignments',    'room_id',              'rooms',                'id', 'RESTRICT'),
      (46, 'fk_exam_student_assignments_exams',          'exam_student_assignments', 'exam_id',              'exams',                'id', 'RESTRICT'),
      (47, 'fk_exam_student_assignments_students',       'exam_student_assignments', 'student_id',           'students',             'id', 'RESTRICT'),
      (48, 'fk_exam_student_assignments_rooms',          'exam_student_assignments', 'room_id',              'rooms',                'id', 'SET NULL'),
      (49, 'fk_exam_invigilators_exams',                 'exam_invigilators',        'exam_id',              'exams',                'id', 'RESTRICT'),
      (50, 'fk_exam_invigilators_instructors',           'exam_invigilators',        'instructor_id',        'instructors',          'id', 'RESTRICT'),

      -- 6) التصويت على الجداول والنتائج والاعتمادات
      (51, 'fk_schedule_polls_academic_departments',     'schedule_polls',           'department_id',        'academic_departments', 'id', 'RESTRICT'),
      (52, 'fk_schedule_polls_academic_terms',           'schedule_polls',           'term_id',              'academic_terms',       'id', 'RESTRICT'),
      (53, 'fk_poll_options_schedule_polls',             'poll_options',             'poll_id',              'schedule_polls',       'id', 'CASCADE'),
      (54, 'fk_poll_votes_schedule_polls',               'poll_votes',               'poll_id',              'schedule_polls',       'id', 'RESTRICT'),
      (55, 'fk_poll_votes_students',                     'poll_votes',               'student_id',           'students',             'id', 'RESTRICT'),
      (56, 'fk_poll_votes_poll_options',                 'poll_votes',               'option_id',            'poll_options',         'id', 'RESTRICT'),
      (57, 'fk_poll_results_schedule_polls',             'poll_results',             'poll_id',              'schedule_polls',       'id', 'CASCADE'),
      (58, 'fk_schedule_approvals_schedule_polls',       'schedule_approvals',       'poll_id',              'schedule_polls',       'id', 'RESTRICT'),
      (59, 'fk_schedule_approvals_users',                'schedule_approvals',       'approved_by',          'users',                'id', 'RESTRICT'),

      -- 7) الإشعارات والتقارير والتدقيق والاستيراد والمزامنة
      (60, 'fk_notification_deliveries_notifications',   'notification_deliveries',  'notification_id',      'notifications',        'id', 'CASCADE'),
      (61, 'fk_report_jobs_users',                       'report_jobs',              'requested_by',         'users',                'id', 'RESTRICT'),
      (62, 'fk_export_artifacts_report_jobs',            'export_artifacts',         'report_job_id',        'report_jobs',          'id', 'CASCADE'),
      (63, 'fk_audit_logs_users',                        'audit_logs',               'actor_id',             'users',                'id', 'RESTRICT'),
      (64, 'fk_audit_changes_audit_logs',                'audit_changes',            'audit_log_id',         'audit_logs',           'id', 'RESTRICT'),
      (65, 'fk_data_import_jobs_users',                  'data_import_jobs',         'requested_by',         'users',                'id', 'RESTRICT'),
      (66, 'fk_sync_operations_users',                   'sync_operations',          'user_id',              'users',                'id', 'RESTRICT'),
      (67, 'fk_sync_conflicts_sync_operations',          'sync_conflicts',           'operation_id',         'sync_operations',      'id', 'CASCADE'),
      (68, 'fk_device_registrations_users',              'device_registrations',     'user_id',              'users',                'id', 'CASCADE')
    ) AS rules(fk_no, con_name, child_tbl, child_col, parent_tbl, parent_col, del_rule)
  LOOP
    IF to_regclass('public.' || r.child_tbl) IS NULL OR to_regclass('public.' || r.parent_tbl) IS NULL THEN
      RAISE NOTICE 'FK #%: تخطي % — أحد الجدولين غير موجود', r.fk_no, r.con_name;
      CONTINUE;
    END IF;

    v_effective_del := r.del_rule;
    IF r.del_rule = 'SET NULL' THEN
      SELECT is_nullable INTO v_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = r.child_tbl
        AND column_name = r.child_col;

      IF COALESCE(v_nullable, 'NO') <> 'YES' THEN
        v_effective_del := 'RESTRICT';
        RAISE NOTICE 'FK #%: العمود %.% NOT NULL — تحويل SET NULL إلى RESTRICT بأمان', r.fk_no, r.child_tbl, r.child_col;
      END IF;
    END IF;

    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', r.child_tbl, r.con_name);
    EXECUTE format(
      'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES public.%I (%I) ON UPDATE RESTRICT ON DELETE %s',
      r.child_tbl, r.con_name, r.child_col, r.parent_tbl, r.parent_col, v_effective_del
    );
  END LOOP;
END $$;

-- استعلام التحقق الفوري من مطابقة جميع القيود الـ 68 في كتالوج PostgreSQL
SELECT
  conname AS constraint_name,
  conrelid::regclass AS child_table,
  confrelid::regclass AS parent_table,
  CASE confupdtype
    WHEN 'r' THEN 'RESTRICT'
    WHEN 'a' THEN 'NO ACTION'
    ELSE confupdtype::text
  END AS on_update_rule,
  CASE confdeltype
    WHEN 'r' THEN 'RESTRICT'
    WHEN 'c' THEN 'CASCADE'
    WHEN 'n' THEN 'SET NULL'
    WHEN 'a' THEN 'NO ACTION'
    ELSE confdeltype::text
  END AS on_delete_rule
FROM pg_constraint
WHERE contype = 'f'
  AND connamespace = 'public'::regnamespace
  AND conname LIKE 'fk_%'
ORDER BY conrelid::regclass::text, conname;

-- UniAxis — اختبار سلوك الحذف والتعديل الممثل للأنماط الأربعة (ON DELETE RESTRICT / ON UPDATE RESTRICT / ON DELETE CASCADE / ON DELETE SET NULL)
-- يعمل بالكامل داخل معاملة معزولة تنتهي بـ ROLLBACK لضمان عدم تغيير أي بيانات تشغيلية.

BEGIN;

CREATE TEMP TABLE fk_test_results (
  test_no int,
  pattern text,
  constraint_tested text,
  operation text,
  expected_behavior text,
  actual_result text,
  status text
);

DO $$
DECLARE
  v_blocked boolean;
  v_cnt int;
  v_room_id uuid;
  v_lecture_id uuid;
  v_hist_att int;
  v_hist_exam int;
  v_hist_vote int;
BEGIN
  -- 0) إنشاء بيانات اختبار معزولة بالمعرفات 99000000-... (تُلغى تلقائياً عند ROLLBACK)
  INSERT INTO public.users (id, full_name, email, phone, status, created_at)
  VALUES
    ('99000000-0000-0000-0000-000000000001', 'FK Test Student', 'fk-test-student@example.invalid', NULL, 'active', now()),
    ('99000000-0000-0000-0000-000000000002', 'FK Test Instructor', 'fk-test-instructor@example.invalid', NULL, 'active', now());

  INSERT INTO public.academic_departments (id, code, name, status)
  VALUES ('99000000-0000-0000-0000-000000000010', 'FK-DEPT', 'FK Test Department', 'active');

  INSERT INTO public.roles (id, name, description)
  VALUES ('99000000-0000-0000-0000-000000000020', 'fk_test_temp_role', 'Temporary role for CASCADE test');

  INSERT INTO public.permissions (id, code, description)
  VALUES ('99000000-0000-0000-0000-000000000021', 'fk_test.temp_perm', 'Temporary permission for CASCADE test');

  INSERT INTO public.role_permissions (role_id, permission_id)
  VALUES ('99000000-0000-0000-0000-000000000020', '99000000-0000-0000-0000-000000000021');

  INSERT INTO public.academic_years (id, name, start_date, end_date)
  VALUES ('99000000-0000-0000-0000-000000000030', 'FK Test Year', DATE '2026-01-01', DATE '2026-12-31');

  INSERT INTO public.academic_terms (id, academic_year_id, name, start_date, end_date)
  VALUES ('99000000-0000-0000-0000-000000000031', '99000000-0000-0000-0000-000000000030', 'FK Test Term', DATE '2026-09-01', DATE '2026-12-31');

  INSERT INTO public.courses (id, department_id, course_code, title, credit_hours)
  VALUES ('99000000-0000-0000-0000-000000000040', '99000000-0000-0000-0000-000000000010', 'FK-101', 'FK Test Course', 3);

  INSERT INTO public.students (id, user_id, student_number, academic_status)
  VALUES ('99000000-0000-0000-0000-000000000050', '99000000-0000-0000-0000-000000000001', 'FK-STU-001', 'active');

  INSERT INTO public.instructors (id, user_id, employee_number, academic_status)
  VALUES ('99000000-0000-0000-0000-000000000051', '99000000-0000-0000-0000-000000000002', 'FK-INS-001', 'active');

  INSERT INTO public.course_sections (id, course_id, term_id, section_code, status)
  VALUES ('99000000-0000-0000-0000-000000000060', '99000000-0000-0000-0000-000000000040', '99000000-0000-0000-0000-000000000031', 'FK-SEC-01', 'active');

  INSERT INTO public.rooms (id, department_id, code, name, capacity, room_type, status)
  VALUES
    ('99000000-0000-0000-0000-000000000070', '99000000-0000-0000-0000-000000000010', 'FK-RM-01', 'FK Base Room', 30, 'classroom', 'active'),
    ('99000000-0000-0000-0000-000000000072', '99000000-0000-0000-0000-000000000010', 'FK-RM-02', 'FK SetNull Lecture Room', 30, 'classroom', 'active'),
    ('99000000-0000-0000-0000-000000000074', '99000000-0000-0000-0000-000000000010', 'FK-RM-03', 'FK SetNull Exam Room', 30, 'classroom', 'active');

  INSERT INTO public.lectures (id, section_id, instructor_id, room_id, starts_at, ends_at, status)
  VALUES
    ('99000000-0000-0000-0000-000000000080', '99000000-0000-0000-0000-000000000060', '99000000-0000-0000-0000-000000000051', '99000000-0000-0000-0000-000000000070', now() + interval '1 day', now() + interval '1 day 1 hour', 'scheduled'),
    ('99000000-0000-0000-0000-000000000082', '99000000-0000-0000-0000-000000000060', '99000000-0000-0000-0000-000000000051', '99000000-0000-0000-0000-000000000072', now() + interval '2 days', now() + interval '2 days 1 hour', 'scheduled'),
    ('99000000-0000-0000-0000-000000000083', '99000000-0000-0000-0000-000000000060', '99000000-0000-0000-0000-000000000051', '99000000-0000-0000-0000-000000000070', now() + interval '3 days', now() + interval '3 days 1 hour', 'scheduled');

  INSERT INTO public.room_bookings (id, room_id, lecture_id, starts_at, ends_at, status, created_by)
  VALUES ('99000000-0000-0000-0000-000000000073', '99000000-0000-0000-0000-000000000070', '99000000-0000-0000-0000-000000000083', now() + interval '3 days', now() + interval '3 days 1 hour', 'confirmed', '99000000-0000-0000-0000-000000000001');

  INSERT INTO public.attendance_sessions (id, lecture_id, opened_at, closed_at, status)
  VALUES ('99000000-0000-0000-0000-000000000090', '99000000-0000-0000-0000-000000000080', now(), now() + interval '1 hour', 'closed');

  INSERT INTO public.attendance_records (id, session_id, student_id, status, recorded_at, approved_at)
  VALUES ('99000000-0000-0000-0000-000000000091', '99000000-0000-0000-0000-000000000090', '99000000-0000-0000-0000-000000000050', 'present', now(), now());

  INSERT INTO public.exams (id, section_id, exam_type, starts_at, ends_at, status)
  VALUES ('99000000-0000-0000-0000-000000000100', '99000000-0000-0000-0000-000000000060', 'midterm', now() + interval '7 days', now() + interval '7 days 2 hours', 'scheduled');

  INSERT INTO public.exam_student_assignments (id, exam_id, student_id, room_id, seat_number)
  VALUES ('99000000-0000-0000-0000-000000000104', '99000000-0000-0000-0000-000000000100', '99000000-0000-0000-0000-000000000050', '99000000-0000-0000-0000-000000000074', 1);

  -- تصويت نشط بأصوات مدلى بها (يجب أن يُمنع حذفه)
  INSERT INTO public.schedule_polls (id, department_id, term_id, opens_at, closes_at, status)
  VALUES ('99000000-0000-0000-0000-000000000110', '99000000-0000-0000-0000-000000000010', '99000000-0000-0000-0000-000000000031', now(), now() + interval '2 days', 'open');

  INSERT INTO public.poll_options (id, poll_id, schedule_reference, display_order)
  VALUES ('99000000-0000-0000-0000-000000000111', '99000000-0000-0000-0000-000000000110', 'ACTIVE-OPT-1', 1);

  INSERT INTO public.poll_votes (id, poll_id, student_id, option_id, submitted_at)
  VALUES ('99000000-0000-0000-0000-000000000112', '99000000-0000-0000-0000-000000000110', '99000000-0000-0000-0000-000000000050', '99000000-0000-0000-0000-000000000111', now());

  -- تصويت بلا أصوات (يجب أن يتسلسل حذفه إلى خياراته فقط)
  INSERT INTO public.schedule_polls (id, department_id, term_id, opens_at, closes_at, status)
  VALUES ('99000000-0000-0000-0000-000000000120', '99000000-0000-0000-0000-000000000010', '99000000-0000-0000-0000-000000000031', now() + interval '1 day', now() + interval '3 days', 'open');

  INSERT INTO public.poll_options (id, poll_id, schedule_reference, display_order)
  VALUES
    ('99000000-0000-0000-0000-000000000121', '99000000-0000-0000-0000-000000000120', 'DRAFT-OPT-1', 1),
    ('99000000-0000-0000-0000-000000000122', '99000000-0000-0000-0000-000000000120', 'DRAFT-OPT-2', 2);

  -- 1) ON DELETE RESTRICT — منع حذف طالب له سجل حضور تاريخي
  v_blocked := false;
  BEGIN
    DELETE FROM public.students WHERE id = '99000000-0000-0000-0000-000000000050';
  EXCEPTION WHEN foreign_key_violation THEN
    v_blocked := true;
  END;
  INSERT INTO fk_test_results VALUES (
    1, 'ON DELETE RESTRICT', 'fk_attendance_records_students (#26)',
    'DELETE FROM students (مرتبط بسجل حضور)',
    'رفض الحذف بخطأ SQLSTATE 23503 وبقاء سجل الطالب والحضور',
    CASE WHEN v_blocked THEN 'مُنع الحذف بنجاح (SQLSTATE 23503: foreign_key_violation)' ELSE 'خطأ: تم الحذف!' END,
    CASE WHEN v_blocked THEN 'PASS' ELSE 'FAIL' END
  );

  -- 2) ON DELETE RESTRICT — منع حذف تصويت نشط أُدلي فيه بأصوات
  v_blocked := false;
  BEGIN
    DELETE FROM public.schedule_polls WHERE id = '99000000-0000-0000-0000-000000000110';
  EXCEPTION WHEN foreign_key_violation THEN
    v_blocked := true;
  END;
  INSERT INTO fk_test_results VALUES (
    2, 'ON DELETE RESTRICT', 'fk_poll_votes_schedule_polls (#54)',
    'DELETE FROM schedule_polls (تصويت نشط له صوت مدلى به)',
    'رفض الحذف بخطأ SQLSTATE 23503 وحماية الأصوات المدلى بها',
    CASE WHEN v_blocked THEN 'مُنع الحذف بنجاح (SQLSTATE 23503: foreign_key_violation)' ELSE 'خطأ: تم حذف التصويت!' END,
    CASE WHEN v_blocked THEN 'PASS' ELSE 'FAIL' END
  );

  -- 3) ON UPDATE RESTRICT — منع تعديل المفتاح الأساسي المرجعي
  v_blocked := false;
  BEGIN
    UPDATE public.users SET id = '99000000-0000-0000-0000-000000000099' WHERE id = '99000000-0000-0000-0000-000000000001';
  EXCEPTION WHEN foreign_key_violation THEN
    v_blocked := true;
  END;
  INSERT INTO fk_test_results VALUES (
    3, 'ON UPDATE RESTRICT', 'fk_students_users (#9) + جميع القيود الـ 68',
    'UPDATE users SET id = <new_uuid>',
    'رفض تعديل المفتاح الأساسي بخطأ SQLSTATE 23503',
    CASE WHEN v_blocked THEN 'مُنع التعديل بنجاح (SQLSTATE 23503: foreign_key_violation)' ELSE 'خطأ: تم تعديل المفتاح!' END,
    CASE WHEN v_blocked THEN 'PASS' ELSE 'FAIL' END
  );

  -- 4) ON DELETE CASCADE — حذف تصويت مسودة بلا أصوات يتسلسل لخياراته
  DELETE FROM public.schedule_polls WHERE id = '99000000-0000-0000-0000-000000000120';
  SELECT count(*) INTO v_cnt FROM public.poll_options WHERE poll_id = '99000000-0000-0000-0000-000000000120';
  INSERT INTO fk_test_results VALUES (
    4, 'ON DELETE CASCADE', 'fk_poll_options_schedule_polls (#53)',
    'DELETE FROM schedule_polls (مسودة بلا أصوات مع خيارين)',
    'حذف المسودة وخياريها تلقائياً (0 خيارات متبقية) دون مساس بالتصويت النشط',
    format('تم الحذف المتسلسل بنجاح؛ عدد الخيارات المتبقية = %s', v_cnt),
    CASE WHEN v_cnt = 0 THEN 'PASS' ELSE 'FAIL' END
  );

  -- 5) ON DELETE CASCADE — حذف دور مؤقت يتسلسل لروابط صلاحياته
  DELETE FROM public.roles WHERE id = '99000000-0000-0000-0000-000000000020';
  SELECT count(*) INTO v_cnt FROM public.role_permissions WHERE role_id = '99000000-0000-0000-0000-000000000020';
  INSERT INTO fk_test_results VALUES (
    5, 'ON DELETE CASCADE', 'fk_role_permissions_roles (#3)',
    'DELETE FROM roles (دور تجريبي مرتبط بصلاحية)',
    'حذف روابط الصلاحيات التابعة للدور تلقائياً (0 روابط متبقية)',
    format('تم الحذف المتسلسل بنجاح؛ الروابط المتبقية = %s', v_cnt),
    CASE WHEN v_cnt = 0 THEN 'PASS' ELSE 'FAIL' END
  );

  -- 6) ON DELETE SET NULL — القيد #22 (fk_lectures_rooms)
  DELETE FROM public.rooms WHERE id = '99000000-0000-0000-0000-000000000072';
  SELECT room_id INTO v_room_id FROM public.lectures WHERE id = '99000000-0000-0000-0000-000000000082';
  INSERT INTO fk_test_results VALUES (
    6, 'ON DELETE SET NULL', 'fk_lectures_rooms (#22)',
    'DELETE FROM rooms (قاعة مرتبطة بمحاضرة)',
    'بقاء صف المحاضرة وتصفير room_id إلى NULL',
    format('بقي صف المحاضرة وقيمة room_id = %s', COALESCE(v_room_id::text, 'NULL')),
    CASE WHEN v_room_id IS NULL THEN 'PASS' ELSE 'FAIL' END
  );

  -- 7) ON DELETE SET NULL — القيد #39 (fk_room_bookings_lectures)
  DELETE FROM public.lectures WHERE id = '99000000-0000-0000-0000-000000000083';
  SELECT lecture_id INTO v_lecture_id FROM public.room_bookings WHERE id = '99000000-0000-0000-0000-000000000073';
  INSERT INTO fk_test_results VALUES (
    7, 'ON DELETE SET NULL', 'fk_room_bookings_lectures (#39)',
    'DELETE FROM lectures (محاضرة مرتبطة بحجز قاعة)',
    'بقاء صف حجز القاعة وتصفير lecture_id إلى NULL',
    format('بقي صف الحجز وقيمة lecture_id = %s', COALESCE(v_lecture_id::text, 'NULL')),
    CASE WHEN v_lecture_id IS NULL THEN 'PASS' ELSE 'FAIL' END
  );

  -- 8) ON DELETE SET NULL — القيد #48 (fk_exam_student_assignments_rooms)
  DELETE FROM public.rooms WHERE id = '99000000-0000-0000-0000-000000000074';
  SELECT room_id INTO v_room_id FROM public.exam_student_assignments WHERE id = '99000000-0000-0000-0000-000000000104';
  INSERT INTO fk_test_results VALUES (
    8, 'ON DELETE SET NULL', 'fk_exam_student_assignments_rooms (#48)',
    'DELETE FROM rooms (قاعة اختبار مخصصة لطالب)',
    'بقاء سجل جلوس الطالب وتصفير room_id إلى NULL',
    format('بقي سجل جلوس الطالب وقيمة room_id = %s', COALESCE(v_room_id::text, 'NULL')),
    CASE WHEN v_room_id IS NULL THEN 'PASS' ELSE 'FAIL' END
  );

  -- 9) التحقق الختامي: سلامة جميع السجلات التاريخية وعدم تأثرها بأي حذف متسلسل
  SELECT count(*) INTO v_hist_att FROM public.attendance_records WHERE id = '99000000-0000-0000-0000-000000000091';
  SELECT count(*) INTO v_hist_exam FROM public.exam_student_assignments WHERE id = '99000000-0000-0000-0000-000000000104';
  SELECT count(*) INTO v_hist_vote FROM public.poll_votes WHERE id = '99000000-0000-0000-0000-000000000112';

  INSERT INTO fk_test_results VALUES (
    9, 'INTEGRITY CHECK', 'attendance_records / exam_student_assignments / poll_votes',
    'فحص بقاء السجلات التاريخية بعد جميع اختبارات CASCADE و SET NULL',
    'بقاء سجل الحضور (1) وسجل الاختبار (1) والصوت المدلى به (1) سليمة بالكامل',
    format('حضور = %s | اختبار = %s | صوت مدلى به = %s', v_hist_att, v_hist_exam, v_hist_vote),
    CASE WHEN v_hist_att = 1 AND v_hist_exam = 1 AND v_hist_vote = 1 THEN 'PASS' ELSE 'FAIL' END
  );
END $$;

SELECT
  test_no,
  pattern,
  constraint_tested,
  operation,
  expected_behavior,
  actual_result,
  status
FROM fk_test_results
ORDER BY test_no;

ROLLBACK;

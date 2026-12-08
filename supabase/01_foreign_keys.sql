-- UniAxis — Task 03 "إنشاء Foreign Keys"
-- مفاتيح خارجية فقط عبر ALTER TABLE. لا قيود فرادة ولا فهارس ولا سياسات RLS ولا بيانات ولا CASCADE.
-- المصدر الحاكم: وثيقة «تحديد المفاتيح الأساسية والخارجية» (عبدالسلام ناصر، 6 ديسمبر 2026)، §5 «خريطة المفاتيح الخارجية المباشرة» (68 مرجعاً مباشراً).
-- مشروع Supabase: UniAxis — تُنفَّذ في SQL Editor. آمنة لإعادة التشغيل (كتل DO تتحقق من وجود القيد قبل فرضه).
-- الملف: 00_all.sql — كل المفاتيح الخارجية الـ68 مرتبة بعمق التبعية (الأهل قبل الأبناء).
-- يُنفَّذ دفعة واحدة بعد الفحص الأولي، أو استخدم الأجزاء 01–07 واحداً واحداً.

-- FK #1 — user_roles.user_id -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_roles_users' AND conrelid = 'public.user_roles'::regclass) THEN
        ALTER TABLE public.user_roles ADD CONSTRAINT fk_user_roles_users FOREIGN KEY (user_id) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #2 — user_roles.role_id -> roles.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_roles_roles' AND conrelid = 'public.user_roles'::regclass) THEN
        ALTER TABLE public.user_roles ADD CONSTRAINT fk_user_roles_roles FOREIGN KEY (role_id) REFERENCES public.roles (id);
    END IF;
END $$;

-- FK #3 — role_permissions.role_id -> roles.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_role_permissions_roles' AND conrelid = 'public.role_permissions'::regclass) THEN
        ALTER TABLE public.role_permissions ADD CONSTRAINT fk_role_permissions_roles FOREIGN KEY (role_id) REFERENCES public.roles (id);
    END IF;
END $$;

-- FK #4 — role_permissions.permission_id -> permissions.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_role_permissions_permissions' AND conrelid = 'public.role_permissions'::regclass) THEN
        ALTER TABLE public.role_permissions ADD CONSTRAINT fk_role_permissions_permissions FOREIGN KEY (permission_id) REFERENCES public.permissions (id);
    END IF;
END $$;

-- FK #5 — user_departments.user_id -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_departments_users' AND conrelid = 'public.user_departments'::regclass) THEN
        ALTER TABLE public.user_departments ADD CONSTRAINT fk_user_departments_users FOREIGN KEY (user_id) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #6 — user_departments.department_id -> academic_departments.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_departments_academic_departments' AND conrelid = 'public.user_departments'::regclass) THEN
        ALTER TABLE public.user_departments ADD CONSTRAINT fk_user_departments_academic_departments FOREIGN KEY (department_id) REFERENCES public.academic_departments (id);
    END IF;
END $$;

-- FK #7 — user_sessions.user_id -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_sessions_users' AND conrelid = 'public.user_sessions'::regclass) THEN
        ALTER TABLE public.user_sessions ADD CONSTRAINT fk_user_sessions_users FOREIGN KEY (user_id) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #8 — external_identities.user_id -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_external_identities_users' AND conrelid = 'public.external_identities'::regclass) THEN
        ALTER TABLE public.external_identities ADD CONSTRAINT fk_external_identities_users FOREIGN KEY (user_id) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #9 — students.user_id -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_students_users' AND conrelid = 'public.students'::regclass) THEN
        ALTER TABLE public.students ADD CONSTRAINT fk_students_users FOREIGN KEY (user_id) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #10 — instructors.user_id -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_instructors_users' AND conrelid = 'public.instructors'::regclass) THEN
        ALTER TABLE public.instructors ADD CONSTRAINT fk_instructors_users FOREIGN KEY (user_id) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #11 — academic_programs.department_id -> academic_departments.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_academic_programs_academic_departments' AND conrelid = 'public.academic_programs'::regclass) THEN
        ALTER TABLE public.academic_programs ADD CONSTRAINT fk_academic_programs_academic_departments FOREIGN KEY (department_id) REFERENCES public.academic_departments (id);
    END IF;
END $$;

-- FK #12 — academic_terms.academic_year_id -> academic_years.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_academic_terms_academic_years' AND conrelid = 'public.academic_terms'::regclass) THEN
        ALTER TABLE public.academic_terms ADD CONSTRAINT fk_academic_terms_academic_years FOREIGN KEY (academic_year_id) REFERENCES public.academic_years (id);
    END IF;
END $$;

-- FK #13 — courses.department_id -> academic_departments.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_courses_academic_departments' AND conrelid = 'public.courses'::regclass) THEN
        ALTER TABLE public.courses ADD CONSTRAINT fk_courses_academic_departments FOREIGN KEY (department_id) REFERENCES public.academic_departments (id);
    END IF;
END $$;

-- FK #33 — attendance_policies.department_id -> academic_departments.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_attendance_policies_academic_departments' AND conrelid = 'public.attendance_policies'::regclass) THEN
        ALTER TABLE public.attendance_policies ADD CONSTRAINT fk_attendance_policies_academic_departments FOREIGN KEY (department_id) REFERENCES public.academic_departments (id);
    END IF;
END $$;

-- FK #36 — rooms.department_id -> academic_departments.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_rooms_academic_departments' AND conrelid = 'public.rooms'::regclass) THEN
        ALTER TABLE public.rooms ADD CONSTRAINT fk_rooms_academic_departments FOREIGN KEY (department_id) REFERENCES public.academic_departments (id);
    END IF;
END $$;

-- FK #60 — notification_deliveries.notification_id -> notifications.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_notification_deliveries_notifications' AND conrelid = 'public.notification_deliveries'::regclass) THEN
        ALTER TABLE public.notification_deliveries ADD CONSTRAINT fk_notification_deliveries_notifications FOREIGN KEY (notification_id) REFERENCES public.notifications (id);
    END IF;
END $$;

-- FK #61 — report_jobs.requested_by -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_report_jobs_users' AND conrelid = 'public.report_jobs'::regclass) THEN
        ALTER TABLE public.report_jobs ADD CONSTRAINT fk_report_jobs_users FOREIGN KEY (requested_by) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #63 — audit_logs.actor_id -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_audit_logs_users' AND conrelid = 'public.audit_logs'::regclass) THEN
        ALTER TABLE public.audit_logs ADD CONSTRAINT fk_audit_logs_users FOREIGN KEY (actor_id) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #65 — data_import_jobs.requested_by -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_data_import_jobs_users' AND conrelid = 'public.data_import_jobs'::regclass) THEN
        ALTER TABLE public.data_import_jobs ADD CONSTRAINT fk_data_import_jobs_users FOREIGN KEY (requested_by) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #66 — sync_operations.user_id -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_sync_operations_users' AND conrelid = 'public.sync_operations'::regclass) THEN
        ALTER TABLE public.sync_operations ADD CONSTRAINT fk_sync_operations_users FOREIGN KEY (user_id) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #68 — device_registrations.user_id -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_device_registrations_users' AND conrelid = 'public.device_registrations'::regclass) THEN
        ALTER TABLE public.device_registrations ADD CONSTRAINT fk_device_registrations_users FOREIGN KEY (user_id) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #14 — course_sections.course_id -> courses.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_course_sections_courses' AND conrelid = 'public.course_sections'::regclass) THEN
        ALTER TABLE public.course_sections ADD CONSTRAINT fk_course_sections_courses FOREIGN KEY (course_id) REFERENCES public.courses (id);
    END IF;
END $$;

-- FK #15 — course_sections.term_id -> academic_terms.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_course_sections_academic_terms' AND conrelid = 'public.course_sections'::regclass) THEN
        ALTER TABLE public.course_sections ADD CONSTRAINT fk_course_sections_academic_terms FOREIGN KEY (term_id) REFERENCES public.academic_terms (id);
    END IF;
END $$;

-- FK #37 — room_availabilities.room_id -> rooms.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_room_availabilities_rooms' AND conrelid = 'public.room_availabilities'::regclass) THEN
        ALTER TABLE public.room_availabilities ADD CONSTRAINT fk_room_availabilities_rooms FOREIGN KEY (room_id) REFERENCES public.rooms (id);
    END IF;
END $$;

-- FK #51 — schedule_polls.department_id -> academic_departments.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_schedule_polls_academic_departments' AND conrelid = 'public.schedule_polls'::regclass) THEN
        ALTER TABLE public.schedule_polls ADD CONSTRAINT fk_schedule_polls_academic_departments FOREIGN KEY (department_id) REFERENCES public.academic_departments (id);
    END IF;
END $$;

-- FK #52 — schedule_polls.term_id -> academic_terms.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_schedule_polls_academic_terms' AND conrelid = 'public.schedule_polls'::regclass) THEN
        ALTER TABLE public.schedule_polls ADD CONSTRAINT fk_schedule_polls_academic_terms FOREIGN KEY (term_id) REFERENCES public.academic_terms (id);
    END IF;
END $$;

-- FK #62 — export_artifacts.report_job_id -> report_jobs.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_export_artifacts_report_jobs' AND conrelid = 'public.export_artifacts'::regclass) THEN
        ALTER TABLE public.export_artifacts ADD CONSTRAINT fk_export_artifacts_report_jobs FOREIGN KEY (report_job_id) REFERENCES public.report_jobs (id);
    END IF;
END $$;

-- FK #64 — audit_changes.audit_log_id -> audit_logs.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_audit_changes_audit_logs' AND conrelid = 'public.audit_changes'::regclass) THEN
        ALTER TABLE public.audit_changes ADD CONSTRAINT fk_audit_changes_audit_logs FOREIGN KEY (audit_log_id) REFERENCES public.audit_logs (id);
    END IF;
END $$;

-- FK #67 — sync_conflicts.operation_id -> sync_operations.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_sync_conflicts_sync_operations' AND conrelid = 'public.sync_conflicts'::regclass) THEN
        ALTER TABLE public.sync_conflicts ADD CONSTRAINT fk_sync_conflicts_sync_operations FOREIGN KEY (operation_id) REFERENCES public.sync_operations (id);
    END IF;
END $$;

-- FK #16 — student_enrollments.student_id -> students.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_student_enrollments_students' AND conrelid = 'public.student_enrollments'::regclass) THEN
        ALTER TABLE public.student_enrollments ADD CONSTRAINT fk_student_enrollments_students FOREIGN KEY (student_id) REFERENCES public.students (id);
    END IF;
END $$;

-- FK #17 — student_enrollments.section_id -> course_sections.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_student_enrollments_course_sections' AND conrelid = 'public.student_enrollments'::regclass) THEN
        ALTER TABLE public.student_enrollments ADD CONSTRAINT fk_student_enrollments_course_sections FOREIGN KEY (section_id) REFERENCES public.course_sections (id);
    END IF;
END $$;

-- FK #18 — instructor_assignments.instructor_id -> instructors.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_instructor_assignments_instructors' AND conrelid = 'public.instructor_assignments'::regclass) THEN
        ALTER TABLE public.instructor_assignments ADD CONSTRAINT fk_instructor_assignments_instructors FOREIGN KEY (instructor_id) REFERENCES public.instructors (id);
    END IF;
END $$;

-- FK #19 — instructor_assignments.section_id -> course_sections.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_instructor_assignments_course_sections' AND conrelid = 'public.instructor_assignments'::regclass) THEN
        ALTER TABLE public.instructor_assignments ADD CONSTRAINT fk_instructor_assignments_course_sections FOREIGN KEY (section_id) REFERENCES public.course_sections (id);
    END IF;
END $$;

-- FK #20 — lectures.section_id -> course_sections.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_lectures_course_sections' AND conrelid = 'public.lectures'::regclass) THEN
        ALTER TABLE public.lectures ADD CONSTRAINT fk_lectures_course_sections FOREIGN KEY (section_id) REFERENCES public.course_sections (id);
    END IF;
END $$;

-- FK #21 — lectures.instructor_id -> instructors.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_lectures_instructors' AND conrelid = 'public.lectures'::regclass) THEN
        ALTER TABLE public.lectures ADD CONSTRAINT fk_lectures_instructors FOREIGN KEY (instructor_id) REFERENCES public.instructors (id);
    END IF;
END $$;

-- FK #22 — lectures.room_id -> rooms.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_lectures_rooms' AND conrelid = 'public.lectures'::regclass) THEN
        ALTER TABLE public.lectures ADD CONSTRAINT fk_lectures_rooms FOREIGN KEY (room_id) REFERENCES public.rooms (id);
    END IF;
END $$;

-- FK #43 — exams.section_id -> course_sections.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_exams_course_sections' AND conrelid = 'public.exams'::regclass) THEN
        ALTER TABLE public.exams ADD CONSTRAINT fk_exams_course_sections FOREIGN KEY (section_id) REFERENCES public.course_sections (id);
    END IF;
END $$;

-- FK #53 — poll_options.poll_id -> schedule_polls.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_poll_options_schedule_polls' AND conrelid = 'public.poll_options'::regclass) THEN
        ALTER TABLE public.poll_options ADD CONSTRAINT fk_poll_options_schedule_polls FOREIGN KEY (poll_id) REFERENCES public.schedule_polls (id);
    END IF;
END $$;

-- FK #57 — poll_results.poll_id -> schedule_polls.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_poll_results_schedule_polls' AND conrelid = 'public.poll_results'::regclass) THEN
        ALTER TABLE public.poll_results ADD CONSTRAINT fk_poll_results_schedule_polls FOREIGN KEY (poll_id) REFERENCES public.schedule_polls (id);
    END IF;
END $$;

-- FK #58 — schedule_approvals.poll_id -> schedule_polls.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_schedule_approvals_schedule_polls' AND conrelid = 'public.schedule_approvals'::regclass) THEN
        ALTER TABLE public.schedule_approvals ADD CONSTRAINT fk_schedule_approvals_schedule_polls FOREIGN KEY (poll_id) REFERENCES public.schedule_polls (id);
    END IF;
END $$;

-- FK #59 — schedule_approvals.approved_by -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_schedule_approvals_users' AND conrelid = 'public.schedule_approvals'::regclass) THEN
        ALTER TABLE public.schedule_approvals ADD CONSTRAINT fk_schedule_approvals_users FOREIGN KEY (approved_by) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #23 — attendance_sessions.lecture_id -> lectures.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_attendance_sessions_lectures' AND conrelid = 'public.attendance_sessions'::regclass) THEN
        ALTER TABLE public.attendance_sessions ADD CONSTRAINT fk_attendance_sessions_lectures FOREIGN KEY (lecture_id) REFERENCES public.lectures (id);
    END IF;
END $$;

-- FK #34 — instructor_attendances.lecture_id -> lectures.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_instructor_attendances_lectures' AND conrelid = 'public.instructor_attendances'::regclass) THEN
        ALTER TABLE public.instructor_attendances ADD CONSTRAINT fk_instructor_attendances_lectures FOREIGN KEY (lecture_id) REFERENCES public.lectures (id);
    END IF;
END $$;

-- FK #35 — instructor_attendances.instructor_id -> instructors.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_instructor_attendances_instructors' AND conrelid = 'public.instructor_attendances'::regclass) THEN
        ALTER TABLE public.instructor_attendances ADD CONSTRAINT fk_instructor_attendances_instructors FOREIGN KEY (instructor_id) REFERENCES public.instructors (id);
    END IF;
END $$;

-- FK #38 — room_bookings.room_id -> rooms.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_room_bookings_rooms' AND conrelid = 'public.room_bookings'::regclass) THEN
        ALTER TABLE public.room_bookings ADD CONSTRAINT fk_room_bookings_rooms FOREIGN KEY (room_id) REFERENCES public.rooms (id);
    END IF;
END $$;

-- FK #39 — room_bookings.lecture_id -> lectures.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_room_bookings_lectures' AND conrelid = 'public.room_bookings'::regclass) THEN
        ALTER TABLE public.room_bookings ADD CONSTRAINT fk_room_bookings_lectures FOREIGN KEY (lecture_id) REFERENCES public.lectures (id);
    END IF;
END $$;

-- FK #40 — room_bookings.created_by -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_room_bookings_users' AND conrelid = 'public.room_bookings'::regclass) THEN
        ALTER TABLE public.room_bookings ADD CONSTRAINT fk_room_bookings_users FOREIGN KEY (created_by) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #44 — exam_room_assignments.exam_id -> exams.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_exam_room_assignments_exams' AND conrelid = 'public.exam_room_assignments'::regclass) THEN
        ALTER TABLE public.exam_room_assignments ADD CONSTRAINT fk_exam_room_assignments_exams FOREIGN KEY (exam_id) REFERENCES public.exams (id);
    END IF;
END $$;

-- FK #45 — exam_room_assignments.room_id -> rooms.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_exam_room_assignments_rooms' AND conrelid = 'public.exam_room_assignments'::regclass) THEN
        ALTER TABLE public.exam_room_assignments ADD CONSTRAINT fk_exam_room_assignments_rooms FOREIGN KEY (room_id) REFERENCES public.rooms (id);
    END IF;
END $$;

-- FK #46 — exam_student_assignments.exam_id -> exams.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_exam_student_assignments_exams' AND conrelid = 'public.exam_student_assignments'::regclass) THEN
        ALTER TABLE public.exam_student_assignments ADD CONSTRAINT fk_exam_student_assignments_exams FOREIGN KEY (exam_id) REFERENCES public.exams (id);
    END IF;
END $$;

-- FK #47 — exam_student_assignments.student_id -> students.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_exam_student_assignments_students' AND conrelid = 'public.exam_student_assignments'::regclass) THEN
        ALTER TABLE public.exam_student_assignments ADD CONSTRAINT fk_exam_student_assignments_students FOREIGN KEY (student_id) REFERENCES public.students (id);
    END IF;
END $$;

-- FK #48 — exam_student_assignments.room_id -> rooms.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_exam_student_assignments_rooms' AND conrelid = 'public.exam_student_assignments'::regclass) THEN
        ALTER TABLE public.exam_student_assignments ADD CONSTRAINT fk_exam_student_assignments_rooms FOREIGN KEY (room_id) REFERENCES public.rooms (id);
    END IF;
END $$;

-- FK #49 — exam_invigilators.exam_id -> exams.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_exam_invigilators_exams' AND conrelid = 'public.exam_invigilators'::regclass) THEN
        ALTER TABLE public.exam_invigilators ADD CONSTRAINT fk_exam_invigilators_exams FOREIGN KEY (exam_id) REFERENCES public.exams (id);
    END IF;
END $$;

-- FK #50 — exam_invigilators.instructor_id -> instructors.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_exam_invigilators_instructors' AND conrelid = 'public.exam_invigilators'::regclass) THEN
        ALTER TABLE public.exam_invigilators ADD CONSTRAINT fk_exam_invigilators_instructors FOREIGN KEY (instructor_id) REFERENCES public.instructors (id);
    END IF;
END $$;

-- FK #54 — poll_votes.poll_id -> schedule_polls.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_poll_votes_schedule_polls' AND conrelid = 'public.poll_votes'::regclass) THEN
        ALTER TABLE public.poll_votes ADD CONSTRAINT fk_poll_votes_schedule_polls FOREIGN KEY (poll_id) REFERENCES public.schedule_polls (id);
    END IF;
END $$;

-- FK #55 — poll_votes.student_id -> students.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_poll_votes_students' AND conrelid = 'public.poll_votes'::regclass) THEN
        ALTER TABLE public.poll_votes ADD CONSTRAINT fk_poll_votes_students FOREIGN KEY (student_id) REFERENCES public.students (id);
    END IF;
END $$;

-- FK #56 — poll_votes.option_id -> poll_options.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_poll_votes_poll_options' AND conrelid = 'public.poll_votes'::regclass) THEN
        ALTER TABLE public.poll_votes ADD CONSTRAINT fk_poll_votes_poll_options FOREIGN KEY (option_id) REFERENCES public.poll_options (id);
    END IF;
END $$;

-- FK #24 — attendance_tokens.session_id -> attendance_sessions.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_attendance_tokens_attendance_sessions' AND conrelid = 'public.attendance_tokens'::regclass) THEN
        ALTER TABLE public.attendance_tokens ADD CONSTRAINT fk_attendance_tokens_attendance_sessions FOREIGN KEY (session_id) REFERENCES public.attendance_sessions (id);
    END IF;
END $$;

-- FK #25 — attendance_records.session_id -> attendance_sessions.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_attendance_records_attendance_sessions' AND conrelid = 'public.attendance_records'::regclass) THEN
        ALTER TABLE public.attendance_records ADD CONSTRAINT fk_attendance_records_attendance_sessions FOREIGN KEY (session_id) REFERENCES public.attendance_sessions (id);
    END IF;
END $$;

-- FK #26 — attendance_records.student_id -> students.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_attendance_records_students' AND conrelid = 'public.attendance_records'::regclass) THEN
        ALTER TABLE public.attendance_records ADD CONSTRAINT fk_attendance_records_students FOREIGN KEY (student_id) REFERENCES public.students (id);
    END IF;
END $$;

-- FK #41 — room_booking_revisions.booking_id -> room_bookings.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_room_booking_revisions_room_bookings' AND conrelid = 'public.room_booking_revisions'::regclass) THEN
        ALTER TABLE public.room_booking_revisions ADD CONSTRAINT fk_room_booking_revisions_room_bookings FOREIGN KEY (booking_id) REFERENCES public.room_bookings (id);
    END IF;
END $$;

-- FK #42 — room_booking_revisions.changed_by -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_room_booking_revisions_users' AND conrelid = 'public.room_booking_revisions'::regclass) THEN
        ALTER TABLE public.room_booking_revisions ADD CONSTRAINT fk_room_booking_revisions_users FOREIGN KEY (changed_by) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #27 — attendance_revisions.attendance_record_id -> attendance_records.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_attendance_revisions_attendance_records' AND conrelid = 'public.attendance_revisions'::regclass) THEN
        ALTER TABLE public.attendance_revisions ADD CONSTRAINT fk_attendance_revisions_attendance_records FOREIGN KEY (attendance_record_id) REFERENCES public.attendance_records (id);
    END IF;
END $$;

-- FK #28 — attendance_revisions.changed_by -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_attendance_revisions_users' AND conrelid = 'public.attendance_revisions'::regclass) THEN
        ALTER TABLE public.attendance_revisions ADD CONSTRAINT fk_attendance_revisions_users FOREIGN KEY (changed_by) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #29 — absence_excuses.attendance_record_id -> attendance_records.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_absence_excuses_attendance_records' AND conrelid = 'public.absence_excuses'::regclass) THEN
        ALTER TABLE public.absence_excuses ADD CONSTRAINT fk_absence_excuses_attendance_records FOREIGN KEY (attendance_record_id) REFERENCES public.attendance_records (id);
    END IF;
END $$;

-- FK #30 — absence_excuses.submitted_by -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_absence_excuses_users' AND conrelid = 'public.absence_excuses'::regclass) THEN
        ALTER TABLE public.absence_excuses ADD CONSTRAINT fk_absence_excuses_users FOREIGN KEY (submitted_by) REFERENCES public.users (id);
    END IF;
END $$;

-- FK #31 — attendance_appeals.attendance_record_id -> attendance_records.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_attendance_appeals_attendance_records' AND conrelid = 'public.attendance_appeals'::regclass) THEN
        ALTER TABLE public.attendance_appeals ADD CONSTRAINT fk_attendance_appeals_attendance_records FOREIGN KEY (attendance_record_id) REFERENCES public.attendance_records (id);
    END IF;
END $$;

-- FK #32 — attendance_appeals.submitted_by -> users.id (قرار المفاتيح §5)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_attendance_appeals_users' AND conrelid = 'public.attendance_appeals'::regclass) THEN
        ALTER TABLE public.attendance_appeals ADD CONSTRAINT fk_attendance_appeals_users FOREIGN KEY (submitted_by) REFERENCES public.users (id);
    END IF;
END $$;

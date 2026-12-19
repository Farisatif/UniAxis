-- UniAxis | Synthetic test data cleanup
-- Deletes only records created by the matching synthetic test data script.
-- Uses deterministic UUIDs. No CASCADE. Reference data is preserved.
-- IMPORTANT: COMMIT makes these deletions permanent.

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.test_id(p_table text, p_n integer)
RETURNS uuid
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT md5('TEST-UNIAXIS:' || p_table || ':' || p_n::text)::uuid
$$;

-- 1. Notification and synchronization dependent records
DELETE FROM public.notification_deliveries
WHERE id IN (
    SELECT pg_temp.test_id('notification_deliveries', g)
    FROM generate_series(1,30) g
);

DELETE FROM public.sync_conflicts
WHERE id IN (
    SELECT pg_temp.test_id('sync_conflicts', g)
    FROM generate_series(1,2) g
);

DELETE FROM public.sync_checkpoints
WHERE id IN (
    SELECT pg_temp.test_id('sync_checkpoints', g)
    FROM generate_series(1,3) g
);

DELETE FROM public.sync_operations
WHERE id IN (
    SELECT pg_temp.test_id('sync_operations', g)
    FROM generate_series(1,8) g
);

-- 2. Audit and export dependent records
DELETE FROM public.audit_changes
WHERE id IN (
    SELECT pg_temp.test_id('audit_changes', g)
    FROM generate_series(1,10) g
);

DELETE FROM public.export_artifacts
WHERE id IN (
    SELECT pg_temp.test_id('export_artifacts', g)
    FROM generate_series(1,3) g
);

DELETE FROM public.audit_logs
WHERE id IN (
    SELECT pg_temp.test_id('audit_logs', g)
    FROM generate_series(1,20) g
);

-- 3. Scheduling and polling records
DELETE FROM public.schedule_approvals
WHERE id = pg_temp.test_id('schedule_approvals', 1);

DELETE FROM public.poll_votes
WHERE id IN (
    SELECT pg_temp.test_id('poll_votes', g)
    FROM generate_series(1,30) g
);

DELETE FROM public.poll_results
WHERE id IN (
    SELECT pg_temp.test_id('poll_results', g)
    FROM generate_series(1,2) g
);

DELETE FROM public.poll_options
WHERE id IN (
    SELECT pg_temp.test_id('poll_options', g)
    FROM generate_series(1,9) g
);

DELETE FROM public.schedule_polls
WHERE id IN (
    SELECT pg_temp.test_id('schedule_polls', g)
    FROM generate_series(1,3) g
);

-- 4. Examination records
DELETE FROM public.exam_invigilators
WHERE id IN (
    SELECT pg_temp.test_id('exam_invigilators', g)
    FROM generate_series(1,6) g
);

DELETE FROM public.exam_student_assignments
WHERE id IN (
    SELECT pg_temp.test_id('exam_student_assignments', g)
    FROM generate_series(1,60) g
);

DELETE FROM public.exam_room_assignments
WHERE id IN (
    SELECT pg_temp.test_id('exam_room_assignments', g)
    FROM generate_series(1,6) g
);

DELETE FROM public.exams
WHERE id IN (
    SELECT pg_temp.test_id('exams', g)
    FROM generate_series(1,6) g
);

-- 5. Attendance dependent records
DELETE FROM public.attendance_appeals
WHERE id IN (
    SELECT pg_temp.test_id('attendance_appeals', g)
    FROM generate_series(1,8) g
);

DELETE FROM public.absence_excuses
WHERE id IN (
    SELECT pg_temp.test_id('absence_excuses', g)
    FROM generate_series(1,12) g
);

DELETE FROM public.attendance_revisions
WHERE id IN (
    SELECT pg_temp.test_id('attendance_revisions', g)
    FROM generate_series(1,8) g
);

DELETE FROM public.attendance_records
WHERE id IN (
    SELECT pg_temp.test_id('attendance_records', g)
    FROM generate_series(1,200) g
);

DELETE FROM public.attendance_tokens
WHERE id IN (
    SELECT pg_temp.test_id('attendance_tokens', g)
    FROM generate_series(1,24) g
);

DELETE FROM public.attendance_sessions
WHERE id IN (
    SELECT pg_temp.test_id('attendance_sessions', g)
    FROM generate_series(1,32) g
);

DELETE FROM public.instructor_attendances
WHERE id IN (
    SELECT pg_temp.test_id('instructor_attendances', g)
    FROM generate_series(1,32) g
);

DELETE FROM public.attendance_policies
WHERE id IN (
    SELECT pg_temp.test_id('attendance_policies', g)
    FROM generate_series(1,2) g
);

-- 6. Room booking and lecture records
DELETE FROM public.room_booking_revisions
WHERE id IN (
    SELECT pg_temp.test_id('room_booking_revisions', g)
    FROM generate_series(1,3) g
);

DELETE FROM public.room_bookings
WHERE id IN (
    SELECT pg_temp.test_id('room_bookings', g)
    FROM generate_series(1,8) g
);

DELETE FROM public.lectures
WHERE id IN (
    SELECT pg_temp.test_id('lectures', g)
    FROM generate_series(1,32) g
);

DELETE FROM public.room_availabilities
WHERE id IN (
    SELECT pg_temp.test_id('room_availabilities', g)
    FROM generate_series(1,12) g
);

-- 7. Academic assignments and enrollments
DELETE FROM public.instructor_assignments
WHERE id IN (
    SELECT pg_temp.test_id('instructor_assignments', g)
    FROM generate_series(1,16) g
);

DELETE FROM public.student_enrollments
WHERE id IN (
    SELECT pg_temp.test_id('student_enrollments', g)
    FROM generate_series(1,60) g
);

DELETE FROM public.course_sections
WHERE id IN (
    SELECT pg_temp.test_id('course_sections', g)
    FROM generate_series(1,16) g
);

-- 8. Other user-related and operational records
DELETE FROM public.report_jobs
WHERE id IN (
    SELECT pg_temp.test_id('report_jobs', g)
    FROM generate_series(1,5) g
);

DELETE FROM public.data_import_jobs
WHERE id IN (
    SELECT pg_temp.test_id('data_import_jobs', g)
    FROM generate_series(1,4) g
);

DELETE FROM public.backup_jobs
WHERE id IN (
    SELECT pg_temp.test_id('backup_jobs', g)
    FROM generate_series(1,3) g
);

DELETE FROM public.notifications
WHERE id IN (
    SELECT pg_temp.test_id('notifications', g)
    FROM generate_series(1,25) g
);

DELETE FROM public.user_sessions
WHERE id IN (
    SELECT pg_temp.test_id('user_sessions', g)
    FROM generate_series(1,20) g
);

DELETE FROM public.external_identities
WHERE id IN (
    SELECT pg_temp.test_id('external_identities', g)
    FROM generate_series(1,5) g
);

DELETE FROM public.device_registrations
WHERE id IN (
    SELECT pg_temp.test_id('device_registrations', g)
    FROM generate_series(1,10) g
);

-- 9. Academic and organizational test records
DELETE FROM public.students
WHERE id IN (
    SELECT pg_temp.test_id('students', g)
    FROM generate_series(1,20) g
);

DELETE FROM public.instructors
WHERE id IN (
    SELECT pg_temp.test_id('instructors', g)
    FROM generate_series(1,5) g
);

DELETE FROM public.courses
WHERE id IN (
    SELECT pg_temp.test_id('courses', g)
    FROM generate_series(1,12) g
);

DELETE FROM public.academic_terms
WHERE id IN (
    SELECT pg_temp.test_id('academic_terms', g)
    FROM generate_series(1,4) g
);

DELETE FROM public.academic_programs
WHERE id IN (
    SELECT pg_temp.test_id('academic_programs', g)
    FROM generate_series(1,4) g
);

DELETE FROM public.academic_years
WHERE id IN (
    SELECT pg_temp.test_id('academic_years', g)
    FROM generate_series(1,2) g
);

DELETE FROM public.rooms
WHERE id IN (
    SELECT pg_temp.test_id('rooms', g)
    FROM generate_series(1,6) g
);

-- 10. Synthetic users: delete last after dependent records
DELETE FROM public.users
WHERE id IN (
    SELECT pg_temp.test_id('users', g)
    FROM generate_series(1,25) g
);

-- Verification: remaining synthetic rows by deterministic IDs
SELECT 'users' AS table_name, count(*) AS remaining_rows
FROM public.users
WHERE id IN (
    SELECT pg_temp.test_id('users', g)
    FROM generate_series(1,25) g
)
UNION ALL
SELECT 'students', count(*)
FROM public.students
WHERE id IN (
    SELECT pg_temp.test_id('students', g)
    FROM generate_series(1,20) g
)
UNION ALL
SELECT 'attendance_records', count(*)
FROM public.attendance_records
WHERE id IN (
    SELECT pg_temp.test_id('attendance_records', g)
    FROM generate_series(1,200) g
);

-- Permanent deletion of only the deterministic synthetic test records above.
COMMIT;

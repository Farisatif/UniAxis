-- ============================================================================
-- UniAxis | Relationship Testing - Complete SQL Package
-- Includes: temporary test data INSERTs, relationship/JOIN SELECT tests,
-- orphan checks, duplicate checks, JOIN multiplication checks, result counts.
-- Schema definitions are NOT modified.
--
-- IMPORTANT EXECUTION NOTES:
-- 1) Confirm this is the approved test database before running the INSERT section.
-- 2) Run the INSERT section ONCE only. Re-running it will normally cause duplicate
--    primary-key/unique-value errors because the test IDs are deterministic.
-- 3) After the INSERT transaction succeeds, execute each SELECT test block below
--    separately (highlight the block and choose Run) to capture every result set.
-- 4) The cleanup section at the end is commented out and will NOT run.
--    Use it only after saving all test evidence and with project-owner approval.
-- ============================================================================

-- UniAxis | Temporary relationship-test data
-- Run ONLY after confirming this is the intended test database and obtaining project-owner approval.
-- Deterministic IDs use the 90000000-... namespace so the inserted rows can be identified and removed.
-- This script INSERTS test rows. It does not alter table definitions.

BEGIN;

INSERT INTO public.users (id, full_name, email, phone, status, created_at)
VALUES
('90000000-0000-0000-0000-000000000001', 'UniAxis Relationship Test Student', 'uni-axis-test-student@example.invalid', NULL, 'active', now()),
('90000000-0000-0000-0000-000000000002', 'UniAxis Relationship Test Instructor', 'uni-axis-test-instructor@example.invalid', NULL, 'active', now());

INSERT INTO public.academic_departments (id, code, name, status)
VALUES ('90000000-0000-0000-0000-000000000010', 'TEST-DEPT', 'UniAxis Relationship Test Department', 'active');

INSERT INTO public.roles (id, name, description)
VALUES ('90000000-0000-0000-0000-000000000020', 'relationship_test_role', 'Temporary role for relationship testing');

INSERT INTO public.permissions (id, code, description)
VALUES ('90000000-0000-0000-0000-000000000021', 'relationship_test.permission', 'Temporary permission for relationship testing');

INSERT INTO public.role_permissions (role_id, permission_id)
VALUES ('90000000-0000-0000-0000-000000000020', '90000000-0000-0000-0000-000000000021');

INSERT INTO public.user_departments (user_id, department_id, membership_status)
VALUES ('90000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000010', 'active');

INSERT INTO public.user_roles (user_id, role_id, scope_id)
VALUES ('90000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000020', NULL);

INSERT INTO public.academic_years (id, name, start_date, end_date)
VALUES ('90000000-0000-0000-0000-000000000030', 'UniAxis Test Academic Year', DATE '2026-01-01', DATE '2026-12-31');

INSERT INTO public.academic_terms (id, academic_year_id, name, start_date, end_date)
VALUES ('90000000-0000-0000-0000-000000000031', '90000000-0000-0000-0000-000000000030', 'UniAxis Test Term', DATE '2026-09-01', DATE '2026-12-31');

INSERT INTO public.courses (id, department_id, course_code, title, credit_hours)
VALUES ('90000000-0000-0000-0000-000000000040', '90000000-0000-0000-0000-000000000010', 'TEST-101', 'UniAxis Relationship Test Course', 3);

INSERT INTO public.students (id, user_id, student_number, academic_status)
VALUES ('90000000-0000-0000-0000-000000000050', '90000000-0000-0000-0000-000000000001', 'TEST-STU-001', 'active');

INSERT INTO public.instructors (id, user_id, employee_number, academic_status)
VALUES ('90000000-0000-0000-0000-000000000051', '90000000-0000-0000-0000-000000000002', 'TEST-INS-001', 'active');

INSERT INTO public.course_sections (id, course_id, term_id, section_code, status)
VALUES ('90000000-0000-0000-0000-000000000060', '90000000-0000-0000-0000-000000000040', '90000000-0000-0000-0000-000000000031', 'TEST-SEC-01', 'active');

INSERT INTO public.student_enrollments (id, student_id, section_id, status, enrolled_at)
VALUES ('90000000-0000-0000-0000-000000000061', '90000000-0000-0000-0000-000000000050', '90000000-0000-0000-0000-000000000060', 'enrolled', now());

INSERT INTO public.rooms (id, department_id, code, name, capacity, room_type, status)
VALUES ('90000000-0000-0000-0000-000000000070', '90000000-0000-0000-0000-000000000010', 'TEST-RM-01', 'UniAxis Test Room', 30, 'classroom', 'active');

INSERT INTO public.lectures (id, section_id, instructor_id, room_id, starts_at, ends_at, status)
VALUES ('90000000-0000-0000-0000-000000000080', '90000000-0000-0000-0000-000000000060', '90000000-0000-0000-0000-000000000051', '90000000-0000-0000-0000-000000000070', now() + interval '1 day', now() + interval '1 day 1 hour', 'scheduled');

INSERT INTO public.room_bookings (id, room_id, lecture_id, starts_at, ends_at, status, created_by)
VALUES ('90000000-0000-0000-0000-000000000071', '90000000-0000-0000-0000-000000000070', '90000000-0000-0000-0000-000000000080', now() + interval '1 day', now() + interval '1 day 1 hour', 'confirmed', '90000000-0000-0000-0000-000000000001');

INSERT INTO public.attendance_sessions (id, lecture_id, opened_at, closed_at, status)
VALUES ('90000000-0000-0000-0000-000000000090', '90000000-0000-0000-0000-000000000080', now(), now() + interval '1 hour', 'closed');

INSERT INTO public.attendance_records (id, session_id, student_id, status, recorded_at, approved_at)
VALUES ('90000000-0000-0000-0000-000000000091', '90000000-0000-0000-0000-000000000090', '90000000-0000-0000-0000-000000000050', 'present', now(), now());

INSERT INTO public.exams (id, section_id, exam_type, starts_at, ends_at, status)
VALUES ('90000000-0000-0000-0000-000000000100', '90000000-0000-0000-0000-000000000060', 'midterm', now() + interval '7 days', now() + interval '7 days 2 hours', 'scheduled');

INSERT INTO public.exam_room_assignments (id, exam_id, room_id, capacity, status)
VALUES ('90000000-0000-0000-0000-000000000101', '90000000-0000-0000-0000-000000000100', '90000000-0000-0000-0000-000000000070', 30, 'assigned');

INSERT INTO public.exam_student_assignments (id, exam_id, student_id, room_id, seat_number)
VALUES ('90000000-0000-0000-0000-000000000102', '90000000-0000-0000-0000-000000000100', '90000000-0000-0000-0000-000000000050', '90000000-0000-0000-0000-000000000070', 1);

INSERT INTO public.schedule_polls (id, department_id, term_id, opens_at, closes_at, status)
VALUES ('90000000-0000-0000-0000-000000000110', '90000000-0000-0000-0000-000000000010', '90000000-0000-0000-0000-000000000031', now(), now() + interval '2 days', 'open');

INSERT INTO public.poll_options (id, poll_id, schedule_reference, display_order)
VALUES ('90000000-0000-0000-0000-000000000111', '90000000-0000-0000-0000-000000000110', 'TEST-SCHEDULE-OPTION-1', 1);

INSERT INTO public.poll_votes (id, poll_id, student_id, option_id, submitted_at)
VALUES ('90000000-0000-0000-0000-000000000112', '90000000-0000-0000-0000-000000000110', '90000000-0000-0000-0000-000000000050', '90000000-0000-0000-0000-000000000111', now());

COMMIT;

-- Expected: each relevant JOIN path should now return at least one test row.
-- Run UniAxis_Relationship_Tests.sql after this script.


-- UniAxis | Relationship & JOIN Tests
-- Read-only SELECT statements. No schema or data modifications.
-- Column names were matched against the uploaded Supabase schema export (54 tables / 267 columns).
-- Run in Supabase SQL Editor. Save each result for the report.

-- 0) Test context
SELECT current_database() AS database_name,
       current_schema() AS schema_name,
       current_timestamp AS tested_at;

-- 1) BASIC RELATIONSHIPS

-- 1.1 AcademicDepartment -> Course
SELECT d.id AS department_id, d.name AS department_name,
       c.id AS course_id, c.course_code, c.title
FROM public.academic_departments d
JOIN public.courses c ON c.department_id = d.id
ORDER BY d.name, c.course_code;

-- 1.2 Course -> CourseSection
SELECT c.course_code, c.title, cs.id AS section_id,
       cs.section_code, cs.status AS section_status
FROM public.courses c
JOIN public.course_sections cs ON cs.course_id = c.id
ORDER BY c.course_code, cs.section_code;

-- 1.3 Student -> StudentEnrollment -> CourseSection
SELECT s.id AS student_id, s.student_number,
       se.id AS enrollment_id, se.status AS enrollment_status,
       cs.id AS section_id, cs.section_code
FROM public.students s
JOIN public.student_enrollments se ON se.student_id = s.id
JOIN public.course_sections cs ON cs.id = se.section_id
ORDER BY s.student_number, cs.section_code;

-- 1.4 Lecture -> AttendanceSession
SELECT l.id AS lecture_id, l.starts_at, l.ends_at,
       ats.id AS attendance_session_id, ats.status AS session_status
FROM public.lectures l
JOIN public.attendance_sessions ats ON ats.lecture_id = l.id
ORDER BY l.starts_at;

-- 1.5 AttendanceSession -> AttendanceRecord -> Student
SELECT ats.id AS session_id, ar.id AS attendance_record_id,
       ar.status AS attendance_status, s.student_number, ar.recorded_at
FROM public.attendance_sessions ats
JOIN public.attendance_records ar ON ar.session_id = ats.id
JOIN public.students s ON s.id = ar.student_id
ORDER BY ats.opened_at, s.student_number;

-- 1.6 Instructor -> Lecture
SELECT i.id AS instructor_id, i.employee_number,
       l.id AS lecture_id, l.starts_at, l.ends_at, l.status
FROM public.instructors i
JOIN public.lectures l ON l.instructor_id = i.id
ORDER BY l.starts_at;

-- 1.7 Room -> RoomBooking
SELECT r.id AS room_id, r.code AS room_code,
       rb.id AS booking_id, rb.starts_at, rb.ends_at, rb.status
FROM public.rooms r
JOIN public.room_bookings rb ON rb.room_id = r.id
ORDER BY r.code, rb.starts_at;

-- 2) COMPOUND RELATIONSHIPS (MULTI-TABLE JOINS)

-- 2.1 AcademicYear -> AcademicTerm -> CourseSection -> Course -> StudentEnrollment -> Student
SELECT ay.name AS academic_year, at.name AS academic_term,
       c.course_code, c.title, cs.section_code,
       s.student_number, se.status AS enrollment_status
FROM public.academic_years ay
JOIN public.academic_terms at ON at.academic_year_id = ay.id
JOIN public.course_sections cs ON cs.term_id = at.id
JOIN public.courses c ON c.id = cs.course_id
JOIN public.student_enrollments se ON se.section_id = cs.id
JOIN public.students s ON s.id = se.student_id
ORDER BY ay.name, at.name, c.course_code, cs.section_code, s.student_number;

-- 2.2 Student attendance path: Student -> AttendanceRecord -> AttendanceSession -> Lecture -> CourseSection -> Course
SELECT s.student_number, ar.status AS attendance_status,
       ats.id AS attendance_session_id, l.starts_at,
       cs.section_code, c.course_code, c.title
FROM public.students s
JOIN public.attendance_records ar ON ar.student_id = s.id
JOIN public.attendance_sessions ats ON ats.id = ar.session_id
JOIN public.lectures l ON l.id = ats.lecture_id
JOIN public.course_sections cs ON cs.id = l.section_id
JOIN public.courses c ON c.id = cs.course_id
ORDER BY l.starts_at, s.student_number;

-- 2.3 Instructor teaching path: Instructor -> Lecture -> CourseSection -> Course
SELECT i.employee_number, l.id AS lecture_id, l.starts_at,
       cs.section_code, c.course_code, c.title
FROM public.instructors i
JOIN public.lectures l ON l.instructor_id = i.id
JOIN public.course_sections cs ON cs.id = l.section_id
JOIN public.courses c ON c.id = cs.course_id
ORDER BY i.employee_number, l.starts_at;

-- 2.4 Exam -> CourseSection -> Course -> ExamRoomAssignment -> Room
SELECT e.id AS exam_id, e.exam_type, e.starts_at,
       c.course_code, cs.section_code,
       era.capacity AS assigned_capacity, r.code AS room_code, r.name AS room_name
FROM public.exams e
JOIN public.course_sections cs ON cs.id = e.section_id
JOIN public.courses c ON c.id = cs.course_id
LEFT JOIN public.exam_room_assignments era ON era.exam_id = e.id
LEFT JOIN public.rooms r ON r.id = era.room_id
ORDER BY e.starts_at, c.course_code, r.code;

-- 2.5 Exam -> ExamStudentAssignment -> Student and assigned Room
SELECT e.id AS exam_id, e.exam_type,
       s.student_number, esa.seat_number, r.code AS room_code
FROM public.exams e
JOIN public.exam_student_assignments esa ON esa.exam_id = e.id
JOIN public.students s ON s.id = esa.student_id
LEFT JOIN public.rooms r ON r.id = esa.room_id
ORDER BY e.starts_at, s.student_number;

-- 2.6 SchedulePoll -> PollVote -> Student and PollOption
SELECT sp.id AS poll_id, sp.status AS poll_status,
       s.student_number, po.id AS option_id, po.display_order,
       pv.submitted_at
FROM public.schedule_polls sp
JOIN public.poll_votes pv ON pv.poll_id = sp.id
JOIN public.students s ON s.id = pv.student_id
JOIN public.poll_options po ON po.id = pv.option_id
ORDER BY sp.opens_at, s.student_number, po.display_order;

-- 2.7 User -> UserDepartment -> AcademicDepartment
SELECT u.id AS user_id, u.full_name, ud.membership_status,
       d.code AS department_code, d.name AS department_name
FROM public.users u
JOIN public.user_departments ud ON ud.user_id = u.id
JOIN public.academic_departments d ON d.id = ud.department_id
ORDER BY u.full_name, d.name;

-- 2.8 Role -> RolePermission -> Permission
SELECT r.id AS role_id, r.name AS role_name,
       p.id AS permission_id, p.code AS permission_code, p.description
FROM public.roles r
JOIN public.role_permissions rp ON rp.role_id = r.id
JOIN public.permissions p ON p.id = rp.permission_id
ORDER BY r.name, p.code;

-- 2.9 VERIFIED COMPOUND PATH: Student -> Enrollment -> Course -> Lecture -> Attendance
-- This is the exact comprehensive student/attendance query shown in the execution evidence.
SELECT
    s.student_number,
    u.full_name AS student_name,
    se.status AS enrollment_status,
    cs.section_code,
    c.course_code,
    c.title AS course_name,
    at.name AS academic_term,
    ay.name AS academic_year,
    i.employee_number AS instructor_number,
    l.id AS lecture_id,
    ats.id AS attendance_session_id,
    ar.status AS attendance_status
FROM public.students s
JOIN public.users u ON u.id = s.user_id
JOIN public.student_enrollments se ON se.student_id = s.id
JOIN public.course_sections cs ON cs.id = se.section_id
JOIN public.courses c ON c.id = cs.course_id
JOIN public.academic_terms at ON at.id = cs.term_id
JOIN public.academic_years ay ON ay.id = at.academic_year_id
JOIN public.lectures l ON l.section_id = cs.id
JOIN public.instructors i ON i.id = l.instructor_id
JOIN public.attendance_sessions ats ON ats.lecture_id = l.id
JOIN public.attendance_records ar
  ON ar.session_id = ats.id AND ar.student_id = s.id;

-- 2.10 VERIFIED COMPOUND PATH: Exam -> Section -> Course -> Student -> Room
SELECT
    e.id AS exam_id,
    e.exam_type,
    c.course_code,
    cs.section_code,
    s.student_number,
    esa.seat_number,
    r.code AS room_code,
    r.name AS room_name
FROM public.exams e
JOIN public.course_sections cs ON cs.id = e.section_id
JOIN public.courses c ON c.id = cs.course_id
JOIN public.exam_student_assignments esa ON esa.exam_id = e.id
JOIN public.students s ON s.id = esa.student_id
LEFT JOIN public.rooms r ON r.id = esa.room_id;

-- 2.11 VERIFIED COMPOUND PATH: Poll -> Options -> Votes -> Student
SELECT
    sp.id AS poll_id,
    sp.status AS poll_status,
    po.id AS option_id,
    po.display_order,
    pv.id AS vote_id,
    s.student_number,
    pv.submitted_at
FROM public.schedule_polls sp
JOIN public.poll_options po ON po.poll_id = sp.id
JOIN public.poll_votes pv ON pv.option_id = po.id
JOIN public.students s ON s.id = pv.student_id;

-- 3) RESULT VALIDATION: ORPHANS IN THE JOIN PATHS
-- Expected: orphan_rows = 0 for each checked relationship.
SELECT 'courses.department_id -> academic_departments.id' AS relationship,
       COUNT(*) AS orphan_rows
FROM public.courses x LEFT JOIN public.academic_departments p ON p.id = x.department_id
WHERE x.department_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'course_sections.course_id -> courses.id', COUNT(*)
FROM public.course_sections x LEFT JOIN public.courses p ON p.id = x.course_id
WHERE x.course_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'course_sections.term_id -> academic_terms.id', COUNT(*)
FROM public.course_sections x LEFT JOIN public.academic_terms p ON p.id = x.term_id
WHERE x.term_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'student_enrollments.student_id -> students.id', COUNT(*)
FROM public.student_enrollments x LEFT JOIN public.students p ON p.id = x.student_id
WHERE x.student_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'student_enrollments.section_id -> course_sections.id', COUNT(*)
FROM public.student_enrollments x LEFT JOIN public.course_sections p ON p.id = x.section_id
WHERE x.section_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'attendance_records.session_id -> attendance_sessions.id', COUNT(*)
FROM public.attendance_records x LEFT JOIN public.attendance_sessions p ON p.id = x.session_id
WHERE x.session_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'attendance_records.student_id -> students.id', COUNT(*)
FROM public.attendance_records x LEFT JOIN public.students p ON p.id = x.student_id
WHERE x.student_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'attendance_sessions.lecture_id -> lectures.id', COUNT(*)
FROM public.attendance_sessions x LEFT JOIN public.lectures p ON p.id = x.lecture_id
WHERE x.lecture_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'lectures.section_id -> course_sections.id', COUNT(*)
FROM public.lectures x LEFT JOIN public.course_sections p ON p.id = x.section_id
WHERE x.section_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'lectures.instructor_id -> instructors.id', COUNT(*)
FROM public.lectures x LEFT JOIN public.instructors p ON p.id = x.instructor_id
WHERE x.instructor_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'room_bookings.room_id -> rooms.id', COUNT(*)
FROM public.room_bookings x LEFT JOIN public.rooms p ON p.id = x.room_id
WHERE x.room_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'exams.section_id -> course_sections.id', COUNT(*)
FROM public.exams x LEFT JOIN public.course_sections p ON p.id = x.section_id
WHERE x.section_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'poll_votes.option_id -> poll_options.id', COUNT(*)
FROM public.poll_votes x LEFT JOIN public.poll_options p ON p.id = x.option_id
WHERE x.option_id IS NOT NULL AND p.id IS NULL
ORDER BY relationship;

-- 4) DUPLICATE / JOIN MULTIPLICATION CHECKS
-- 4.1 More than one enrollment for the same student in the same section.
-- Review rows; whether duplicates are invalid depends on the approved enrollment rule.
SELECT student_id, section_id, COUNT(*) AS row_count
FROM public.student_enrollments
GROUP BY student_id, section_id
HAVING COUNT(*) > 1
ORDER BY row_count DESC;

-- 4.2 More than one attendance record for the same student in the same session.
SELECT session_id, student_id, COUNT(*) AS row_count
FROM public.attendance_records
GROUP BY session_id, student_id
HAVING COUNT(*) > 1
ORDER BY row_count DESC;

-- 4.3 Compare raw joined rows with distinct parent records to expose row multiplication.
SELECT COUNT(*) AS joined_rows,
       COUNT(DISTINCT e.id) AS distinct_exams,
       COUNT(*) - COUNT(DISTINCT e.id) AS additional_rows_from_child_joins
FROM public.exams e
LEFT JOIN public.exam_room_assignments era ON era.exam_id = e.id
LEFT JOIN public.exam_student_assignments esa ON esa.exam_id = e.id;

SELECT COUNT(*) AS joined_rows,
       COUNT(DISTINCT sp.id) AS distinct_polls,
       COUNT(*) - COUNT(DISTINCT sp.id) AS additional_rows_from_child_joins
FROM public.schedule_polls sp
LEFT JOIN public.poll_options po ON po.poll_id = sp.id
LEFT JOIN public.poll_votes pv ON pv.poll_id = sp.id;

-- 5) COUNTS TO DOCUMENT THE ACTUAL JOIN RESULTS
SELECT 'courses -> course_sections' AS tested_path,
       COUNT(*) AS joined_rows,
       COUNT(DISTINCT c.id) AS distinct_parent_rows
FROM public.courses c JOIN public.course_sections cs ON cs.course_id = c.id
UNION ALL
SELECT 'students -> student_enrollments', COUNT(*), COUNT(DISTINCT s.id)
FROM public.students s JOIN public.student_enrollments se ON se.student_id = s.id
UNION ALL
SELECT 'lectures -> attendance_sessions', COUNT(*), COUNT(DISTINCT l.id)
FROM public.lectures l JOIN public.attendance_sessions ats ON ats.lecture_id = l.id
UNION ALL
SELECT 'schedule_polls -> poll_votes', COUNT(*), COUNT(DISTINCT sp.id)
FROM public.schedule_polls sp JOIN public.poll_votes pv ON pv.poll_id = sp.id
ORDER BY tested_path;


-- ============================================================================
-- OPTIONAL CLEANUP (INTENTIONALLY COMMENTED OUT; DO NOT RUN WITH THE TESTS)
-- Run only after saving evidence and confirming approval to remove test rows.
-- ============================================================================
-- -- UniAxis | Remove temporary relationship-test data
-- -- Run only after capturing all test query results.
-- -- Deletes only rows with the reserved 90000000-... test IDs.
--
-- BEGIN;
--
-- DELETE FROM public.poll_votes WHERE id = '90000000-0000-0000-0000-000000000112';
-- DELETE FROM public.poll_options WHERE id = '90000000-0000-0000-0000-000000000111';
-- DELETE FROM public.schedule_polls WHERE id = '90000000-0000-0000-0000-000000000110';
-- DELETE FROM public.exam_student_assignments WHERE id = '90000000-0000-0000-0000-000000000102';
-- DELETE FROM public.exam_room_assignments WHERE id = '90000000-0000-0000-0000-000000000101';
-- DELETE FROM public.exams WHERE id = '90000000-0000-0000-0000-000000000100';
-- DELETE FROM public.attendance_records WHERE id = '90000000-0000-0000-0000-000000000091';
-- DELETE FROM public.attendance_sessions WHERE id = '90000000-0000-0000-0000-000000000090';
-- DELETE FROM public.room_bookings WHERE id = '90000000-0000-0000-0000-000000000071';
-- DELETE FROM public.lectures WHERE id = '90000000-0000-0000-0000-000000000080';
-- DELETE FROM public.rooms WHERE id = '90000000-0000-0000-0000-000000000070';
-- DELETE FROM public.student_enrollments WHERE id = '90000000-0000-0000-0000-000000000061';
-- DELETE FROM public.course_sections WHERE id = '90000000-0000-0000-0000-000000000060';
-- DELETE FROM public.instructors WHERE id = '90000000-0000-0000-0000-000000000051';
-- DELETE FROM public.students WHERE id = '90000000-0000-0000-0000-000000000050';
-- DELETE FROM public.courses WHERE id = '90000000-0000-0000-0000-000000000040';
-- DELETE FROM public.academic_terms WHERE id = '90000000-0000-0000-0000-000000000031';
-- DELETE FROM public.academic_years WHERE id = '90000000-0000-0000-0000-000000000030';
-- DELETE FROM public.user_roles
--  WHERE user_id = '90000000-0000-0000-0000-000000000001'
--    AND role_id = '90000000-0000-0000-0000-000000000020';
-- DELETE FROM public.user_departments
--  WHERE user_id = '90000000-0000-0000-0000-000000000001'
--    AND department_id = '90000000-0000-0000-0000-000000000010';
-- DELETE FROM public.role_permissions
--  WHERE role_id = '90000000-0000-0000-0000-000000000020'
--    AND permission_id = '90000000-0000-0000-0000-000000000021';
-- DELETE FROM public.permissions WHERE id = '90000000-0000-0000-0000-000000000021';
-- DELETE FROM public.roles WHERE id = '90000000-0000-0000-0000-000000000020';
-- DELETE FROM public.academic_departments WHERE id = '90000000-0000-0000-0000-000000000010';
-- DELETE FROM public.users
--  WHERE id IN (
--    '90000000-0000-0000-0000-000000000001',
--    '90000000-0000-0000-0000-000000000002'
--  );
--
-- COMMIT;

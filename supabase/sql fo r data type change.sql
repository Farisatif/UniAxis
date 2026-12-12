









-- UniAxis: Text Column Length Audit
-- READ-ONLY audit of existing table data.
-- Creates only a temporary table for the current session.

CREATE TEMP TABLE text_length_audit (
    table_name TEXT,
    column_name TEXT,
    proposed_limit INTEGER,
    current_max_length BIGINT,
    rows_exceeding_limit BIGINT
);

DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT *
        FROM (VALUES
            ('academic_departments', 'name', 150),
            ('academic_programs', 'name', 200),
            ('academic_terms', 'name', 100),
            ('academic_years', 'name', 50),
            ('audit_changes', 'field_name', 100),
            ('courses', 'title', 250),
            ('notifications', 'title', 250),
            ('permissions', 'description', 500),
            ('roles', 'name', 100),
            ('roles', 'description', 500),
            ('rooms', 'name', 100),
            ('users', 'full_name', 200),
            ('users', 'email', 254),
            ('users', 'phone', 32),

            ('absence_excuses', 'status', 30),
            ('academic_departments', 'status', 30),
            ('attendance_appeals', 'status', 30),
            ('attendance_records', 'status', 30),
            ('attendance_sessions', 'status', 30),
            ('backup_jobs', 'status', 30),
            ('course_sections', 'status', 30),
            ('data_import_jobs', 'status', 30),

            ('academic_departments', 'code', 50),
            ('academic_programs', 'code', 50),
            ('course_sections', 'section_code', 50),
            ('courses', 'course_code', 50),
            ('audit_logs', 'entity_type', 50),
            ('audit_logs', 'result', 30),

            ('exam_room_assignments', 'status', 30),
            ('exams', 'status', 30),
            ('instructor_attendances', 'status', 30),
            ('lectures', 'status', 30),
            ('notification_deliveries', 'status', 30),
            ('poll_results', 'status', 30),
            ('room_bookings', 'status', 30),
            ('schedule_polls', 'status', 30),
            ('student_enrollments', 'status', 30),
            ('sync_conflicts', 'status', 30),
            ('sync_operations', 'status', 30),

            ('external_identities', 'provider', 50),
            ('instructor_assignments', 'assignment_type', 50),
            ('instructors', 'academic_status', 30),
            ('students', 'academic_status', 30),
            ('exam_invigilators', 'assignment_status', 30),
            ('notifications', 'type', 50),
            ('notification_deliveries', 'channel', 30),
            ('report_jobs', 'report_type', 50),
            ('room_availabilities', 'availability_status', 30),
            ('rooms', 'room_type', 50),
            ('sync_conflicts', 'conflict_type', 50),
            ('sync_operations', 'operation_type', 50),

            ('permissions', 'code', 100),
            ('rooms', 'code', 50),
            ('exams', 'exam_type', 30),
            ('data_import_jobs', 'source_type', 50),
            ('data_versions', 'entity_type', 50),
            ('sync_conflicts', 'entity_type', 50),
            ('system_settings', 'scope_type', 30),
            ('user_departments', 'membership_status', 30),

            ('attendance_tokens', 'token_hash', 255),
            ('backup_jobs', 'storage_reference', 1024),
            ('device_registrations', 'device_identifier', 255),
            ('export_artifacts', 'file_reference', 1024),
            ('external_identities', 'external_subject', 255),
            ('poll_options', 'schedule_reference', 500),

            ('absence_excuses', 'reason', 1000),
            ('attendance_appeals', 'reason', 1000),
            ('attendance_revisions', 'reason', 1000),
            ('notifications', 'body', 2000),

            ('report_jobs', 'status', 30),
            ('rooms', 'status', 30),
            ('users', 'status', 30),
            ('notification_deliveries', 'provider_id', 100),
            ('audit_logs', 'action', 100),
            ('instructors', 'employee_number', 50),
            ('students', 'student_number', 50),
            ('schedule_approvals', 'final_schedule_id', 255),
            ('sync_operations', 'client_operation_id', 255),
            ('system_settings', 'setting_key', 150)
        ) AS t(table_name, column_name, proposed_limit)
    LOOP
        EXECUTE format(
            'INSERT INTO pg_temp.text_length_audit
             SELECT %L, %L, %s,
                    COALESCE(MAX(char_length(%I)), 0),
                    COUNT(*) FILTER (
                        WHERE char_length(%I) > %s
                    )
             FROM %I.%I',
            r.table_name,
            r.column_name,
            r.proposed_limit,
            r.column_name,
            r.column_name,
            r.proposed_limit,
            'public',
            r.table_name
        );
    END LOOP;
END $$;

SELECT
    table_name,
    column_name,
    proposed_limit,
    current_max_length,
    rows_exceeding_limit
FROM text_length_audit
ORDER BY
    rows_exceeding_limit DESC,
    table_name,
    column_name;





   


















BEGIN;

-- 1. Preflight: verify all 79 target columns exist
--    in public schema and are currently TEXT.
DO $$
DECLARE
    invalid_columns TEXT;
BEGIN
    SELECT string_agg(
        v.table_name || '.' || v.column_name,
        ', '
    )
    INTO invalid_columns
    FROM (
        VALUES
        ('academic_departments','name'),
        ('academic_programs','name'),
        ('academic_terms','name'),
        ('academic_years','name'),
        ('audit_changes','field_name'),
        ('courses','title'),
        ('notifications','title'),
        ('permissions','description'),
        ('roles','name'),
        ('roles','description'),
        ('rooms','name'),
        ('users','full_name'),
        ('users','email'),
        ('users','phone'),
        ('absence_excuses','status'),
        ('academic_departments','status'),
        ('attendance_appeals','status'),
        ('attendance_records','status'),
        ('attendance_sessions','status'),
        ('backup_jobs','status'),
        ('course_sections','status'),
        ('data_import_jobs','status'),
        ('academic_departments','code'),
        ('academic_programs','code'),
        ('course_sections','section_code'),
        ('courses','course_code'),
        ('audit_logs','entity_type'),
        ('audit_logs','result'),
        ('exam_room_assignments','status'),
        ('exams','status'),
        ('instructor_attendances','status'),
        ('lectures','status'),
        ('notification_deliveries','status'),
        ('poll_results','status'),
        ('room_bookings','status'),
        ('schedule_polls','status'),
        ('student_enrollments','status'),
        ('sync_conflicts','status'),
        ('sync_operations','status'),
        ('external_identities','provider'),
        ('instructor_assignments','assignment_type'),
        ('instructors','academic_status'),
        ('students','academic_status'),
        ('exam_invigilators','assignment_status'),
        ('notifications','type'),
        ('notification_deliveries','channel'),
        ('report_jobs','report_type'),
        ('room_availabilities','availability_status'),
        ('rooms','room_type'),
        ('sync_conflicts','conflict_type'),
        ('sync_operations','operation_type'),
        ('permissions','code'),
        ('rooms','code'),
        ('exams','exam_type'),
        ('data_import_jobs','source_type'),
        ('data_versions','entity_type'),
        ('sync_conflicts','entity_type'),
        ('system_settings','scope_type'),
        ('user_departments','membership_status'),
        ('attendance_tokens','token_hash'),
        ('backup_jobs','storage_reference'),
        ('device_registrations','device_identifier'),
        ('export_artifacts','file_reference'),
        ('external_identities','external_subject'),
        ('poll_options','schedule_reference'),
        ('absence_excuses','reason'),
        ('attendance_appeals','reason'),
        ('attendance_revisions','reason'),
        ('notifications','body'),
        ('report_jobs','status'),
        ('rooms','status'),
        ('users','status'),
        ('notification_deliveries','provider_id'),
        ('audit_logs','action'),
        ('instructors','employee_number'),
        ('students','student_number'),
        ('schedule_approvals','final_schedule_id'),
        ('sync_operations','client_operation_id'),
        ('system_settings','setting_key')
    ) AS v(table_name, column_name)
    LEFT JOIN information_schema.columns c
      ON c.table_schema = 'public'
     AND c.table_name = v.table_name
     AND c.column_name = v.column_name
    WHERE c.column_name IS NULL
       OR c.data_type <> 'text';

    IF invalid_columns IS NOT NULL THEN
        RAISE EXCEPTION
            'Preflight failed. Missing or non-TEXT columns: %',
            invalid_columns;
    END IF;
END $$;

-- 2. Apply approved VARCHAR lengths.

ALTER TABLE public.academic_departments ALTER COLUMN name TYPE varchar(150);
ALTER TABLE public.academic_programs ALTER COLUMN name TYPE varchar(200);
ALTER TABLE public.academic_terms ALTER COLUMN name TYPE varchar(100);
ALTER TABLE public.academic_years ALTER COLUMN name TYPE varchar(50);
ALTER TABLE public.audit_changes ALTER COLUMN field_name TYPE varchar(100);
ALTER TABLE public.courses ALTER COLUMN title TYPE varchar(250);
ALTER TABLE public.notifications ALTER COLUMN title TYPE varchar(250);
ALTER TABLE public.permissions ALTER COLUMN description TYPE varchar(500);
ALTER TABLE public.roles ALTER COLUMN name TYPE varchar(100);
ALTER TABLE public.roles ALTER COLUMN description TYPE varchar(500);
ALTER TABLE public.rooms ALTER COLUMN name TYPE varchar(100);
ALTER TABLE public.users ALTER COLUMN full_name TYPE varchar(200);

ALTER TABLE public.users ALTER COLUMN email TYPE varchar(254);
ALTER TABLE public.users ALTER COLUMN phone TYPE varchar(32);

ALTER TABLE public.absence_excuses ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.academic_departments ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.attendance_appeals ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.attendance_records ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.attendance_sessions ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.backup_jobs ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.course_sections ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.data_import_jobs ALTER COLUMN status TYPE varchar(30);

ALTER TABLE public.academic_departments ALTER COLUMN code TYPE varchar(50);
ALTER TABLE public.academic_programs ALTER COLUMN code TYPE varchar(50);
ALTER TABLE public.course_sections ALTER COLUMN section_code TYPE varchar(50);
ALTER TABLE public.courses ALTER COLUMN course_code TYPE varchar(50);
ALTER TABLE public.audit_logs ALTER COLUMN entity_type TYPE varchar(50);
ALTER TABLE public.audit_logs ALTER COLUMN result TYPE varchar(30);

ALTER TABLE public.exam_room_assignments ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.exams ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.instructor_attendances ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.lectures ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.notification_deliveries ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.poll_results ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.room_bookings ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.schedule_polls ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.student_enrollments ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.sync_conflicts ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.sync_operations ALTER COLUMN status TYPE varchar(30);

ALTER TABLE public.external_identities ALTER COLUMN provider TYPE varchar(50);
ALTER TABLE public.instructor_assignments ALTER COLUMN assignment_type TYPE varchar(50);
ALTER TABLE public.instructors ALTER COLUMN academic_status TYPE varchar(30);
ALTER TABLE public.students ALTER COLUMN academic_status TYPE varchar(30);
ALTER TABLE public.exam_invigilators ALTER COLUMN assignment_status TYPE varchar(30);
ALTER TABLE public.notifications ALTER COLUMN type TYPE varchar(50);
ALTER TABLE public.notification_deliveries ALTER COLUMN channel TYPE varchar(30);
ALTER TABLE public.report_jobs ALTER COLUMN report_type TYPE varchar(50);
ALTER TABLE public.room_availabilities ALTER COLUMN availability_status TYPE varchar(30);
ALTER TABLE public.rooms ALTER COLUMN room_type TYPE varchar(50);
ALTER TABLE public.sync_conflicts ALTER COLUMN conflict_type TYPE varchar(50);
ALTER TABLE public.sync_operations ALTER COLUMN operation_type TYPE varchar(50);

ALTER TABLE public.permissions ALTER COLUMN code TYPE varchar(100);
ALTER TABLE public.rooms ALTER COLUMN code TYPE varchar(50);
ALTER TABLE public.exams ALTER COLUMN exam_type TYPE varchar(30);
ALTER TABLE public.data_import_jobs ALTER COLUMN source_type TYPE varchar(50);
ALTER TABLE public.data_versions ALTER COLUMN entity_type TYPE varchar(50);
ALTER TABLE public.sync_conflicts ALTER COLUMN entity_type TYPE varchar(50);
ALTER TABLE public.system_settings ALTER COLUMN scope_type TYPE varchar(30);
ALTER TABLE public.user_departments ALTER COLUMN membership_status TYPE varchar(30);

ALTER TABLE public.attendance_tokens ALTER COLUMN token_hash TYPE varchar(255);
ALTER TABLE public.backup_jobs ALTER COLUMN storage_reference TYPE varchar(1024);
ALTER TABLE public.device_registrations ALTER COLUMN device_identifier TYPE varchar(255);
ALTER TABLE public.export_artifacts ALTER COLUMN file_reference TYPE varchar(1024);
ALTER TABLE public.external_identities ALTER COLUMN external_subject TYPE varchar(255);
ALTER TABLE public.poll_options ALTER COLUMN schedule_reference TYPE varchar(500);

ALTER TABLE public.absence_excuses ALTER COLUMN reason TYPE varchar(1000);
ALTER TABLE public.attendance_appeals ALTER COLUMN reason TYPE varchar(1000);
ALTER TABLE public.attendance_revisions ALTER COLUMN reason TYPE varchar(1000);
ALTER TABLE public.notifications ALTER COLUMN body TYPE varchar(2000);

ALTER TABLE public.report_jobs ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.rooms ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.users ALTER COLUMN status TYPE varchar(30);
ALTER TABLE public.notification_deliveries ALTER COLUMN provider_id TYPE varchar(100);
ALTER TABLE public.audit_logs ALTER COLUMN action TYPE varchar(100);

ALTER TABLE public.instructors ALTER COLUMN employee_number TYPE varchar(50);
ALTER TABLE public.students ALTER COLUMN student_number TYPE varchar(50);
ALTER TABLE public.schedule_approvals ALTER COLUMN final_schedule_id TYPE varchar(255);
ALTER TABLE public.sync_operations ALTER COLUMN client_operation_id TYPE varchar(255);
ALTER TABLE public.system_settings ALTER COLUMN setting_key TYPE varchar(150);

-- 3. Commit all changes together.
COMMIT;







BEGIN;

DO $$
DECLARE
    item RECORD;
    negative_count BIGINT;
    column_type TEXT;
    constraint_exists BOOLEAN;
BEGIN
    FOR item IN
        SELECT *
        FROM (VALUES
            ('attendance_policies', 'late_threshold',
             'chk_attendance_policies_late_threshold_nonnegative'),
            ('attendance_policies', 'absence_limit',
             'chk_attendance_policies_absence_limit_nonnegative'),
            ('courses', 'credit_hours',
             'chk_courses_credit_hours_nonnegative'),
            ('data_versions', 'version_number',
             'chk_data_versions_version_number_nonnegative'),
            ('exam_room_assignments', 'capacity',
             'chk_exam_room_assignments_capacity_nonnegative'),
            ('exam_student_assignments', 'seat_number',
             'chk_exam_student_assignments_seat_number_nonnegative'),
            ('poll_options', 'display_order',
             'chk_poll_options_display_order_nonnegative'),
            ('rooms', 'capacity',
             'chk_rooms_capacity_nonnegative')
        ) AS t(table_name, column_name, constraint_name)
    LOOP
        -- Verify column exists and is INTEGER.
        SELECT data_type
        INTO column_type
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = item.table_name
          AND column_name = item.column_name;

        IF column_type IS DISTINCT FROM 'integer' THEN
            RAISE EXCEPTION
                'Missing column or unexpected type: public.%.%',
                item.table_name, item.column_name;
        END IF;

        -- Verify no negative values exist.
        EXECUTE format(
            'SELECT COUNT(*) FROM public.%I WHERE %I < 0',
            item.table_name, item.column_name
        )
        INTO negative_count;

        IF negative_count > 0 THEN
            RAISE EXCEPTION
                'Negative values found in public.%.%: % rows',
                item.table_name, item.column_name, negative_count;
        END IF;

        -- Avoid silently reusing an existing constraint name.
        SELECT EXISTS (
            SELECT 1
            FROM pg_constraint
            WHERE conname = item.constraint_name
        )
        INTO constraint_exists;

        IF constraint_exists THEN
            RAISE EXCEPTION
                'Constraint name already exists: %',
                item.constraint_name;
        END IF;

        -- Add the non-negative CHECK constraint.
        EXECUTE format(
            'ALTER TABLE public.%I
             ADD CONSTRAINT %I CHECK (%I >= 0)',
            item.table_name,
            item.constraint_name,
            item.column_name
        );
    END LOOP;
END $$;

COMMIT;












BEGIN;

DO $$
DECLARE
    item RECORD;
    rejected BOOLEAN;
BEGIN
    FOR item IN
        SELECT *
        FROM (VALUES
            ('attendance_policies', 'late_threshold'),
            ('attendance_policies', 'absence_limit'),
            ('courses', 'credit_hours'),
            ('data_versions', 'version_number'),
            ('exam_room_assignments', 'capacity'),
            ('exam_student_assignments', 'seat_number'),
            ('poll_options', 'display_order'),
            ('rooms', 'capacity')
        ) AS t(table_name, column_name)
    LOOP
        rejected := FALSE;

        BEGIN
            EXECUTE format(
                'INSERT INTO public.%I (%I) VALUES (-1)',
                item.table_name,
                item.column_name
            );
        EXCEPTION WHEN check_violation THEN
            rejected := TRUE;
        END;

        IF NOT rejected THEN
            RAISE EXCEPTION
                'TEST FAILED: Negative value was accepted in %.%',
                item.table_name, item.column_name;
        END IF;

        RAISE NOTICE 'PASS: Negative value rejected in %.%',
            item.table_name, item.column_name;
    END LOOP;
END $$;

ROLLBACK;






CREATE TEMP TABLE IF NOT EXISTS status_value_audit (
    table_name TEXT,
    column_name TEXT,
    status_value TEXT,
    row_count BIGINT
);

TRUNCATE TABLE status_value_audit;

DO $$
DECLARE
    item RECORD;
BEGIN
    FOR item IN
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND data_type = 'character varying'
          AND (
              column_name ILIKE '%status%'
              OR column_name ILIKE '%state%'
          )
    LOOP
        EXECUTE format(
            'INSERT INTO pg_temp.status_value_audit
             SELECT %L, %L,
                    COALESCE(%I::text, ''<NULL>''),
                    COUNT(*)
             FROM public.%I
             GROUP BY 3',
            item.table_name,
            item.column_name,
            item.column_name,
            item.table_name
        );
    END LOOP;
END $$;

SELECT
    table_name,
    column_name,
    status_value,
    row_count
FROM status_value_audit
ORDER BY table_name, column_name, status_value;












SHOW TIME ZONE;











WITH target_columns(table_name, column_name) AS (
    VALUES
    ('absence_excuses','status'),
    ('academic_departments','status'),
    ('attendance_appeals','status'),
    ('attendance_records','status'),
    ('attendance_sessions','status'),
    ('backup_jobs','status'),
    ('course_sections','status'),
    ('data_import_jobs','status'),
    ('exam_invigilators','assignment_status'),
    ('exam_room_assignments','status'),
    ('exams','status'),
    ('instructor_attendances','status'),
    ('instructors','academic_status'),
    ('lectures','status'),
    ('notification_deliveries','status'),
    ('poll_results','status'),
    ('report_jobs','status'),
    ('room_availabilities','availability_status'),
    ('room_bookings','status'),
    ('rooms','status'),
    ('schedule_polls','status'),
    ('student_enrollments','status'),
    ('students','academic_status'),
    ('sync_conflicts','status'),
    ('sync_operations','status'),
    ('user_departments','membership_status'),
    ('users','status')
)





BEGIN;

-- 1. Attendance
CREATE TYPE attendance_record_status AS ENUM
('present', 'absent', 'late', 'excused');

CREATE TYPE attendance_session_status AS ENUM
('scheduled', 'open', 'closed', 'cancelled');

CREATE TYPE absence_excuse_status AS ENUM
('submitted', 'under_review', 'approved', 'rejected', 'withdrawn');

CREATE TYPE attendance_appeal_status AS ENUM
('submitted', 'under_review', 'accepted', 'rejected', 'withdrawn');

CREATE TYPE instructor_attendance_status AS ENUM
('present', 'absent', 'late', 'excused');

-- 2. Academic
CREATE TYPE department_status AS ENUM
('active', 'inactive');

CREATE TYPE course_section_status AS ENUM
('planned', 'active', 'closed', 'cancelled');

CREATE TYPE student_academic_status AS ENUM
('active', 'suspended', 'graduated', 'withdrawn');

CREATE TYPE instructor_academic_status AS ENUM
('active', 'inactive', 'suspended');

CREATE TYPE enrollment_status AS ENUM
('enrolled', 'withdrawn', 'completed', 'cancelled');

-- 3. Accounts and membership
CREATE TYPE user_account_status AS ENUM
('active', 'disabled', 'pending', 'suspended');

CREATE TYPE department_membership_status AS ENUM
('active', 'inactive', 'suspended');

-- 4. Exams
CREATE TYPE exam_status AS ENUM
('draft', 'scheduled', 'in_progress', 'completed', 'cancelled');

CREATE TYPE exam_room_assignment_status AS ENUM
('assigned', 'confirmed', 'cancelled');

CREATE TYPE exam_invigilator_status AS ENUM
('assigned', 'confirmed', 'declined', 'cancelled');

-- 5. Rooms and bookings
CREATE TYPE room_status AS ENUM
('active', 'inactive', 'maintenance');

CREATE TYPE room_availability_status AS ENUM
('available', 'unavailable', 'maintenance');

CREATE TYPE room_booking_status AS ENUM
('pending', 'confirmed', 'rejected', 'cancelled', 'completed');

-- 6. Polls
CREATE TYPE schedule_poll_status AS ENUM
('draft', 'open', 'closed', 'cancelled');

CREATE TYPE poll_result_status AS ENUM
('pending', 'calculated', 'approved', 'published');

-- 7. Lectures
CREATE TYPE lecture_status AS ENUM
('scheduled', 'in_progress', 'completed', 'cancelled');

-- 8. Notifications and background jobs
CREATE TYPE notification_delivery_status AS ENUM
('pending', 'sent', 'delivered', 'failed', 'cancelled');

CREATE TYPE report_job_status AS ENUM
('pending', 'processing', 'completed', 'failed', 'cancelled');

CREATE TYPE backup_job_status AS ENUM
('pending', 'running', 'completed', 'failed', 'cancelled');

CREATE TYPE data_import_job_status AS ENUM
('pending', 'validating', 'processing', 'completed', 'failed', 'cancelled');

-- 9. Synchronization
CREATE TYPE sync_operation_status AS ENUM
('pending', 'running', 'completed', 'failed', 'cancelled');

CREATE TYPE sync_conflict_status AS ENUM
('detected', 'under_review', 'resolved', 'ignored');


-- 10. Convert the 27 columns

ALTER TABLE public.absence_excuses
ALTER COLUMN status TYPE absence_excuse_status
USING status::absence_excuse_status;

ALTER TABLE public.academic_departments
ALTER COLUMN status TYPE department_status
USING status::department_status;

ALTER TABLE public.attendance_appeals
ALTER COLUMN status TYPE attendance_appeal_status
USING status::attendance_appeal_status;

ALTER TABLE public.attendance_records
ALTER COLUMN status TYPE attendance_record_status
USING status::attendance_record_status;

ALTER TABLE public.attendance_sessions
ALTER COLUMN status TYPE attendance_session_status
USING status::attendance_session_status;

ALTER TABLE public.backup_jobs
ALTER COLUMN status TYPE backup_job_status
USING status::backup_job_status;

ALTER TABLE public.course_sections
ALTER COLUMN status TYPE course_section_status
USING status::course_section_status;

ALTER TABLE public.data_import_jobs
ALTER COLUMN status TYPE data_import_job_status
USING status::data_import_job_status;

ALTER TABLE public.exam_invigilators
ALTER COLUMN assignment_status TYPE exam_invigilator_status
USING assignment_status::exam_invigilator_status;

ALTER TABLE public.exam_room_assignments
ALTER COLUMN status TYPE exam_room_assignment_status
USING status::exam_room_assignment_status;

ALTER TABLE public.exams
ALTER COLUMN status TYPE exam_status
USING status::exam_status;

ALTER TABLE public.instructor_attendances
ALTER COLUMN status TYPE instructor_attendance_status
USING status::instructor_attendance_status;

ALTER TABLE public.instructors
ALTER COLUMN academic_status TYPE instructor_academic_status
USING academic_status::instructor_academic_status;

ALTER TABLE public.lectures
ALTER COLUMN status TYPE lecture_status
USING status::lecture_status;

ALTER TABLE public.notification_deliveries
ALTER COLUMN status TYPE notification_delivery_status
USING status::notification_delivery_status;

ALTER TABLE public.poll_results
ALTER COLUMN status TYPE poll_result_status
USING status::poll_result_status;

ALTER TABLE public.report_jobs
ALTER COLUMN status TYPE report_job_status
USING status::report_job_status;

ALTER TABLE public.room_availabilities
ALTER COLUMN availability_status TYPE room_availability_status
USING availability_status::room_availability_status;

ALTER TABLE public.room_bookings
ALTER COLUMN status TYPE room_booking_status
USING status::room_booking_status;

ALTER TABLE public.rooms
ALTER COLUMN status TYPE room_status
USING status::room_status;

ALTER TABLE public.schedule_polls
ALTER COLUMN status TYPE schedule_poll_status
USING status::schedule_poll_status;

ALTER TABLE public.student_enrollments
ALTER COLUMN status TYPE enrollment_status
USING status::enrollment_status;

ALTER TABLE public.students
ALTER COLUMN academic_status TYPE student_academic_status
USING academic_status::student_academic_status;

ALTER TABLE public.sync_conflicts
ALTER COLUMN status TYPE sync_conflict_status
USING status::sync_conflict_status;

ALTER TABLE public.sync_operations
ALTER COLUMN status TYPE sync_operation_status
USING status::sync_operation_status;

ALTER TABLE public.user_departments
ALTER COLUMN membership_status TYPE department_membership_status
USING membership_status::department_membership_status;

ALTER TABLE public.users
ALTER COLUMN status TYPE user_account_status
USING status::user_account_status;

COMMIT;






WITH expected(table_name, column_name, expected_type) AS (
    VALUES
    ('absence_excuses','status','absence_excuse_status'),
    ('academic_departments','status','department_status'),
    ('attendance_appeals','status','attendance_appeal_status'),
    ('attendance_records','status','attendance_record_status'),
    ('attendance_sessions','status','attendance_session_status'),
    ('backup_jobs','status','backup_job_status'),
    ('course_sections','status','course_section_status'),
    ('data_import_jobs','status','data_import_job_status'),
    ('exam_invigilators','assignment_status','exam_invigilator_status'),
    ('exam_room_assignments','status','exam_room_assignment_status'),
    ('exams','status','exam_status'),
    ('instructor_attendances','status','instructor_attendance_status'),
    ('instructors','academic_status','instructor_academic_status'),
    ('lectures','status','lecture_status'),
    ('notification_deliveries','status','notification_delivery_status'),
    ('poll_results','status','poll_result_status'),
    ('report_jobs','status','report_job_status'),
    ('room_availabilities','availability_status','room_availability_status'),
    ('room_bookings','status','room_booking_status'),
    ('rooms','status','room_status'),
    ('schedule_polls','status','schedule_poll_status'),
    ('student_enrollments','status','enrollment_status'),
    ('students','academic_status','student_academic_status'),
    ('sync_conflicts','status','sync_conflict_status'),
    ('sync_operations','status','sync_operation_status'),
    ('user_departments','membership_status','department_membership_status'),
    ('users','status','user_account_status')
)
SELECT
    e.table_name,
    e.column_name,
    e.expected_type,
    c.udt_name AS actual_type,
    CASE
        WHEN c.udt_name = e.expected_type THEN 'PASS'
        ELSE 'FAIL'
    END AS verification
FROM expected e
LEFT JOIN information_schema.columns c
    ON c.table_schema = 'public'
   AND c.table_name = e.table_name
   AND c.column_name = e.column_name
ORDER BY e.table_name;












WITH enum_types AS (
    SELECT
        t.typname AS enum_name,
        n.nspname AS schema_name,
        (
            SELECT e.enumlabel
            FROM pg_enum e
            WHERE e.enumtypid = t.oid
            ORDER BY e.enumsortorder
            LIMIT 1
        ) AS valid_value
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public'
      AND t.typtype = 'e'
      AND t.typname IN (
        'attendance_record_status',
        'attendance_session_status',
        'absence_excuse_status',
        'attendance_appeal_status',
        'instructor_attendance_status',
        'department_status',
        'course_section_status',
        'student_academic_status',
        'instructor_academic_status',
        'enrollment_status',
        'user_account_status',
        'department_membership_status',
        'exam_status',
        'exam_room_assignment_status',
        'exam_invigilator_status',
        'room_status',
        'room_availability_status',
        'room_booking_status',
        'schedule_poll_status',
        'poll_result_status',
        'lecture_status',
        'notification_delivery_status',
        'report_job_status',
        'backup_job_status',
        'data_import_job_status',
        'sync_operation_status',
        'sync_conflict_status'
      )
)
SELECT
    enum_name,
    valid_value,
    pg_input_is_valid(
        valid_value,
        format('%I.%I', schema_name, enum_name)
    ) AS accepts_valid_value,
    pg_input_is_valid(
        '__INVALID_STATUS_TEST__',
        format('%I.%I', schema_name, enum_name)
    ) AS rejects_invalid_value
FROM enum_types
ORDER BY enum_name;










CREATE TEMP TABLE null_audit (
    table_name text,
    column_name text,
    null_count bigint
);

DO $$
DECLARE
    r record;
    n bigint;
BEGIN
    FOR r IN
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND is_nullable = 'YES'
    LOOP
        EXECUTE format(
            'SELECT count(*) FROM public.%I WHERE %I IS NULL',
            r.table_name,
            r.column_name
        ) INTO n;

        INSERT INTO null_audit
        VALUES (r.table_name, r.column_name, n);
    END LOOP;
END $$;

SELECT *
FROM null_audit
ORDER BY table_name, column_name;



SELECT
    table_name,
    column_name,
    data_type,
    udt_name,
    character_maximum_length,
    numeric_precision,
    numeric_scale,
    is_nullable,
    column_default
FROM information_schema.columns
WHERE table_schema = 'public'
ORDER BY table_name, ordinal_position;







    BEGIN;

-- 1. إلزام مراجع ربط UserRole
-- نتوقف إذا كانت هناك سجلات قديمة تحتوي على NULL.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.user_roles
        WHERE user_id IS NULL OR role_id IS NULL
    ) THEN
        RAISE EXCEPTION
          'Cannot apply NOT NULL: user_roles contains NULL references.';
    END IF;
END
$$;

ALTER TABLE public.user_roles
    ALTER COLUMN user_id SET NOT NULL,
    ALTER COLUMN role_id SET NOT NULL;


-- 2. القيمة الافتراضية لتواريخ الإنشاء
-- تُستخدم فقط عندما لا يرسل INSERT قيمة للعمود.

ALTER TABLE public.users
    ALTER COLUMN created_at SET DEFAULT now();

ALTER TABLE public.notifications
    ALTER COLUMN created_at SET DEFAULT now();

ALTER TABLE public.report_jobs
    ALTER COLUMN created_at SET DEFAULT now();

ALTER TABLE public.sync_operations
    ALTER COLUMN created_at SET DEFAULT now();

COMMIT;


-- 3. التحقق من التغييرات
SELECT
    table_name,
    column_name,
    is_nullable,
    column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
      (table_name = 'user_roles'
       AND column_name IN ('user_id', 'role_id'))
      OR
      (table_name IN (
          'users',
          'notifications',
          'report_jobs',
          'sync_operations'
      ) AND column_name = 'created_at')
  )
ORDER BY table_name, column_name;



BEGIN;

-- 1. التأكد من عدم وجود قيم NULL قبل فرض NOT NULL
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.user_roles
        WHERE user_id IS NULL OR role_id IS NULL
    ) THEN
        RAISE EXCEPTION
            'Cannot apply NOT NULL: user_roles contains NULL values';
    END IF;
END $$;

-- 2. فرض الإلزامية على مرجعي الدور والمستخدم
ALTER TABLE public.user_roles
    ALTER COLUMN user_id SET NOT NULL,
    ALTER COLUMN role_id SET NOT NULL;

-- 3. ضبط القيمة الافتراضية لتواريخ الإنشاء
ALTER TABLE public.users
    ALTER COLUMN created_at SET DEFAULT now();

ALTER TABLE public.notifications
    ALTER COLUMN created_at SET DEFAULT now();

ALTER TABLE public.report_jobs
    ALTER COLUMN created_at SET DEFAULT now();

ALTER TABLE public.sync_operations
    ALTER COLUMN created_at SET DEFAULT now();

COMMIT;

-- 4. التحقق من التعديلات
SELECT
    table_name,
    column_name,
    is_nullable,
    column_default
FROM information_schema.columns
WHERE table_schema = 'public'
AND (
    (table_name = 'user_roles'
     AND column_name IN ('user_id', 'role_id'))
    OR
    (table_name IN (
        'users',
        'notifications',
        'report_jobs',
        'sync_operations'
    ) AND column_name = 'created_at')
)
ORDER BY table_name, column_name;






SELECT
    table_name,
    column_name,
    data_type,
    character_maximum_length,
    numeric_precision,
    numeric_scale,
    datetime_precision
FROM information_schema.columns
WHERE table_schema = 'public'
  AND data_type IN (
      'character varying',
      'numeric',
      'date',
      'integer',
      'bigint',
      'real',
      'double precision'
  )
ORDER BY data_type, table_name, ordinal_position;





CREATE TEMP TABLE task_3_5_boundary_test (
    reason varchar(1000),
    test_date date
);

INSERT INTO task_3_5_boundary_test (reason, test_date)
VALUES (
    repeat('A', 1000),
    DATE '2026-12-12'
);

SELECT
    char_length(reason) AS stored_reason_length,
    test_date,
    pg_typeof(test_date) AS date_storage_type
FROM task_3_5_boundary_test;





SELECT
    t.typname AS enum_name,
    e.enumsortorder AS sort_order,
    e.enumlabel AS allowed_value
FROM pg_type t
JOIN pg_enum e
    ON t.oid = e.enumtypid
JOIN pg_namespace n
    ON n.oid = t.typnamespace
WHERE n.nspname = 'public'
ORDER BY t.typname, e.enumsortorder;







SELECT
    current_setting('TimeZone') AS session_timezone,
    now() AS current_timestamp,
    now() AT TIME ZONE 'UTC' AS current_utc_time,
    now() AT TIME ZONE 'Asia/Aden' AS current_yemen_time;
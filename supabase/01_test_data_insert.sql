-- UniAxis | Synthetic test dataa
-- IMPORTANT: Review before execution. No production/reference rows are modified.
-- Uses deterministic UUIDs so cleanup targets only rows created by this script.
BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.test_id(p_table text, p_n integer)
RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT md5('TEST-UNIAXIS:' || p_table || ':' || p_n::text)::uuid
$$;

-- 25 synthetic users; existing user is preserved (25 total expected).
INSERT INTO public.users (id, full_name, email, phone, status, created_at, password_hash)
SELECT pg_temp.test_id('users', g), 'TEST-UNIAXIS User ' || lpad(g::text, 3, '0'),
       'test-uniaxis-' || lpad(g::text, 3, '0') || '@example.invalid',
       '+96770000' || lpad(g::text, 4, '0'), 'active'::user_account_status,
       now() - (g || ' days')::interval, NULL
FROM generate_series(1,25) g;

INSERT INTO public.academic_years (id,name,start_date,end_date)
SELECT pg_temp.test_id('academic_years',g), 'TEST-UNIAXIS AY '||g,
       DATE '2026-09-01' + ((g-1)*365), DATE '2027-06-30' + ((g-1)*365)
FROM generate_series(1,2) g;

INSERT INTO public.academic_programs (id,department_id,code,name)
SELECT pg_temp.test_id('academic_programs',g),
       CASE WHEN g%2=1 THEN '833d329d-ac2c-4050-9ca5-a506f0f9d58a'::uuid
            ELSE 'eefcbbea-5c55-4ff5-86eb-eef10e6f35ce'::uuid END,
       'TEST-PROG-'||g, 'TEST-UNIAXIS Program '||g
FROM generate_series(1,4) g;

INSERT INTO public.academic_terms (id,academic_year_id,name,start_date,end_date)
SELECT pg_temp.test_id('academic_terms',g),
       pg_temp.test_id('academic_years', ((g-1)%2)+1),
       'TEST-UNIAXIS Term '||g, DATE '2026-09-01'+((g-1)*90), DATE '2026-12-15'+((g-1)*90)
FROM generate_series(1,4) g;

INSERT INTO public.students (id,user_id,student_number,academic_status)
SELECT pg_temp.test_id('students',g), pg_temp.test_id('users',g),
       'TEST-UNIAXIS-STU-'||lpad(g::text,3,'0'),
       CASE WHEN g=20 THEN 'suspended'::student_academic_status ELSE 'active'::student_academic_status END
FROM generate_series(1,20) g;

INSERT INTO public.instructors (id,user_id,employee_number,academic_status)
SELECT pg_temp.test_id('instructors',g), pg_temp.test_id('users',20+g),
       'TEST-UNIAXIS-INS-'||lpad(g::text,3,'0'), 'active'::instructor_academic_status
FROM generate_series(1,5) g;

INSERT INTO public.courses (id,department_id,course_code,title,credit_hours)
SELECT pg_temp.test_id('courses',g),
       CASE WHEN g%2=1 THEN '833d329d-ac2c-4050-9ca5-a506f0f9d58a'::uuid
            ELSE 'eefcbbea-5c55-4ff5-86eb-eef10e6f35ce'::uuid END,
       'TEST-CRS-'||lpad(g::text,3,'0'), 'TEST-UNIAXIS Course '||g, (g%4)+1
FROM generate_series(1,12) g;

INSERT INTO public.course_sections (id,course_id,term_id,section_code,status)
SELECT pg_temp.test_id('course_sections',g), pg_temp.test_id('courses',((g-1)%12)+1),
       pg_temp.test_id('academic_terms',((g-1)%4)+1), 'TEST-SEC-'||lpad(g::text,3,'0'),
       CASE WHEN g=16 THEN 'closed'::course_section_status ELSE 'active'::course_section_status END
FROM generate_series(1,16) g;

INSERT INTO public.student_enrollments (id,student_id,section_id,status,enrolled_at)
SELECT
    pg_temp.test_id('student_enrollments',g),
    pg_temp.test_id('students',((g-1)%20)+1),
    pg_temp.test_id('course_sections',((g-1)%16)+1),
 CASE
    WHEN g IN (1, 17, 33, 49) THEN 'enrolled'::enrollment_status
    WHEN g % 13 = 0 THEN 'withdrawn'::enrollment_status
    WHEN g % 11 = 0 THEN 'completed'::enrollment_status
    ELSE 'enrolled'::enrollment_status
END,
    now()-(g||' days')::interval
FROM generate_series(1,60) g;

-- Full-section boundary test.
-- Section 1 is assigned to Room 1, whose capacity is 20.
-- Existing enrollments in Section 1 belong to students:
-- 1, 9, 13, 17.
-- Add the remaining 16 students to reach 20 enrolled students.

INSERT INTO public.student_enrollments
    (id, student_id, section_id, status, enrolled_at)
SELECT
    pg_temp.test_id('student_enrollments', 60 + g),
    pg_temp.test_id('students', g),
    pg_temp.test_id('course_sections', 1),
    'enrolled'::enrollment_status,
    now() - (g || ' hours')::interval
FROM generate_series(1, 20) g
WHERE g NOT IN (1, 9, 13, 17);

INSERT INTO public.instructor_assignments (id,instructor_id,section_id,assignment_type)
SELECT pg_temp.test_id('instructor_assignments',g), pg_temp.test_id('instructors',((g-1)%5)+1),
       pg_temp.test_id('course_sections',g), 'primary'
FROM generate_series(1,16) g;

INSERT INTO public.user_sessions (id,user_id,issued_at,expires_at,revoked_at)
SELECT pg_temp.test_id('user_sessions',g), pg_temp.test_id('users',g),
       now()-(g||' hours')::interval, now()+((24-g%12)||' hours')::interval,
       CASE WHEN g%5=0 THEN now() ELSE NULL END
FROM generate_series(1,20) g;

INSERT INTO public.external_identities (id,user_id,provider,external_subject)
SELECT pg_temp.test_id('external_identities',g), pg_temp.test_id('users',g),
       'test-provider', 'TEST-UNIAXIS-SUBJECT-'||g
FROM generate_series(1,5) g;

INSERT INTO public.device_registrations (id,user_id,device_identifier,registered_at,revoked_at)
SELECT pg_temp.test_id('device_registrations',g), pg_temp.test_id('users',((g-1)%24)+1),
       'TEST-UNIAXIS-DEVICE-'||g, now()-(g||' days')::interval,
       CASE WHEN g%4=0 THEN now() ELSE NULL END
FROM generate_series(1,10) g;

INSERT INTO public.rooms (id,department_id,code,name,capacity,room_type,status)
SELECT pg_temp.test_id('rooms',g),
       CASE WHEN g%2=1 THEN '833d329d-ac2c-4050-9ca5-a506f0f9d58a'::uuid
            ELSE 'eefcbbea-5c55-4ff5-86eb-eef10e6f35ce'::uuid END,
       'TEST-RM-'||g,'TEST-UNIAXIS Room '||g,
       CASE WHEN g=1 THEN 20 ELSE 30+g*5 END,
       'classroom', CASE WHEN g=6 THEN 'maintenance'::room_status ELSE 'active'::room_status END
FROM generate_series(1,6) g;

INSERT INTO public.room_availabilities (id,room_id,starts_at,ends_at,availability_status)
SELECT pg_temp.test_id('room_availabilities',g), pg_temp.test_id('rooms',((g-1)%6)+1),
       now()+((g-1)*2||' days')::interval, now()+((g-1)*2||' days')::interval+interval '2 hours',
       CASE WHEN g%3=0 THEN 'maintenance'::room_availability_status
            WHEN g%3=1 THEN 'available'::room_availability_status ELSE 'unavailable'::room_availability_status END
FROM generate_series(1,12) g;

INSERT INTO public.lectures (id,section_id,instructor_id,room_id,starts_at,ends_at,status)
SELECT pg_temp.test_id('lectures',g), pg_temp.test_id('course_sections',((g-1)%16)+1),
       pg_temp.test_id('instructors',((g-1)%5)+1), pg_temp.test_id('rooms',((g-1)%6)+1),
       now()+((g-1)*interval '1 day'), now()+((g-1)*interval '1 day')+interval '90 minutes',
       CASE WHEN g%11=0 THEN 'cancelled'::lecture_status WHEN g%4=0 THEN 'completed'::lecture_status
            WHEN g%4=1 THEN 'scheduled'::lecture_status ELSE 'in_progress'::lecture_status END
FROM generate_series(1,32) g;

INSERT INTO public.room_bookings (id,room_id,lecture_id,starts_at,ends_at,status,created_by)
SELECT pg_temp.test_id('room_bookings',g), pg_temp.test_id('rooms',((g-1)%6)+1),
       pg_temp.test_id('lectures',g), now()+((g-1)||' days')::interval,
       now()+((g-1)||' days')::interval+interval '2 hours',
       CASE WHEN g%4=0 THEN 'rejected'::room_booking_status WHEN g%3=0 THEN 'pending'::room_booking_status ELSE 'confirmed'::room_booking_status END,
       pg_temp.test_id('users',g)
FROM generate_series(1,8) g;

INSERT INTO public.room_booking_revisions (id,booking_id,old_values,new_values,changed_by)
SELECT pg_temp.test_id('room_booking_revisions',g), pg_temp.test_id('room_bookings',g),
       '{"status":"pending"}'::jsonb, '{"status":"confirmed"}'::jsonb, pg_temp.test_id('users',g)
FROM generate_series(1,3) g;

INSERT INTO public.attendance_sessions (id,lecture_id,opened_at,closed_at,status)
SELECT pg_temp.test_id('attendance_sessions',g), pg_temp.test_id('lectures',g),
       now()-(g||' days')::interval,
       CASE WHEN g%10=0 OR g%3=0 THEN now()-(g||' days')::interval+interval '2 hours' ELSE NULL END,
       CASE WHEN g%10=0 THEN 'cancelled'::attendance_session_status
            WHEN g%3=0 THEN 'closed'::attendance_session_status ELSE 'open'::attendance_session_status END
FROM generate_series(1,32) g;

-- Hash is deliberately synthetic and unusable as a real attendance token.
INSERT INTO public.attendance_tokens (id,session_id,token_hash,expires_at,revoked_at)
SELECT pg_temp.test_id('attendance_tokens',g), pg_temp.test_id('attendance_sessions',g),
       'TEST-ONLY-NOT-A-REAL-TOKEN-'||md5(g::text),
       now()+interval '1 day', CASE WHEN g%4=0 THEN now() ELSE NULL END
FROM generate_series(1,24) g;

INSERT INTO public.attendance_records (id,session_id,student_id,status,recorded_at,approved_at)
SELECT pg_temp.test_id('attendance_records',g), pg_temp.test_id('attendance_sessions',((g-1)/20)::integer+1),
       pg_temp.test_id('students',((g-1)%20)+1),
       CASE WHEN g%10=0 THEN 'excused'::attendance_record_status WHEN g%4=0 THEN 'absent'::attendance_record_status
            WHEN g%4=1 THEN 'present'::attendance_record_status WHEN g%4=2 THEN 'late'::attendance_record_status
            ELSE 'present'::attendance_record_status END,
       now()-(g||' hours')::interval, CASE WHEN g%5=0 THEN now()-(g||' hours')::interval ELSE NULL END
FROM generate_series(1,200) g;

INSERT INTO public.attendance_revisions (id,attendance_record_id,old_value,new_value,changed_by,reason)
SELECT pg_temp.test_id('attendance_revisions',g), pg_temp.test_id('attendance_records',g),
       'absent','present',pg_temp.test_id('users',g),'TEST-UNIAXIS correction scenario'
FROM generate_series(1,8) g;

INSERT INTO public.absence_excuses (id,attendance_record_id,submitted_by,reason,status)
SELECT pg_temp.test_id('absence_excuses',g), pg_temp.test_id('attendance_records',g),
       pg_temp.test_id('users',g), 'TEST-UNIAXIS excuse scenario '||g,
       CASE WHEN g%4=0 THEN 'rejected'::absence_excuse_status WHEN g%3=0 THEN 'approved'::absence_excuse_status
            WHEN g%3=1 THEN 'submitted'::absence_excuse_status ELSE 'under_review'::absence_excuse_status END
FROM generate_series(1,12) g;

INSERT INTO public.absence_excuses
    (id, attendance_record_id, submitted_by, reason, status)
VALUES (
    pg_temp.test_id('absence_excuses', 13),
    pg_temp.test_id('attendance_records', 13),
    pg_temp.test_id('users', 13),
    'TEST-UNIAXIS withdrawn excuse scenario',
    'withdrawn'::absence_excuse_status
);

INSERT INTO public.attendance_appeals (id,attendance_record_id,submitted_by,reason,status)
SELECT pg_temp.test_id('attendance_appeals',g), pg_temp.test_id('attendance_records',g+20),
       pg_temp.test_id('users',g), 'TEST-UNIAXIS appeal scenario '||g,
       CASE WHEN g%3=0 THEN 'accepted'::attendance_appeal_status WHEN g%3=1 THEN 'submitted'::attendance_appeal_status
            ELSE 'under_review'::attendance_appeal_status END
FROM generate_series(1,8) g;

INSERT INTO public.attendance_appeals
    (id, attendance_record_id, submitted_by, reason, status)
VALUES
(
    pg_temp.test_id('attendance_appeals', 9),
    pg_temp.test_id('attendance_records', 29),
    pg_temp.test_id('users', 9),
    'TEST-UNIAXIS rejected appeal scenario',
    'rejected'::attendance_appeal_status
),
(
    pg_temp.test_id('attendance_appeals', 10),
    pg_temp.test_id('attendance_records', 30),
    pg_temp.test_id('users', 10),
    'TEST-UNIAXIS withdrawn appeal scenario',
    'withdrawn'::attendance_appeal_status
);

INSERT INTO public.attendance_policies (id,department_id,late_threshold,absence_limit,effective_from)
SELECT pg_temp.test_id('attendance_policies',g),
       CASE WHEN g=1 THEN '833d329d-ac2c-4050-9ca5-a506f0f9d58a'::uuid
            ELSE 'eefcbbea-5c55-4ff5-86eb-eef10e6f35ce'::uuid END,
       10, 5, now()-(g||' days')::interval
FROM generate_series(1,2) g;

INSERT INTO public.instructor_attendances (id,lecture_id,instructor_id,status,recorded_at)
SELECT pg_temp.test_id('instructor_attendances',g), pg_temp.test_id('lectures',g),
       pg_temp.test_id('instructors',((g-1)%5)+1),
       CASE WHEN g%9=0 THEN 'absent'::instructor_attendance_status WHEN g%4=0 THEN 'late'::instructor_attendance_status
            ELSE 'present'::instructor_attendance_status END, now()-(g||' days')::interval
FROM generate_series(1,32) g;

INSERT INTO public.exams (id,section_id,exam_type,starts_at,ends_at,status)
SELECT pg_temp.test_id('exams',g), pg_temp.test_id('course_sections',g),
       CASE WHEN g%2=0 THEN 'final' ELSE 'midterm' END,
       now()+((g*7)||' days')::interval, now()+((g*7)||' days')::interval+interval '2 hours',
       CASE WHEN g=6 THEN 'cancelled'::exam_status WHEN g%3=0 THEN 'completed'::exam_status
            WHEN g%3=1 THEN 'scheduled'::exam_status ELSE 'draft'::exam_status END
FROM generate_series(1,6) g;

INSERT INTO public.exam_room_assignments (id,exam_id,room_id,capacity,status)
SELECT pg_temp.test_id('exam_room_assignments',g), pg_temp.test_id('exams',g),
       pg_temp.test_id('rooms',g), 25+g*5,
       CASE WHEN g%3=0 THEN 'cancelled'::exam_room_assignment_status
            WHEN g%2=0 THEN 'confirmed'::exam_room_assignment_status ELSE 'assigned'::exam_room_assignment_status END
FROM generate_series(1,6) g;

INSERT INTO public.exam_student_assignments (id,exam_id,student_id,room_id,seat_number)
SELECT pg_temp.test_id('exam_student_assignments',g), pg_temp.test_id('exams',((g-1)%6)+1),
       pg_temp.test_id('students',((g-1)%20)+1), pg_temp.test_id('rooms',((g-1)%6)+1),
       g
FROM generate_series(1,60) g;

INSERT INTO public.exam_invigilators (id,exam_id,instructor_id,assignment_status)
SELECT pg_temp.test_id('exam_invigilators',g), pg_temp.test_id('exams',((g-1)%6)+1),
       pg_temp.test_id('instructors',((g-1)%5)+1),
       CASE WHEN g%3=0 THEN 'declined'::exam_invigilator_status
            WHEN g%2=0 THEN 'confirmed'::exam_invigilator_status ELSE 'assigned'::exam_invigilator_status END
FROM generate_series(1,6) g;

INSERT INTO public.schedule_polls
    (id, department_id, term_id, opens_at, closes_at, status)
SELECT
    pg_temp.test_id('schedule_polls', g),
    CASE
        WHEN g % 2 = 1
        THEN '833d329d-ac2c-4050-9ca5-a506f0f9d58a'::uuid
        ELSE 'eefcbbea-5c55-4ff5-86eb-eef10e6f35ce'::uuid
    END,
    pg_temp.test_id('academic_terms', g),
    CASE
        WHEN g = 2 THEN now() - interval '10 days'
        ELSE now() - interval '2 days'
    END,
    CASE
        WHEN g = 2 THEN now() - interval '5 days'
        ELSE now() + interval '2 days'
    END,
    CASE
        WHEN g = 1 THEN 'open'::schedule_poll_status
        WHEN g = 2 THEN 'closed'::schedule_poll_status
        ELSE 'cancelled'::schedule_poll_status
    END
FROM generate_series(1, 3) g;

INSERT INTO public.poll_options (id,poll_id,schedule_reference,display_order)
SELECT pg_temp.test_id('poll_options',g), pg_temp.test_id('schedule_polls',((g-1)/3)+1),
       'TEST-UNIAXIS-SCHEDULE-'||g, ((g-1)%3)+1
FROM generate_series(1,9) g;

INSERT INTO public.poll_votes (id,poll_id,student_id,option_id,submitted_at)
SELECT pg_temp.test_id('poll_votes',g),
       pg_temp.test_id('schedule_polls',((g-1)%3)+1),
       pg_temp.test_id('students',((g-1)%20)+1),
       pg_temp.test_id('poll_options',((((g-1)%3)*3)+(((g-1)/3)%3)+1)),
       now()-(g||' hours')::interval
FROM generate_series(1,30) g;

INSERT INTO public.poll_results (id,poll_id,calculated_at,result_data,status)
SELECT pg_temp.test_id('poll_results',g), pg_temp.test_id('schedule_polls',g),
       now(), jsonb_build_object('test_data',true,'votes',g*10),
       CASE WHEN g=1 THEN 'calculated'::poll_result_status ELSE 'pending'::poll_result_status END
FROM generate_series(1,2) g;

INSERT INTO public.schedule_approvals (id,poll_id,approved_by,approved_at,final_schedule_id)
VALUES (pg_temp.test_id('schedule_approvals',1),pg_temp.test_id('schedule_polls',2),
        pg_temp.test_id('users',1),now(),'TEST-UNIAXIS-FINAL-SCHEDULE-001');

INSERT INTO public.notifications (id,recipient_id,type,title,body,created_at,read_at)
SELECT pg_temp.test_id('notifications',g), pg_temp.test_id('users',((g-1)%24)+1),
       'test', 'TEST-UNIAXIS Notification '||g, 'Synthetic notification body '||g,
       now()-(g||' hours')::interval, CASE WHEN g%4=0 THEN now() ELSE NULL END
FROM generate_series(1,25) g;

INSERT INTO public.notification_deliveries (id,notification_id,channel,provider_id,status,attempted_at)
SELECT pg_temp.test_id('notification_deliveries',g), pg_temp.test_id('notifications',((g-1)%25)+1),
       CASE WHEN g%2=0 THEN 'email' ELSE 'push' END, 'TEST-PROVIDER-'||g,
       CASE WHEN g%5=0 THEN 'failed'::notification_delivery_status WHEN g%3=0 THEN 'delivered'::notification_delivery_status
            WHEN g%3=1 THEN 'sent'::notification_delivery_status ELSE 'pending'::notification_delivery_status END,
       now()-(g||' minutes')::interval
FROM generate_series(1,30) g;

INSERT INTO public.report_jobs (id,requested_by,report_type,status,created_at,completed_at)
SELECT pg_temp.test_id('report_jobs',g), pg_temp.test_id('users',g), 'attendance_summary',
       CASE WHEN g=5 THEN 'failed'::report_job_status WHEN g%2=0 THEN 'completed'::report_job_status
            ELSE 'pending'::report_job_status END, now()-(g||' days')::interval,
       CASE WHEN g%2=0 THEN now()-(g||' hours')::interval ELSE NULL END
FROM generate_series(1,5) g;

INSERT INTO public.export_artifacts (id,report_job_id,file_reference,expires_at)
SELECT pg_temp.test_id('export_artifacts',g), pg_temp.test_id('report_jobs',g),
       'test-only://uniaxis/export/'||g, now()+interval '7 days'
FROM generate_series(1,3) g;

INSERT INTO public.audit_logs (id,actor_id,action,entity_type,entity_id,occurred_at,result)
SELECT pg_temp.test_id('audit_logs',g), pg_temp.test_id('users',g),
       'TEST_ACTION','TEST_ENTITY',pg_temp.test_id('students',((g-1)%20)+1),
       now()-(g||' hours')::interval, CASE WHEN g%5=0 THEN 'failure' ELSE 'success' END
FROM generate_series(1,20) g;

INSERT INTO public.audit_changes (id,audit_log_id,field_name,old_value,new_value)
SELECT pg_temp.test_id('audit_changes',g), pg_temp.test_id('audit_logs',g),
       'status','old_test_value','new_test_value'
FROM generate_series(1,10) g;

INSERT INTO public.backup_jobs (id,started_at,completed_at,status,storage_reference)
SELECT pg_temp.test_id('backup_jobs',g), now()-(g||' days')::interval,
       CASE WHEN g=2 THEN NULL ELSE now()-(g||' days')::interval+interval '10 minutes' END,
       CASE WHEN g=1 THEN 'completed'::backup_job_status WHEN g=2 THEN 'running'::backup_job_status
            ELSE 'failed'::backup_job_status END, 'TEST-UNIAXIS-BACKUP-'||g
FROM generate_series(1,3) g;

INSERT INTO public.data_import_jobs (id,source_type,requested_by,status,started_at,completed_at)
SELECT pg_temp.test_id('data_import_jobs',g), 'csv', pg_temp.test_id('users',g),
       CASE WHEN g=1 THEN 'completed'::data_import_job_status WHEN g=2 THEN 'failed'::data_import_job_status
            WHEN g=3 THEN 'validating'::data_import_job_status ELSE 'pending'::data_import_job_status END,
       now()-(g||' days')::interval, CASE WHEN g IN (1,2) THEN now() ELSE NULL END
FROM generate_series(1,4) g;

INSERT INTO public.sync_operations (id,client_operation_id,user_id,operation_type,status,created_at)
SELECT pg_temp.test_id('sync_operations',g), 'TEST-UNIAXIS-OP-'||g,
       pg_temp.test_id('users',g), 'upsert',
       CASE WHEN g=1 THEN 'completed'::sync_operation_status WHEN g=2 THEN 'failed'::sync_operation_status
            ELSE 'pending'::sync_operation_status END, now()-(g||' hours')::interval
FROM generate_series(1,8) g;

INSERT INTO public.sync_checkpoints (id,client_id,last_successful_sync_at,cursor)
SELECT pg_temp.test_id('sync_checkpoints',g), pg_temp.test_id('device_registrations',g),
       now()-(g||' hours')::interval, 'TEST-CURSOR-'||g
FROM generate_series(1,3) g;

INSERT INTO public.sync_conflicts (id,operation_id,entity_type,entity_id,conflict_type,status)
SELECT pg_temp.test_id('sync_conflicts',g), pg_temp.test_id('sync_operations',g),
       'student', pg_temp.test_id('students',g), 'concurrent_update',
       CASE WHEN g=1 THEN 'detected'::sync_conflict_status ELSE 'under_review'::sync_conflict_status END
FROM generate_series(1,2) g;

-- =========================================================
-- FINAL VERIFICATION
-- Capture and attach the actual output after execution.
-- =========================================================

SELECT
    'users_added' AS item,
    count(*)::text AS result
FROM public.users
WHERE email LIKE 'test-uniaxis-%@example.invalid'

UNION ALL

SELECT
    'students_added',
    count(*)::text
FROM public.students
WHERE student_number LIKE 'TEST-UNIAXIS-STU-%'

UNION ALL

SELECT
    'attendance_records_added',
    count(*)::text
FROM public.attendance_records
WHERE id IN (
    SELECT pg_temp.test_id('attendance_records', g)
    FROM generate_series(1, 200) g
)

UNION ALL

SELECT
    'student_TEST-UNIAXIS-STU-004_absence_rate',
    count(*) FILTER (
        WHERE ar.status = 'absent'::attendance_record_status
    )::text
    || '/' || count(*)::text
    || ' absent; '
    || round(
        100.0 * count(*) FILTER (
            WHERE ar.status = 'absent'::attendance_record_status
        ) / NULLIF(count(*), 0),
        1
    )::text || '%'
FROM public.attendance_records ar
WHERE ar.student_id = pg_temp.test_id('students', 4)
AND ar.id IN (
    SELECT pg_temp.test_id('attendance_records', g)
    FROM generate_series(1, 200) g
)

UNION ALL

SELECT
    'section_TEST-SEC-001_enrollment_vs_room_capacity',
    (
        SELECT count(*)::text
        FROM public.student_enrollments se
        WHERE se.section_id = pg_temp.test_id('course_sections', 1)
          AND se.status = 'enrolled'::enrollment_status
    )
    || '/' ||
    (
        SELECT r.capacity::text
        FROM public.rooms r
        WHERE r.id = pg_temp.test_id('rooms', 1)
    )

UNION ALL

SELECT
    'schedule_poll_1_open_current',
    status::text
    || ' | opens=' || opens_at::text
    || ' | closes=' || closes_at::text
FROM public.schedule_polls
WHERE id = pg_temp.test_id('schedule_polls', 1)

UNION ALL

SELECT
    'schedule_poll_2_closed_expired',
    status::text
    || ' | opens=' || opens_at::text
    || ' | closes=' || closes_at::text
FROM public.schedule_polls
WHERE id = pg_temp.test_id('schedule_polls', 2)

UNION ALL

SELECT
    'absence_excuse_statuses',
    string_agg(status::text, ', ' ORDER BY status::text)
FROM public.absence_excuses
WHERE id IN (
    SELECT pg_temp.test_id('absence_excuses', g)
    FROM generate_series(1, 13) g
)

UNION ALL

SELECT
    'attendance_appeal_statuses',
    string_agg(status::text, ', ' ORDER BY status::text)
FROM public.attendance_appeals
WHERE id IN (
    SELECT pg_temp.test_id('attendance_appeals', g)
    FROM generate_series(1, 10) g
);

COMMIT;

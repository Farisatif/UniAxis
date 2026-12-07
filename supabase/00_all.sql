-- UniAxis — إنشاء Primary Keys (52 مفتاحًا) — 00_all.sql
-- المصدر: ملف العضو «00_all (1).md» (إعادة تقديم v3، طلب ff406f42، 2026-12-07)
-- أُنتج هذا الملف من المدير بتحويل حرفي لكتل SQL الـ52 بعد التحقق منها ومن التطبيق الحي.
-- التحقق الحي (Supabase، مشروع UniAxis، 2026-12-07): 54 جدولًا، 52 مفتاحًا أساسيًا مطبقًا
--   مطابقًا لقرارات «تحديد المفاتيح الأساسية والخارجية» §4؛ والجدولان بلا مفتاح هما
--   user_roles (PK-01) و data_versions (PK-02) — معلّقان بقرار فارس، بلا اختراع قرار.
-- النطاق: مفاتيح أساسية فقط — بلا مفاتيح خارجية ولا قيود فرادة ولا فهارس ولا بيانات.
-- آمن لإعادة التشغيل: كل كتلة تتحقق من وجود القيد قبل فرضه (IF NOT EXISTS).

DO $$
BEGIN
    ALTER TABLE public.roles ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.roles ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_roles' AND conrelid = 'public.roles'::regclass) THEN
        ALTER TABLE public.roles ADD CONSTRAINT pk_roles PRIMARY KEY (id);
    END IF;
END $$;


-- permissions — المفتاح الأساسي: id (قرار المفاتيح §4 صف #3 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.permissions ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.permissions ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_permissions' AND conrelid = 'public.permissions'::regclass) THEN
        ALTER TABLE public.permissions ADD CONSTRAINT pk_permissions PRIMARY KEY (id);
    END IF;
END $$;


-- users — المفتاح الأساسي: id (قرار المفاتيح §4 صف #1 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.users ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.users ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_users' AND conrelid = 'public.users'::regclass) THEN
        ALTER TABLE public.users ADD CONSTRAINT pk_users PRIMARY KEY (id);
    END IF;
END $$;


-- academic_departments — المفتاح الأساسي: id (قرار المفاتيح §4 صف #6 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.academic_departments ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.academic_departments ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_academic_departments' AND conrelid = 'public.academic_departments'::regclass) THEN
        ALTER TABLE public.academic_departments ADD CONSTRAINT pk_academic_departments PRIMARY KEY (id);
    END IF;
END $$;


-- user_roles — لم يُفرض مفتاح أساسي في هذه المهمة.
-- السبب: قرار المفاتيح §4 صف #4 — مرشح مشروط — معلّق على PK-01. المفتاح المركب المرشح (user_id, role_id, scope_id) مشروط ومعلّق على حسم PK-01 (معنى scope_id وإلزاميته)، وعمود scope_id حالياً يقبل NULL، والمفتاح الأساسي لا يقبل NULL. لا يُفرض أي مفتاح لهذا الجدول في هذه المهمة.


-- role_permissions — المفتاح الأساسي المركب: (role_id, permission_id) (قرار المفاتيح §4 صف #5 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.role_permissions ALTER COLUMN role_id SET NOT NULL;
    ALTER TABLE public.role_permissions ALTER COLUMN permission_id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_role_permissions' AND conrelid = 'public.role_permissions'::regclass) THEN
        ALTER TABLE public.role_permissions ADD CONSTRAINT pk_role_permissions PRIMARY KEY (role_id, permission_id);
    END IF;
END $$;


-- user_departments — المفتاح الأساسي المركب: (user_id, department_id) (قرار المفاتيح §4 صف #7 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.user_departments ALTER COLUMN user_id SET NOT NULL;
    ALTER TABLE public.user_departments ALTER COLUMN department_id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_user_departments' AND conrelid = 'public.user_departments'::regclass) THEN
        ALTER TABLE public.user_departments ADD CONSTRAINT pk_user_departments PRIMARY KEY (user_id, department_id);
    END IF;
END $$;


-- user_sessions — المفتاح الأساسي: id (قرار المفاتيح §4 صف #8 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.user_sessions ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.user_sessions ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_user_sessions' AND conrelid = 'public.user_sessions'::regclass) THEN
        ALTER TABLE public.user_sessions ADD CONSTRAINT pk_user_sessions PRIMARY KEY (id);
    END IF;
END $$;


-- external_identities — المفتاح الأساسي: id (قرار المفاتيح §4 صف #9 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.external_identities ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.external_identities ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_external_identities' AND conrelid = 'public.external_identities'::regclass) THEN
        ALTER TABLE public.external_identities ADD CONSTRAINT pk_external_identities PRIMARY KEY (id);
    END IF;
END $$;

-- UniAxis — Task 02 "إنشاء Primary Keys"
-- مفاتيح أساسية فقط عبر ALTER TABLE. لا مفاتيح خارجية ولا قيود فرادة ولا فهارس ولا بيانات.
-- المصدر الحاكم: وثيقة «تحديد المفاتيح الأساسية والخارجية» (عبدالسلام ناصر، 6 ديسمبر 2026)، §4.
-- مشروع Supabase: UniAxis — تُنفَّذ في SQL Editor. آمنة لإعادة التشغيل (كتل DO تتحقق من وجود القيد قبل فرضه).
-- الملف: 02_academic.sql — البيانات الأكاديمية (SRS §5.3.2)
-- الجداول في هذا الملف: 9 (مفاتيح مفروضة: 9، معلّقة بقرار: 0).

-- academic_years — المفتاح الأساسي: id (قرار المفاتيح §4 صف #13 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.academic_years ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.academic_years ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_academic_years' AND conrelid = 'public.academic_years'::regclass) THEN
        ALTER TABLE public.academic_years ADD CONSTRAINT pk_academic_years PRIMARY KEY (id);
    END IF;
END $$;


-- academic_programs — المفتاح الأساسي: id (قرار المفاتيح §4 صف #12 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.academic_programs ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.academic_programs ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_academic_programs' AND conrelid = 'public.academic_programs'::regclass) THEN
        ALTER TABLE public.academic_programs ADD CONSTRAINT pk_academic_programs PRIMARY KEY (id);
    END IF;
END $$;


-- academic_terms — المفتاح الأساسي: id (قرار المفاتيح §4 صف #14 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.academic_terms ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.academic_terms ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_academic_terms' AND conrelid = 'public.academic_terms'::regclass) THEN
        ALTER TABLE public.academic_terms ADD CONSTRAINT pk_academic_terms PRIMARY KEY (id);
    END IF;
END $$;


-- courses — المفتاح الأساسي: id (قرار المفاتيح §4 صف #15 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.courses ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.courses ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_courses' AND conrelid = 'public.courses'::regclass) THEN
        ALTER TABLE public.courses ADD CONSTRAINT pk_courses PRIMARY KEY (id);
    END IF;
END $$;


-- students — المفتاح الأساسي: id (قرار المفاتيح §4 صف #10 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.students ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.students ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_students' AND conrelid = 'public.students'::regclass) THEN
        ALTER TABLE public.students ADD CONSTRAINT pk_students PRIMARY KEY (id);
    END IF;
END $$;


-- instructors — المفتاح الأساسي: id (قرار المفاتيح §4 صف #11 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.instructors ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.instructors ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_instructors' AND conrelid = 'public.instructors'::regclass) THEN
        ALTER TABLE public.instructors ADD CONSTRAINT pk_instructors PRIMARY KEY (id);
    END IF;
END $$;


-- course_sections — المفتاح الأساسي: id (قرار المفاتيح §4 صف #16 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.course_sections ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.course_sections ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_course_sections' AND conrelid = 'public.course_sections'::regclass) THEN
        ALTER TABLE public.course_sections ADD CONSTRAINT pk_course_sections PRIMARY KEY (id);
    END IF;
END $$;


-- student_enrollments — المفتاح الأساسي: id (قرار المفاتيح §4 صف #17 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.student_enrollments ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.student_enrollments ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_student_enrollments' AND conrelid = 'public.student_enrollments'::regclass) THEN
        ALTER TABLE public.student_enrollments ADD CONSTRAINT pk_student_enrollments PRIMARY KEY (id);
    END IF;
END $$;


-- instructor_assignments — المفتاح الأساسي: id (قرار المفاتيح §4 صف #18 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.instructor_assignments ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.instructor_assignments ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_instructor_assignments' AND conrelid = 'public.instructor_assignments'::regclass) THEN
        ALTER TABLE public.instructor_assignments ADD CONSTRAINT pk_instructor_assignments PRIMARY KEY (id);
    END IF;
END $$;

-- UniAxis — Task 02 "إنشاء Primary Keys"
-- مفاتيح أساسية فقط عبر ALTER TABLE. لا مفاتيح خارجية ولا قيود فرادة ولا فهارس ولا بيانات.
-- المصدر الحاكم: وثيقة «تحديد المفاتيح الأساسية والخارجية» (عبدالسلام ناصر، 6 ديسمبر 2026)، §4.
-- مشروع Supabase: UniAxis — تُنفَّذ في SQL Editor. آمنة لإعادة التشغيل (كتل DO تتحقق من وجود القيد قبل فرضه).
-- الملف: 03_rooms.sql — القاعات والمعامل والحجوزات (SRS §5.3.4)
-- الجداول في هذا الملف: 4 (مفاتيح مفروضة: 4، معلّقة بقرار: 0).

-- rooms — المفتاح الأساسي: id (قرار المفاتيح §4 صف #28 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.rooms ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.rooms ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_rooms' AND conrelid = 'public.rooms'::regclass) THEN
        ALTER TABLE public.rooms ADD CONSTRAINT pk_rooms PRIMARY KEY (id);
    END IF;
END $$;


-- room_availabilities — المفتاح الأساسي: id (قرار المفاتيح §4 صف #29 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.room_availabilities ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.room_availabilities ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_room_availabilities' AND conrelid = 'public.room_availabilities'::regclass) THEN
        ALTER TABLE public.room_availabilities ADD CONSTRAINT pk_room_availabilities PRIMARY KEY (id);
    END IF;
END $$;


-- room_bookings — المفتاح الأساسي: id (قرار المفاتيح §4 صف #30 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.room_bookings ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.room_bookings ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_room_bookings' AND conrelid = 'public.room_bookings'::regclass) THEN
        ALTER TABLE public.room_bookings ADD CONSTRAINT pk_room_bookings PRIMARY KEY (id);
    END IF;
END $$;


-- room_booking_revisions — المفتاح الأساسي: id (قرار المفاتيح §4 صف #31 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.room_booking_revisions ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.room_booking_revisions ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_room_booking_revisions' AND conrelid = 'public.room_booking_revisions'::regclass) THEN
        ALTER TABLE public.room_booking_revisions ADD CONSTRAINT pk_room_booking_revisions PRIMARY KEY (id);
    END IF;
END $$;

-- UniAxis — Task 02 "إنشاء Primary Keys"
-- مفاتيح أساسية فقط عبر ALTER TABLE. لا مفاتيح خارجية ولا قيود فرادة ولا فهارس ولا بيانات.
-- المصدر الحاكم: وثيقة «تحديد المفاتيح الأساسية والخارجية» (عبدالسلام ناصر، 6 ديسمبر 2026)، §4.
-- مشروع Supabase: UniAxis — تُنفَّذ في SQL Editor. آمنة لإعادة التشغيل (كتل DO تتحقق من وجود القيد قبل فرضه).
-- الملف: 04_lectures_attendance.sql — المحاضرات والحضور والغياب (SRS §5.3.3)
-- الجداول في هذا الملف: 9 (مفاتيح مفروضة: 9، معلّقة بقرار: 0).

-- lectures — المفتاح الأساسي: id (قرار المفاتيح §4 صف #19 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.lectures ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.lectures ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_lectures' AND conrelid = 'public.lectures'::regclass) THEN
        ALTER TABLE public.lectures ADD CONSTRAINT pk_lectures PRIMARY KEY (id);
    END IF;
END $$;


-- attendance_sessions — المفتاح الأساسي: id (قرار المفاتيح §4 صف #20 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.attendance_sessions ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.attendance_sessions ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_attendance_sessions' AND conrelid = 'public.attendance_sessions'::regclass) THEN
        ALTER TABLE public.attendance_sessions ADD CONSTRAINT pk_attendance_sessions PRIMARY KEY (id);
    END IF;
END $$;


-- attendance_tokens — المفتاح الأساسي: id (قرار المفاتيح §4 صف #21 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.attendance_tokens ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.attendance_tokens ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_attendance_tokens' AND conrelid = 'public.attendance_tokens'::regclass) THEN
        ALTER TABLE public.attendance_tokens ADD CONSTRAINT pk_attendance_tokens PRIMARY KEY (id);
    END IF;
END $$;


-- attendance_records — المفتاح الأساسي: id (قرار المفاتيح §4 صف #22 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.attendance_records ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.attendance_records ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_attendance_records' AND conrelid = 'public.attendance_records'::regclass) THEN
        ALTER TABLE public.attendance_records ADD CONSTRAINT pk_attendance_records PRIMARY KEY (id);
    END IF;
END $$;


-- attendance_revisions — المفتاح الأساسي: id (قرار المفاتيح §4 صف #23 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.attendance_revisions ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.attendance_revisions ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_attendance_revisions' AND conrelid = 'public.attendance_revisions'::regclass) THEN
        ALTER TABLE public.attendance_revisions ADD CONSTRAINT pk_attendance_revisions PRIMARY KEY (id);
    END IF;
END $$;


-- absence_excuses — المفتاح الأساسي: id (قرار المفاتيح §4 صف #24 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.absence_excuses ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.absence_excuses ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_absence_excuses' AND conrelid = 'public.absence_excuses'::regclass) THEN
        ALTER TABLE public.absence_excuses ADD CONSTRAINT pk_absence_excuses PRIMARY KEY (id);
    END IF;
END $$;


-- attendance_appeals — المفتاح الأساسي: id (قرار المفاتيح §4 صف #25 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.attendance_appeals ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.attendance_appeals ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_attendance_appeals' AND conrelid = 'public.attendance_appeals'::regclass) THEN
        ALTER TABLE public.attendance_appeals ADD CONSTRAINT pk_attendance_appeals PRIMARY KEY (id);
    END IF;
END $$;


-- attendance_policies — المفتاح الأساسي: id (قرار المفاتيح §4 صف #26 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.attendance_policies ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.attendance_policies ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_attendance_policies' AND conrelid = 'public.attendance_policies'::regclass) THEN
        ALTER TABLE public.attendance_policies ADD CONSTRAINT pk_attendance_policies PRIMARY KEY (id);
    END IF;
END $$;


-- instructor_attendances — المفتاح الأساسي: id (قرار المفاتيح §4 صف #27 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.instructor_attendances ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.instructor_attendances ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_instructor_attendances' AND conrelid = 'public.instructor_attendances'::regclass) THEN
        ALTER TABLE public.instructor_attendances ADD CONSTRAINT pk_instructor_attendances PRIMARY KEY (id);
    END IF;
END $$;

-- UniAxis — Task 02 "إنشاء Primary Keys"
-- مفاتيح أساسية فقط عبر ALTER TABLE. لا مفاتيح خارجية ولا قيود فرادة ولا فهارس ولا بيانات.
-- المصدر الحاكم: وثيقة «تحديد المفاتيح الأساسية والخارجية» (عبدالسلام ناصر، 6 ديسمبر 2026)، §4.
-- مشروع Supabase: UniAxis — تُنفَّذ في SQL Editor. آمنة لإعادة التشغيل (كتل DO تتحقق من وجود القيد قبل فرضه).
-- الملف: 05_exams_polls.sql — الاختبارات والتصويت (SRS §5.3.5)
-- الجداول في هذا الملف: 9 (مفاتيح مفروضة: 9، معلّقة بقرار: 0).

-- exams — المفتاح الأساسي: id (قرار المفاتيح §4 صف #32 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.exams ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.exams ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_exams' AND conrelid = 'public.exams'::regclass) THEN
        ALTER TABLE public.exams ADD CONSTRAINT pk_exams PRIMARY KEY (id);
    END IF;
END $$;


-- exam_room_assignments — المفتاح الأساسي: id (قرار المفاتيح §4 صف #33 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.exam_room_assignments ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.exam_room_assignments ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_exam_room_assignments' AND conrelid = 'public.exam_room_assignments'::regclass) THEN
        ALTER TABLE public.exam_room_assignments ADD CONSTRAINT pk_exam_room_assignments PRIMARY KEY (id);
    END IF;
END $$;


-- exam_student_assignments — المفتاح الأساسي: id (قرار المفاتيح §4 صف #34 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.exam_student_assignments ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.exam_student_assignments ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_exam_student_assignments' AND conrelid = 'public.exam_student_assignments'::regclass) THEN
        ALTER TABLE public.exam_student_assignments ADD CONSTRAINT pk_exam_student_assignments PRIMARY KEY (id);
    END IF;
END $$;


-- exam_invigilators — المفتاح الأساسي: id (قرار المفاتيح §4 صف #35 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.exam_invigilators ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.exam_invigilators ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_exam_invigilators' AND conrelid = 'public.exam_invigilators'::regclass) THEN
        ALTER TABLE public.exam_invigilators ADD CONSTRAINT pk_exam_invigilators PRIMARY KEY (id);
    END IF;
END $$;


-- schedule_polls — المفتاح الأساسي: id (قرار المفاتيح §4 صف #36 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.schedule_polls ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.schedule_polls ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_schedule_polls' AND conrelid = 'public.schedule_polls'::regclass) THEN
        ALTER TABLE public.schedule_polls ADD CONSTRAINT pk_schedule_polls PRIMARY KEY (id);
    END IF;
END $$;


-- poll_options — المفتاح الأساسي: id (قرار المفاتيح §4 صف #37 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.poll_options ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.poll_options ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_poll_options' AND conrelid = 'public.poll_options'::regclass) THEN
        ALTER TABLE public.poll_options ADD CONSTRAINT pk_poll_options PRIMARY KEY (id);
    END IF;
END $$;


-- poll_votes — المفتاح الأساسي: id (قرار المفاتيح §4 صف #38 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.poll_votes ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.poll_votes ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_poll_votes' AND conrelid = 'public.poll_votes'::regclass) THEN
        ALTER TABLE public.poll_votes ADD CONSTRAINT pk_poll_votes PRIMARY KEY (id);
    END IF;
END $$;


-- poll_results — المفتاح الأساسي: id (قرار المفاتيح §4 صف #39 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.poll_results ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.poll_results ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_poll_results' AND conrelid = 'public.poll_results'::regclass) THEN
        ALTER TABLE public.poll_results ADD CONSTRAINT pk_poll_results PRIMARY KEY (id);
    END IF;
END $$;


-- schedule_approvals — المفتاح الأساسي: id (قرار المفاتيح §4 صف #40 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.schedule_approvals ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.schedule_approvals ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_schedule_approvals' AND conrelid = 'public.schedule_approvals'::regclass) THEN
        ALTER TABLE public.schedule_approvals ADD CONSTRAINT pk_schedule_approvals PRIMARY KEY (id);
    END IF;
END $$;

-- UniAxis — Task 02 "إنشاء Primary Keys"
-- مفاتيح أساسية فقط عبر ALTER TABLE. لا مفاتيح خارجية ولا قيود فرادة ولا فهارس ولا بيانات.
-- المصدر الحاكم: وثيقة «تحديد المفاتيح الأساسية والخارجية» (عبدالسلام ناصر، 6 ديسمبر 2026)، §4.
-- مشروع Supabase: UniAxis — تُنفَّذ في SQL Editor. آمنة لإعادة التشغيل (كتل DO تتحقق من وجود القيد قبل فرضه).
-- الملف: 06_notifications_reports_audit.sql — الإشعارات والتقارير والتدقيق (SRS §5.3.6)
-- الجداول في هذا الملف: 9 (مفاتيح مفروضة: 9، معلّقة بقرار: 0).

-- notifications — المفتاح الأساسي: id (قرار المفاتيح §4 صف #41 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.notifications ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.notifications ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_notifications' AND conrelid = 'public.notifications'::regclass) THEN
        ALTER TABLE public.notifications ADD CONSTRAINT pk_notifications PRIMARY KEY (id);
    END IF;
END $$;


-- notification_deliveries — المفتاح الأساسي: id (قرار المفاتيح §4 صف #42 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.notification_deliveries ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.notification_deliveries ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_notification_deliveries' AND conrelid = 'public.notification_deliveries'::regclass) THEN
        ALTER TABLE public.notification_deliveries ADD CONSTRAINT pk_notification_deliveries PRIMARY KEY (id);
    END IF;
END $$;


-- report_jobs — المفتاح الأساسي: id (قرار المفاتيح §4 صف #43 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.report_jobs ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.report_jobs ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_report_jobs' AND conrelid = 'public.report_jobs'::regclass) THEN
        ALTER TABLE public.report_jobs ADD CONSTRAINT pk_report_jobs PRIMARY KEY (id);
    END IF;
END $$;


-- export_artifacts — المفتاح الأساسي: id (قرار المفاتيح §4 صف #44 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.export_artifacts ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.export_artifacts ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_export_artifacts' AND conrelid = 'public.export_artifacts'::regclass) THEN
        ALTER TABLE public.export_artifacts ADD CONSTRAINT pk_export_artifacts PRIMARY KEY (id);
    END IF;
END $$;


-- audit_logs — المفتاح الأساسي: id (قرار المفاتيح §4 صف #45 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.audit_logs ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.audit_logs ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_audit_logs' AND conrelid = 'public.audit_logs'::regclass) THEN
        ALTER TABLE public.audit_logs ADD CONSTRAINT pk_audit_logs PRIMARY KEY (id);
    END IF;
END $$;


-- audit_changes — المفتاح الأساسي: id (قرار المفاتيح §4 صف #46 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.audit_changes ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.audit_changes ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_audit_changes' AND conrelid = 'public.audit_changes'::regclass) THEN
        ALTER TABLE public.audit_changes ADD CONSTRAINT pk_audit_changes PRIMARY KEY (id);
    END IF;
END $$;


-- system_settings — المفتاح الأساسي: id (قرار المفاتيح §4 صف #47 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.system_settings ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.system_settings ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_system_settings' AND conrelid = 'public.system_settings'::regclass) THEN
        ALTER TABLE public.system_settings ADD CONSTRAINT pk_system_settings PRIMARY KEY (id);
    END IF;
END $$;


-- backup_jobs — المفتاح الأساسي: id (قرار المفاتيح §4 صف #48 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.backup_jobs ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.backup_jobs ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_backup_jobs' AND conrelid = 'public.backup_jobs'::regclass) THEN
        ALTER TABLE public.backup_jobs ADD CONSTRAINT pk_backup_jobs PRIMARY KEY (id);
    END IF;
END $$;


-- data_import_jobs — المفتاح الأساسي: id (قرار المفاتيح §4 صف #49 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.data_import_jobs ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.data_import_jobs ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_data_import_jobs' AND conrelid = 'public.data_import_jobs'::regclass) THEN
        ALTER TABLE public.data_import_jobs ADD CONSTRAINT pk_data_import_jobs PRIMARY KEY (id);
    END IF;
END $$;

-- UniAxis — Task 02 "إنشاء Primary Keys"
-- مفاتيح أساسية فقط عبر ALTER TABLE. لا مفاتيح خارجية ولا قيود فرادة ولا فهارس ولا بيانات.
-- المصدر الحاكم: وثيقة «تحديد المفاتيح الأساسية والخارجية» (عبدالسلام ناصر، 6 ديسمبر 2026)، §4.
-- مشروع Supabase: UniAxis — تُنفَّذ في SQL Editor. آمنة لإعادة التشغيل (كتل DO تتحقق من وجود القيد قبل فرضه).
-- الملف: 07_sync.sql — المزامنة والعمل دون اتصال (SRS §5.3.7)
-- الجداول في هذا الملف: 5 (مفاتيح مفروضة: 4، معلّقة بقرار: 1).

-- sync_operations — المفتاح الأساسي: id (قرار المفاتيح §4 صف #50 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.sync_operations ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.sync_operations ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_sync_operations' AND conrelid = 'public.sync_operations'::regclass) THEN
        ALTER TABLE public.sync_operations ADD CONSTRAINT pk_sync_operations PRIMARY KEY (id);
    END IF;
END $$;


-- sync_checkpoints — المفتاح الأساسي: id (قرار المفاتيح §4 صف #51 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.sync_checkpoints ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.sync_checkpoints ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_sync_checkpoints' AND conrelid = 'public.sync_checkpoints'::regclass) THEN
        ALTER TABLE public.sync_checkpoints ADD CONSTRAINT pk_sync_checkpoints PRIMARY KEY (id);
    END IF;
END $$;


-- sync_conflicts — المفتاح الأساسي: id (قرار المفاتيح §4 صف #52 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.sync_conflicts ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.sync_conflicts ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_sync_conflicts' AND conrelid = 'public.sync_conflicts'::regclass) THEN
        ALTER TABLE public.sync_conflicts ADD CONSTRAINT pk_sync_conflicts PRIMARY KEY (id);
    END IF;
END $$;


-- device_registrations — المفتاح الأساسي: id (قرار المفاتيح §4 صف #53 — معتمد)

DO $$
BEGIN
    ALTER TABLE public.device_registrations ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.device_registrations ALTER COLUMN id SET NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_device_registrations' AND conrelid = 'public.device_registrations'::regclass) THEN
        ALTER TABLE public.device_registrations ADD CONSTRAINT pk_device_registrations PRIMARY KEY (id);
    END IF;
END $$;


-- data_versions — لم يُفرض مفتاح أساسي في هذه المهمة.
-- السبب: قرار المفاتيح §4 صف #54 — مرشح مشروط — معلّق على PK-02. المفتاح المركب المرشح (entity_type, entity_id, version_number) مشروط ومعلّق على حسم PK-02 (اعتماد أن رقم الإصدار فريد داخل السجل نفسه). لا يُفرض أي مفتاح لهذا الجدول في هذه المهمة.

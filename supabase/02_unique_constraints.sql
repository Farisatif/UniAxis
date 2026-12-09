-- UniAxis — Task 04 — إنشاء Unique Constraints — الملف المجمّع (كل القيود)
-- المصدر: وثيقة تحديد المفاتيح §6 + قواعد SRS + قرارات المدير (9 ديسمبر 2026).
-- المحتوى: 5 قيود UNIQUE + 1 قيد EXCLUDE (منع تداخل الحجوزات) + تفعيل امتداد btree_gist.
-- يُنفَّذ في SQL Editor بمشروع Supabase UniAxis بعد الفحص الأولي 00_precheck.sql (المتوقع: كل الصفوف 0).
-- آمن لإعادة التشغيل (IF NOT EXISTS + التحقق من وجود كل قيد).
-- لا NOT NULL ولا أعمدة جديدة ولا جداول جديدة ولا فهارس بحثية.

-- ============ 1) قيود الفرادة UNIQUE (5 قيود) ============
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_external_identities_provider_external_subject' AND conrelid = 'public.external_identities'::regclass) THEN
        ALTER TABLE public.external_identities
            ADD CONSTRAINT uq_external_identities_provider_external_subject
            UNIQUE (provider, external_subject);
    END IF;
END $$;

-- 2) التصويت: صوت واحد لكل طالب في كل تصويت — SRS §5.3.5 «يجب منع التصويت أكثر من مرة للطالب نفسه في الاستطلاع الواحد»
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_poll_votes_poll_id_student_id' AND conrelid = 'public.poll_votes'::regclass) THEN
        ALTER TABLE public.poll_votes
            ADD CONSTRAINT uq_poll_votes_poll_id_student_id
            UNIQUE (poll_id, student_id);
    END IF;
END $$;

-- 3) معرّف عملية المزامنة فريد — SRS §5.3.7 «يجب أن يكون client_operation_id فريدًا ضمن النطاق الذي يمنع تكرار العملية»
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_sync_operations_client_operation_id' AND conrelid = 'public.sync_operations'::regclass) THEN
        ALTER TABLE public.sync_operations
            ADD CONSTRAINT uq_sync_operations_client_operation_id
            UNIQUE (client_operation_id);
    END IF;
END $$;

-- 4) رمز القسم فريد — §6 D8؛ قرار المدير: الرمز فقط، بلا قيد على الاسم
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_academic_departments_code' AND conrelid = 'public.academic_departments'::regclass) THEN
        ALTER TABLE public.academic_departments
            ADD CONSTRAINT uq_academic_departments_code
            UNIQUE (code);
    END IF;
END $$;

-- 5) سجل الحضور: سجل واحد لكل طالب في كل جلسة — SRS §5.3.3 «يجب فرض قيد يمنع تكرار سجل الطالب في جلسة الحضور نفسها»
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_attendance_records_session_id_student_id' AND conrelid = 'public.attendance_records'::regclass) THEN
        ALTER TABLE public.attendance_records
            ADD CONSTRAINT uq_attendance_records_session_id_student_id
            UNIQUE (session_id, student_id);
    END IF;
END $$;

-- ============ 2) قيد استبعاد تداخل الحجوزات EXCLUDE ============
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- منع تداخل حجوزات القاعة نفسها زمنيًا: نفس القاعة + نطاقان زمنيان متداخلان
-- tstzrange(starts_at, ends_at) بحدود [) الافتراضية: البداية شاملة والنهاية مستثناة،
-- فالحجزان المتتاليان (نهاية الأول = بداية الثاني) لا يتداخلان ويُقبلان.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ex_room_bookings_no_overlap' AND conrelid = 'public.room_bookings'::regclass) THEN
        ALTER TABLE public.room_bookings
            ADD CONSTRAINT ex_room_bookings_no_overlap
            EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, ends_at) WITH &&);
    END IF;
END $$;

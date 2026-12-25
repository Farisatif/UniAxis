-- UniAxis — نموذج إدارة الطلاب (مهمة Zeref «الطلاب»، 25 ديسمبر 2026)
-- يبني على جدول public.students القائم بحقول SRS §5.3.2 فقط:
-- id, user_id, student_number, academic_status.
-- أعمدة إن غابت + تفرّد الرقم الجامعي + صحة الحالة الأكاديمية +
-- مفتاح خارجي إلى users إن لم توجد صفوف يتيمة.
-- حقول شاشة «الطلاب» (الاسم/البريد/القسم/الشعبة/المقررات) ليست أعمدة
-- هنا: الاسم والبريد في users، والشعبة والمقررات في
-- student_enrollments — لا تُخترع أعمدة خارج SRS.
-- آمن لإعادة التشغيل (idempotent): كل قيد/فهرس يُفحص قبل إنشائه،
-- وإن منعت بيانات قائمة قيدًا يُبلَّغ عنه بـ NOTICE بدل إفشال الملف،
-- ويظهر في ملخص التحقق الأخير (يجب فحصه قبل ادعاء إغلاق البوابة).

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS student_number text,
  ADD COLUMN IF NOT EXISTS academic_status text NOT NULL DEFAULT 'active';

-- فهرس بحث على حساب المستخدم (موجود أصلًا في 03_indexes.sql غالبًا).
CREATE INDEX IF NOT EXISTS idx_students_user_id
  ON public.students (user_id);

DO $$
BEGIN
  -- تفرّد الرقم الجامعي: يُنشأ فقط إن لم توجد أرقام مكررة قائمة.
  IF NOT EXISTS (SELECT 1 FROM pg_indexes
                 WHERE schemaname = 'public'
                   AND indexname = 'uq_students_student_number') THEN
    IF EXISTS (SELECT 1 FROM public.students
               WHERE student_number IS NOT NULL AND btrim(student_number) <> ''
               GROUP BY btrim(student_number) HAVING count(*) > 1) THEN
      RAISE NOTICE 'uq_students_student_number لم يُنشأ: توجد أرقام جامعية مكررة قائمة';
    ELSE
      CREATE UNIQUE INDEX uq_students_student_number
        ON public.students (btrim(student_number))
        WHERE student_number IS NOT NULL AND btrim(student_number) <> '';
    END IF;
  END IF;

  -- قيد الحالة الأكاديمية: يُضاف فقط إن لم توجد قيم خارج المعتمد.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conname = 'ck_students_academic_status'
                   AND conrelid = 'public.students'::regclass) THEN
    IF EXISTS (SELECT 1 FROM public.students
               WHERE academic_status::text NOT IN
                     ('active', 'suspended', 'withdrawn', 'graduated')) THEN
      RAISE NOTICE 'ck_students_academic_status لم يُضف: توجد قيم حالة قائمة خارج المعتمد';
    ELSE
      ALTER TABLE public.students ADD CONSTRAINT ck_students_academic_status
        CHECK (academic_status::text IN
               ('active', 'suspended', 'withdrawn', 'graduated'));
    END IF;
  END IF;

  -- مفتاح خارجي إلى users: يُضاف فقط إن لم توجد صفوف يتيمة.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conname = 'fk_students_user_id'
                   AND conrelid = 'public.students'::regclass) THEN
    IF EXISTS (SELECT 1 FROM public.students s
               WHERE s.user_id IS NOT NULL
                 AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = s.user_id)) THEN
      RAISE NOTICE 'fk_students_user_id لم يُضف: توجد قيم user_id بلا مستخدم مقابل';
    ELSE
      ALTER TABLE public.students ADD CONSTRAINT fk_students_user_id
        FOREIGN KEY (user_id) REFERENCES public.users (id);
    END IF;
  END IF;
END $$;

-- ملخص تحقق واحد (آخر نتيجة يعرضها SQL Editor — التقطها حرفيًا للدليل):
-- executed_at بتوقيت القاعدة، وعدد الطلاب، والتكرارات (المتوقع 0)،
-- ووجود الفهرس الفريد والقيدين (المتوقع true لكلها).
SELECT
  '12_students_model.sql' AS file,
  now() AS executed_at,
  (SELECT count(*) FROM public.students) AS students_count,
  (SELECT count(*) FROM (
     SELECT btrim(student_number) FROM public.students
     WHERE student_number IS NOT NULL AND btrim(student_number) <> ''
     GROUP BY btrim(student_number) HAVING count(*) > 1) d) AS duplicate_numbers,
  EXISTS (SELECT 1 FROM pg_indexes
          WHERE schemaname = 'public'
            AND indexname = 'uq_students_student_number') AS unique_number_index,
  EXISTS (SELECT 1 FROM pg_constraint
          WHERE conname = 'ck_students_academic_status'
            AND conrelid = 'public.students'::regclass) AS status_check,
  EXISTS (SELECT 1 FROM pg_constraint
          WHERE conname = 'fk_students_user_id'
            AND conrelid = 'public.students'::regclass) AS user_fk;

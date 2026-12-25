-- UniAxis — نموذج نقاط النهاية (مهمة Zeref «إنشاء API Endpoints»،
-- 25 ديسمبر 2026). يثبّت الأعمدة التي تقرأها وتكتبها طبقة
-- src/lib/api/resources.ts على الجداول الخمسة القائمة، بلا تغيير
-- أسماء SRS وبلا أعمدة جديدة خارجها:
--   academic_departments: code, name, status
--   courses: department_id, code, name, credit_hours, status
--     (course_code/title في الواجهة تُترجمان إلى code/name)
--   course_sections: course_id, term_id, section_code, status
--   students: user_id, student_number, academic_status
--     (يُستكمل في 12_students_model.sql — يُشغَّل قبله)
--   users: full_name, email, status (password_hash لا يظهر في الواجهة)
-- آمن لإعادة التشغيل: أعمدة IF NOT EXISTS، وفهارس فريدة مشروطة
-- بغياب تكرارات قائمة (وإلا NOTICE + ظهور في ملخص التحقق الأخير).

ALTER TABLE public.academic_departments
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS department_id uuid,
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS credit_hours integer,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

ALTER TABLE public.course_sections
  ADD COLUMN IF NOT EXISTS course_id uuid,
  ADD COLUMN IF NOT EXISTS term_id uuid,
  ADD COLUMN IF NOT EXISTS section_code text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS full_name text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

DO $$
BEGIN
  -- رمز القسم فريد (قد يوجد أصلًا قيد uq_academic_departments_code).
  IF NOT EXISTS (SELECT 1 FROM pg_indexes
                 WHERE schemaname = 'public'
                   AND indexname = 'uq_api_departments_code')
     AND NOT EXISTS (SELECT 1 FROM pg_constraint
                     WHERE conname = 'uq_academic_departments_code'
                       AND conrelid = 'public.academic_departments'::regclass) THEN
    IF EXISTS (SELECT 1 FROM public.academic_departments
               WHERE code IS NOT NULL AND btrim(code) <> ''
               GROUP BY upper(btrim(code)) HAVING count(*) > 1) THEN
      RAISE NOTICE 'فهرس رمز القسم الفريد لم يُنشأ: توجد رموز مكررة قائمة';
    ELSE
      CREATE UNIQUE INDEX uq_api_departments_code
        ON public.academic_departments (upper(btrim(code)))
        WHERE code IS NOT NULL AND btrim(code) <> '';
    END IF;
  END IF;

  -- بريد المستخدم فريد (دون حساسية حالة الأحرف).
  IF NOT EXISTS (SELECT 1 FROM pg_indexes
                 WHERE schemaname = 'public'
                   AND indexname = 'uq_api_users_email') THEN
    IF EXISTS (SELECT 1 FROM public.users
               WHERE email IS NOT NULL AND btrim(email) <> ''
               GROUP BY lower(btrim(email)) HAVING count(*) > 1) THEN
      RAISE NOTICE 'uq_api_users_email لم يُنشأ: توجد رسائل بريد مكررة قائمة';
    ELSE
      CREATE UNIQUE INDEX uq_api_users_email
        ON public.users (lower(btrim(email)))
        WHERE email IS NOT NULL AND btrim(email) <> '';
    END IF;
  END IF;

  -- رمز الشعبة فريد داخل مقررها فقط.
  IF NOT EXISTS (SELECT 1 FROM pg_indexes
                 WHERE schemaname = 'public'
                   AND indexname = 'uq_api_sections_course_code') THEN
    IF EXISTS (SELECT 1 FROM public.course_sections
               WHERE course_id IS NOT NULL
                 AND section_code IS NOT NULL AND btrim(section_code) <> ''
               GROUP BY course_id, upper(btrim(section_code))
               HAVING count(*) > 1) THEN
      RAISE NOTICE 'uq_api_sections_course_code لم يُنشأ: توجد رموز شعب مكررة داخل مقرر';
    ELSE
      CREATE UNIQUE INDEX uq_api_sections_course_code
        ON public.course_sections (course_id, upper(btrim(section_code)))
        WHERE course_id IS NOT NULL
          AND section_code IS NOT NULL AND btrim(section_code) <> '';
    END IF;
  END IF;
END $$;

-- ملخص تحقق واحد (آخر نتيجة يعرضها SQL Editor — التقطها حرفيًا للدليل):
-- وجود أعمدة الواجهة في الجداول الخمسة وعدد صفوف كل جدول.
SELECT
  '13_api_endpoints_model.sql' AS file,
  now() AS executed_at,
  (SELECT count(*) FROM public.academic_departments) AS departments_count,
  (SELECT count(*) FROM public.courses) AS courses_count,
  (SELECT count(*) FROM public.course_sections) AS sections_count,
  (SELECT count(*) FROM public.students) AS students_count,
  (SELECT count(*) FROM public.users) AS users_count,
  (SELECT count(*) FROM information_schema.columns
   WHERE table_schema = 'public'
     AND (table_name, column_name) IN (
       ('academic_departments','code'), ('academic_departments','name'),
       ('academic_departments','status'),
       ('courses','department_id'), ('courses','code'), ('courses','name'),
       ('courses','credit_hours'), ('courses','status'),
       ('course_sections','course_id'), ('course_sections','term_id'),
       ('course_sections','section_code'), ('course_sections','status'),
       ('students','user_id'), ('students','student_number'),
       ('students','academic_status'),
       ('users','full_name'), ('users','email'), ('users','status'))
  ) AS api_columns_present;  -- المتوقع: 18

-- UniAxis — خدمات المقررات: حقول المقرر وجداول الربط (13)
-- التاريخ: 23 ديسمبر 2026
--
-- الغرض: جدول courses الحالي بلا اسم إنجليزي ونوع وحالة ومستوى، ولا
-- جداول للمتطلبات السابقة ولا مقررات الخدمة. الإضافات:
--   courses.title_en        الاسم بالإنجليزية (نص، قابل للفراغ)
--   courses.course_type     النوع: theory / practical / combined
--   courses.status          الحالة: active / suspended / cancelled
--   courses.academic_level  المستوى الدراسي (عدد صحيح، 1 = الأول)
--   فهرس فريد على courses.course_code (تفرد جامعي)
--   course_prerequisites         المتطلبات السابقة (زوج فريد)
--   course_service_departments   أقسام مستفيدة باعتماد موثق (زوج فريد)
--
-- آمن لإعادة التشغيل: ADD COLUMN IF NOT EXISTS وCREATE TABLE IF NOT EXISTS
-- وفهارس IF NOT EXISTS. الفهرس الفريد يفترض عدم وجود رموز مكررة قائمة.

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS title_en text,
  ADD COLUMN IF NOT EXISTS course_type text NOT NULL DEFAULT 'theory',
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS academic_level integer NOT NULL DEFAULT 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_courses_course_code_unique
  ON public.courses (course_code);

CREATE TABLE IF NOT EXISTS public.course_prerequisites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses (id),
  prerequisite_course_id uuid NOT NULL REFERENCES public.courses (id),
  UNIQUE (course_id, prerequisite_course_id)
);

CREATE TABLE IF NOT EXISTS public.course_service_departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses (id),
  department_id uuid NOT NULL REFERENCES public.academic_departments (id),
  approval_ref text NOT NULL,
  UNIQUE (course_id, department_id)
);

-- تحقق بعد التشغيل: الأعمدة والجداول والفهرس
SELECT
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'courses' AND column_name = 'title_en'
  ) AS title_en_column,
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'courses' AND column_name = 'course_type'
  ) AS course_type_column,
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'courses' AND column_name = 'status'
  ) AS status_column,
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'courses' AND column_name = 'academic_level'
  ) AS academic_level_column,
  EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND indexname = 'idx_courses_course_code_unique'
  ) AS course_code_unique_index,
  EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'course_prerequisites'
  ) AS prerequisites_table,
  EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'course_service_departments'
  ) AS service_departments_table;

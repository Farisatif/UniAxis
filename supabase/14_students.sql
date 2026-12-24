-- خدمات الطلاب — ترحيل 14
-- يضيف حالة «مفصول» وعمود نوع الدراسة وقيود فرادة الرقم الجامعي
-- والملف الواحد لكل حساب. آمن لإعادة التشغيل.

-- 1) حالة مفصول (expelled) إلى قيم الحالة الأكاديمية
DO $$
DECLARE
  t text;
BEGIN
  SELECT udt_name INTO t
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'students'
    AND column_name = 'academic_status';
  IF t IS NOT NULL AND t <> 'text' AND t <> 'varchar' THEN
    EXECUTE format('ALTER TYPE %I ADD VALUE IF NOT EXISTS %L', t, 'expelled');
  END IF;
END $$;

-- 2) نوع الدراسة
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS study_type text NOT NULL DEFAULT 'regular';

-- 3) الرقم الجامعي فريد على مستوى الجامعة
CREATE UNIQUE INDEX IF NOT EXISTS idx_students_student_number_unique
  ON public.students (student_number)
  WHERE student_number IS NOT NULL;

-- 4) ملف أكاديمي واحد لكل حساب
CREATE UNIQUE INDEX IF NOT EXISTS idx_students_user_id_unique
  ON public.students (user_id)
  WHERE user_id IS NOT NULL;

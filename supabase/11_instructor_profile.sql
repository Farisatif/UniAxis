-- UniAxis — خدمة الدكاترة: إضافات مخطط ملف الدكتور (11)
-- التاريخ: 21 ديسمبر 2026
--
-- الغرض:
-- 1) إضافة قيمتي leave وterminated إلى نوع حالة الدكتور الأكاديمية
--    (المهمة تطلب: فعّال، إجازة، موقوف مؤقتًا، منتهي الخدمة؛ والقيم
--    الحالية active/inactive/suspended).
-- 2) إضافة عمود specialization (التخصص الأكاديمي) إلى instructors.
-- 3) فهرس فريد على الرقم الوظيفي يفرض منع التكرار على مستوى قاعدة
--    البيانات (الخدمة تتحقق أيضًا قبل الإدراج).
--
-- آمن لإعادة التشغيل: ADD VALUE IF NOT EXISTS وADD COLUMN IF NOT EXISTS
-- وCREATE UNIQUE INDEX IF NOT EXISTS.

DO $$
DECLARE
  status_type text;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod) INTO status_type
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'instructors'
    AND a.attname = 'academic_status';

  IF status_type IS NULL THEN
    RAISE EXCEPTION 'instructors.academic_status column not found';
  END IF;

  EXECUTE format('ALTER TYPE %s ADD VALUE IF NOT EXISTS %L', status_type, 'leave');
  EXECUTE format('ALTER TYPE %s ADD VALUE IF NOT EXISTS %L', status_type, 'terminated');
END $$;

ALTER TABLE public.instructors
  ADD COLUMN IF NOT EXISTS specialization text;

CREATE UNIQUE INDEX IF NOT EXISTS instructors_employee_number_key
  ON public.instructors (employee_number);

-- تحقق بعد التشغيل: قيم الحالة وعمود التخصص والفهرس الفريد
SELECT
  (SELECT string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder)
     FROM pg_enum e
     JOIN pg_type t ON t.oid = e.enumtypid
     JOIN pg_attribute a ON a.atttypid = t.oid
     JOIN pg_class c ON c.oid = a.attrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'instructors' AND a.attname = 'academic_status'
  ) AS academic_status_values,
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'instructors' AND column_name = 'specialization'
  ) AS specialization_column,
  EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND indexname = 'instructors_employee_number_key'
  ) AS employee_number_unique_index;

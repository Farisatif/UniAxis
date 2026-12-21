-- UniAxis — ربط المستخدم بالأقسام: عمود المستوى الدراسي للطالب (12)
-- التاريخ: 22 ديسمبر 2026
--
-- الغرض: جدول students الحالي بلا عمود مستوى دراسي، وربط الطالب بقسمه
-- ومستواه يحتاج تخزين المستوى. إضافة عمود academic_level النصي
-- (قابل للفراغ) إلى students.
--
-- آمن لإعادة التشغيل: ADD COLUMN IF NOT EXISTS.

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS academic_level text;

-- تحقق بعد التشغيل: عمود المستوى
SELECT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'students' AND column_name = 'academic_level'
) AS academic_level_column;

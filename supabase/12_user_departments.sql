-- UniAxis — ربط المستخدم بالأقسام: عمود المستوى الدراسي للطالب (12)
-- التاريخ: 22 ديسمبر 2026
--
-- الغرض: جدول students الحالي بلا عمود مستوى دراسي، وتحديث مستوى
-- الطالب عند الربط والنقل يكتب students.academic_level. العمود عدد
-- صحيح قابل للفراغ (1 = المستوى الأول، 2 = الثاني، وهكذا).
-- يطابق قراءة لوحة الطالب التي تقرأ academic_level من صف الطالب.
--
-- آمن لإعادة التشغيل: ADD COLUMN IF NOT EXISTS.

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS academic_level integer;

-- تحقق بعد التشغيل: عمود المستوى
SELECT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'students' AND column_name = 'academic_level'
) AS academic_level_column;

-- استيراد بيانات الطلاب — ترحيل 15
-- عمود التخصص في ملف الطالب لربط المستوردين بتخصصهم.
-- آمن لإعادة التشغيل.
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS specialization text;

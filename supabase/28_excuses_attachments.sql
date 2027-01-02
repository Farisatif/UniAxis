-- إدارة الأعذار — ترحيل 28: بيانات وصفية للمرفق المخزّن
-- (نوع الملف وحجمه) بجانب مسار التخزين في attachment_ref.
-- آمن لإعادة التشغيل.
ALTER TABLE public.absence_excuses ADD COLUMN IF NOT EXISTS attachment_mime text;
ALTER TABLE public.absence_excuses ADD COLUMN IF NOT EXISTS attachment_size_bytes bigint;

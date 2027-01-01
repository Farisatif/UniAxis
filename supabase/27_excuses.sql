-- إدارة الأعذار — ترحيل 27: نوع العذر وفترته والمرفق
-- المؤيد وملاحظات المراجعة والمراجع ووقت القرار.
-- آمن لإعادة التشغيل.
ALTER TABLE public.absence_excuses ADD COLUMN IF NOT EXISTS excuse_type text;
ALTER TABLE public.absence_excuses ADD COLUMN IF NOT EXISTS period_start timestamptz;
ALTER TABLE public.absence_excuses ADD COLUMN IF NOT EXISTS period_end timestamptz;
ALTER TABLE public.absence_excuses ADD COLUMN IF NOT EXISTS attachment_ref text;
ALTER TABLE public.absence_excuses ADD COLUMN IF NOT EXISTS review_notes text;
ALTER TABLE public.absence_excuses ADD COLUMN IF NOT EXISTS reviewed_by uuid;
ALTER TABLE public.absence_excuses ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;

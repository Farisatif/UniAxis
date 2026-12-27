-- خدمات الجداول — ترحيل 21: إيقاف موعد مؤقتًا.
-- آمن لإعادة التشغيل.
ALTER TABLE public.course_sections
  ADD COLUMN IF NOT EXISTS schedule_paused_until timestamptz;

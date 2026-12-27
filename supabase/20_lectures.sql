-- خدمات المحاضرات — ترحيل 20: نوع المحاضرة وربط التعويضية وسبب الإلغاء.
-- آمن لإعادة التشغيل (كل الإضافات مشروطة).
ALTER TABLE public.lectures
  ADD COLUMN IF NOT EXISTS lecture_type text NOT NULL DEFAULT 'regular',
  ADD COLUMN IF NOT EXISTS original_lecture_id uuid REFERENCES public.lectures(id),
  ADD COLUMN IF NOT EXISTS cancel_reason text,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'lectures_lecture_type_check'
  ) THEN
    ALTER TABLE public.lectures
      ADD CONSTRAINT lectures_lecture_type_check
      CHECK (lecture_type IN ('regular', 'extra', 'makeup'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_lectures_section_start_unique
  ON public.lectures (section_id, starts_at)
  WHERE lecture_type = 'regular';

-- حالة «مؤجلة» في نوع حالات المحاضرة
ALTER TYPE public.lecture_status ADD VALUE IF NOT EXISTS 'postponed';

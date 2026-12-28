-- طاقة الشعب الاستيعابية — مهمة «الشعب» (تنفيذ إداري 28 ديسمبر 2026).
-- يُشغَّل في SQL Editor بمشروع UniAxis؛ API يتراجع بدونه حتى يُشغَّل.
ALTER TABLE public.course_sections
  ADD COLUMN IF NOT EXISTS capacity integer;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_course_sections_capacity_positive') THEN
    ALTER TABLE public.course_sections
      ADD CONSTRAINT chk_course_sections_capacity_positive
      CHECK (capacity IS NULL OR capacity > 0);
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_course_sections_course_term_code
  ON public.course_sections (course_id, term_id, lower(section_code));

-- خدمات الفصول الدراسية — ترحيل 16
-- حالة الفصل ونوعه وفترتا التسجيل. آمن لإعادة التشغيل.
ALTER TABLE public.academic_terms
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'planned',
  ADD COLUMN IF NOT EXISTS term_type text NOT NULL DEFAULT 'first',
  ADD COLUMN IF NOT EXISTS registration_start date,
  ADD COLUMN IF NOT EXISTS registration_end date;

CREATE UNIQUE INDEX IF NOT EXISTS idx_academic_terms_year_name_unique
  ON public.academic_terms (academic_year_id, name);

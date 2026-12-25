-- خدمات الفصول الدراسية — ترحيل 16
-- حالة الفصل ونوعه وفترتا التسجيل. آمن لإعادة التشغيل.
ALTER TABLE public.academic_terms
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'planned',
  ADD COLUMN IF NOT EXISTS term_type text NOT NULL DEFAULT 'first',
  ADD COLUMN IF NOT EXISTS registration_start date,
  ADD COLUMN IF NOT EXISTS registration_end date;

CREATE UNIQUE INDEX IF NOT EXISTS idx_academic_terms_year_name_unique
  ON public.academic_terms (academic_year_id, name);

-- منع تداخل تواريخ فصلين لنفس العام بقيد في قاعدة البيانات نفسها.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE public.academic_terms
  DROP CONSTRAINT IF EXISTS academic_terms_no_overlap_same_year;
ALTER TABLE public.academic_terms
  ADD CONSTRAINT academic_terms_no_overlap_same_year
  EXCLUDE USING gist (
    academic_year_id WITH =,
    daterange(start_date, end_date, '[]') WITH &&
  ) WHERE (start_date IS NOT NULL AND end_date IS NOT NULL);

-- قيود قيم الحالة والنوع وفصل حالٍ وحيد في القاعدة نفسها.
ALTER TABLE public.academic_terms
  DROP CONSTRAINT IF EXISTS academic_terms_status_check;
ALTER TABLE public.academic_terms
  ADD CONSTRAINT academic_terms_status_check
  CHECK (status IN ('planned', 'active', 'closed', 'archived'));
ALTER TABLE public.academic_terms
  DROP CONSTRAINT IF EXISTS academic_terms_term_type_check;
ALTER TABLE public.academic_terms
  ADD CONSTRAINT academic_terms_term_type_check
  CHECK (term_type IN ('first', 'second', 'summer'));
CREATE UNIQUE INDEX IF NOT EXISTS idx_academic_terms_single_active
  ON public.academic_terms ((1)) WHERE status = 'active';

-- خدمات الشعب والتسجيل — ترحيل 17: سعة الشعبة. آمن لإعادة التشغيل.
ALTER TABLE public.course_sections
  ADD COLUMN IF NOT EXISTS capacity integer;
CREATE UNIQUE INDEX IF NOT EXISTS idx_course_sections_course_term_code_unique
  ON public.course_sections (course_id, term_id, section_code);
CREATE UNIQUE INDEX IF NOT EXISTS idx_student_enrollments_student_section_unique
  ON public.student_enrollments (student_id, section_id);
DROP INDEX IF EXISTS public.idx_student_enrollments_student_section_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_student_enrollments_active_unique
  ON public.student_enrollments (student_id, section_id) WHERE status = 'enrolled';
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'course_sections_capacity_positive'
  ) THEN
    ALTER TABLE public.course_sections
      ADD CONSTRAINT course_sections_capacity_positive CHECK (capacity IS NULL OR capacity > 0);
  END IF;
END $$;
ALTER TABLE public.student_enrollments
  DROP CONSTRAINT IF EXISTS student_enrollments_student_id_section_id_key;
ALTER TABLE public.student_enrollments
  DROP CONSTRAINT IF EXISTS uq_student_enrollments_student_section;

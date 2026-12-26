-- خدمات الشعب والتسجيل — ترحيل 17: سعة الشعبة. آمن لإعادة التشغيل.
ALTER TABLE public.course_sections
  ADD COLUMN IF NOT EXISTS capacity integer;
CREATE UNIQUE INDEX IF NOT EXISTS idx_course_sections_course_term_code_unique
  ON public.course_sections (course_id, term_id, section_code);
CREATE UNIQUE INDEX IF NOT EXISTS idx_student_enrollments_student_section_unique
  ON public.student_enrollments (student_id, section_id);

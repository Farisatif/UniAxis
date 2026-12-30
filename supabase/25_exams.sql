-- خدمات الاختبارات — ترحيل 25: تعريف الاختبار وربط شعبه
-- واعتماده وإلغاؤه. آمن لإعادة التشغيل.
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS course_id uuid;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS term_id uuid;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS total_grade numeric;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS duration_minutes integer;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS cancel_reason text;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS cancelled_by uuid;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS special_requirements text;
CREATE TABLE IF NOT EXISTS public.exam_sections (
  exam_id uuid NOT NULL REFERENCES public.exams(id),
  section_id uuid NOT NULL,
  PRIMARY KEY (exam_id, section_id)
);
CREATE INDEX IF NOT EXISTS idx_exams_course_term_type
  ON public.exams (course_id, term_id, exam_type);
-- حفظ حالة «معتمد» كما هي في قاعدة البيانات
ALTER TYPE public.exam_status ADD VALUE IF NOT EXISTS 'approved';
ALTER TYPE public.exam_status ADD VALUE IF NOT EXISTS 'draft';

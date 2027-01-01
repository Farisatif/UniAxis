-- الاختبارات: قاعة ودكتور ودرجة كلية وتعليمات على جدول exams القائم.
-- شُغّل حيًا في 2026-12-30؛ البنية الحية المؤكدة بعده: id, section_id,
-- title, starts_at, ends_at, status, room_id, instructor_id,
-- total_score, instructions — لا عمود exam_type حيًا.
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS room_id uuid REFERENCES public.rooms(id);
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS instructor_id uuid REFERENCES public.instructors(id);
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS total_score numeric;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS instructions text;

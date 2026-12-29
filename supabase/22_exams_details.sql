-- الاختبارات: قاعة ودكتور ودرجة كلية وتعليمات على جدول exams القائم.
-- ترحيل صغير موثق لم يُشغَّل حيًا بعد؛ الكود يتراجع بدون الأعمدة.
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS room_id uuid REFERENCES public.rooms(id);
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS instructor_id uuid REFERENCES public.instructors(id);
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS total_score numeric;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS instructions text;

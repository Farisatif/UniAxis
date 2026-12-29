-- توزيع اختبار على أكثر من قاعة بسعة كل قاعة — بنود 3.3/3.4.
-- ترحيل موثق لم يُشغَّل حيًا بعد؛ يُشغَّل في SQL Editor بمشروع
-- UniAxis بقرار مدير المشروع. الكود يتراجع بدونه: غياب الجدول
-- يجعل /api/exam-allocations يرد خطأ صريحًا وتبقى الجدولة
-- الأساسية بقاعة واحدة (exams.room_id بترحيل 22) عاملة.
-- section_id مكرر من شعبة الاختبار لعزل الأقسام ونطاق الأدوار.
CREATE TABLE IF NOT EXISTS public.exam_room_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  section_id uuid NOT NULL REFERENCES public.course_sections(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES public.rooms(id),
  allocated_students integer NOT NULL CHECK (allocated_students > 0),
  room_capacity integer CHECK (room_capacity IS NULL OR room_capacity > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_id, room_id)
);
CREATE INDEX IF NOT EXISTS idx_exam_room_allocations_exam
  ON public.exam_room_allocations (exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_room_allocations_room
  ON public.exam_room_allocations (room_id);
ALTER TABLE public.exam_room_allocations ENABLE ROW LEVEL SECURITY;
-- لا سياسات عامة: الوصول عبر API الخادمي بعزل أقسام وصلاحية exams،
-- ومنع تجاوز سعة القاعة وعدد المشمولين في خدمة العرض والواجهة.

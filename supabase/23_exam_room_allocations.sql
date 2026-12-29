-- توزيع اختبار على أكثر من قاعة بسعة كل قاعة — بنود 3.3/3.4.
-- شُغّل حيًا في SQL Editor بمشروع UniAxis بتاريخ 2026-12-30:
-- الجدول موجود وRLS مفعّل والفهرسان المسمّيان موجودان، وأُثبت
-- حيًا بتوزيعين 40/60 و35/55 مجموعهما 75 من سعة 115 ثم نُظّفا.
-- section_id مكرر من شعبة الاختبار لعزل الأقسام ونطاق الأدوار.
CREATE TABLE IF NOT EXISTS public.exam_room_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  section_id uuid NOT NULL REFERENCES public.course_sections(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES public.rooms(id),
  allocated_students integer NOT NULL CHECK (allocated_students > 0),
  room_capacity integer CHECK (room_capacity IS NULL OR room_capacity > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_id, room_id),
  CONSTRAINT exam_room_allocations_capacity_check
    CHECK (room_capacity IS NULL OR allocated_students <= room_capacity)
);
-- الجدول الحي قائم أصلًا من تشغيل 2026-12-30، فالقيد يُضاف إليه
-- هنا إن غاب (CREATE TABLE أعلاه لا يعدّل جدولًا موجودًا).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'exam_room_allocations_capacity_check'
      AND conrelid = 'public.exam_room_allocations'::regclass
  ) THEN
    ALTER TABLE public.exam_room_allocations
      ADD CONSTRAINT exam_room_allocations_capacity_check
      CHECK (room_capacity IS NULL OR allocated_students <= room_capacity);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_exam_room_allocations_exam
  ON public.exam_room_allocations (exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_room_allocations_room
  ON public.exam_room_allocations (room_id);
ALTER TABLE public.exam_room_allocations ENABLE ROW LEVEL SECURITY;
-- لا سياسات عامة: الوصول عبر API الخادمي بعزل أقسام وصلاحية exams.
-- منع تجاوز سعة القاعة خادمي من جهتين: قيد CHECK أعلاه، وحارس
-- allocationCapacityGuard قبل الكتابة في /api/exam-allocations.

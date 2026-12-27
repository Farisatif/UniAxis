-- إدارة الشعب — ترحيل 18: القاعة والموعد ونوع الشعبة والدكتور المكلف.
-- آمن لإعادة التشغيل (كل الإضافات مشروطة).
ALTER TABLE public.course_sections
  ADD COLUMN IF NOT EXISTS room_id uuid,
  ADD COLUMN IF NOT EXISTS schedule_day text,
  ADD COLUMN IF NOT EXISTS start_time text,
  ADD COLUMN IF NOT EXISTS end_time text,
  ADD COLUMN IF NOT EXISTS section_type text NOT NULL DEFAULT 'theoretical',
  ADD COLUMN IF NOT EXISTS doctor_id uuid REFERENCES public.users(id);
CREATE INDEX IF NOT EXISTS idx_course_sections_room_day
  ON public.course_sections (room_id, schedule_day);
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'course_sections_section_type_check'
  ) THEN
    ALTER TABLE public.course_sections
      ADD CONSTRAINT course_sections_section_type_check
      CHECK (section_type IN ('theoretical', 'practical', 'lab'));
  END IF;
END $$;

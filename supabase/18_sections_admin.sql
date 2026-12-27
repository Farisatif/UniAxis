-- إدارة الشعب — ترحيل 18: القاعة والموعد. آمن لإعادة التشغيل.
ALTER TABLE public.course_sections
  ADD COLUMN IF NOT EXISTS room_id uuid,
  ADD COLUMN IF NOT EXISTS schedule_day text,
  ADD COLUMN IF NOT EXISTS start_time text,
  ADD COLUMN IF NOT EXISTS end_time text;
CREATE INDEX IF NOT EXISTS idx_course_sections_room_day
  ON public.course_sections (room_id, schedule_day);

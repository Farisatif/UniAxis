-- إنشاء جلسات التحضير — ترحيل 23: منشئ الجلسة ونافذتها ومن أغلقها،
-- ومنع جلستين مفتوحتين لنفس المحاضرة.
-- آمن لإعادة التشغيل.
ALTER TABLE public.attendance_sessions ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.attendance_sessions ADD COLUMN IF NOT EXISTS window_start timestamptz;
ALTER TABLE public.attendance_sessions ADD COLUMN IF NOT EXISTS window_end timestamptz;
ALTER TABLE public.attendance_sessions ADD COLUMN IF NOT EXISTS closed_by uuid;
ALTER TABLE public.attendance_sessions ADD COLUMN IF NOT EXISTS close_reason text;
CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_sessions_one_open_per_lecture
  ON public.attendance_sessions (lecture_id) WHERE status = 'open';

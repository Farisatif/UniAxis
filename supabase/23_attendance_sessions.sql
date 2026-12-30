CREATE TABLE IF NOT EXISTS public.attendance_sessions (
  id uuid PRIMARY KEY,
  lecture_id uuid NOT NULL REFERENCES public.lectures(id),
  section_id uuid NOT NULL,
  room_id uuid REFERENCES public.rooms(id),
  instructor_id uuid,
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'open', 'closed', 'cancelled')),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'auto')),
  opened_at timestamptz,
  opened_by uuid,
  closed_at timestamptz,
  closed_by uuid,
  cancelled_at timestamptz,
  cancelled_by uuid,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_sessions_lecture_unique
  ON public.attendance_sessions (lecture_id) WHERE status <> 'cancelled';

CREATE INDEX IF NOT EXISTS idx_attendance_sessions_section_status
  ON public.attendance_sessions (section_id, status);

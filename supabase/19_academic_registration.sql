-- إدارة التسجيل الأكاديمي — ترحيل 19: فترات التسجيل وقائمة الانتظار.
-- آمن لإعادة التشغيل (كل الإضافات مشروطة).
CREATE TABLE IF NOT EXISTS public.registration_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_id uuid NOT NULL REFERENCES public.academic_terms(id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  add_drop_starts_at timestamptz,
  add_drop_ends_at timestamptz,
  is_open boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT registration_periods_window_check CHECK (ends_at > starts_at),
  CONSTRAINT registration_periods_add_drop_check
    CHECK (add_drop_ends_at IS NULL OR add_drop_starts_at IS NULL
           OR add_drop_ends_at > add_drop_starts_at)
);
CREATE INDEX IF NOT EXISTS idx_registration_periods_term
  ON public.registration_periods (term_id);

CREATE TABLE IF NOT EXISTS public.registration_waitlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id),
  section_id uuid NOT NULL REFERENCES public.course_sections(id),
  status text NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'promoted', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_registration_waitlist_active_unique
  ON public.registration_waitlist (student_id, section_id)
  WHERE status = 'waiting';

-- UniAxis — إدارة الاعتراضات (مهمة Zeref، 2 يناير 2027)
-- اعتراضات الطلاب على سجلات تخصهم خلال فترة مضبوطة، بدراسة
-- جهة محايدة غير منشئ السجل، وقرار نهائي موثق، وطلبات تصحيح
-- تُنفَّذ عبر الخدمة المالكة للسجل فقط. آمن لإعادة التشغيل.
-- RLS مفعّل بلا سياسات عامة؛ الوصول عبر API الخادم بمفتاح الخدمة.

CREATE TABLE IF NOT EXISTS public.objection_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle text NOT NULL,
  opens_at timestamptz NOT NULL,
  closes_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT objection_periods_range_check CHECK (closes_at > opens_at)
);

CREATE TABLE IF NOT EXISTS public.objections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  record_type text NOT NULL,
  record_id uuid NOT NULL,
  record_creator_id uuid,
  reason text NOT NULL,
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  period_id uuid REFERENCES public.objection_periods(id),
  status text NOT NULL DEFAULT 'under_review'
    CHECK (status IN ('under_review','accepted','rejected','withdrawn')),
  reviewer_id uuid,
  decision_reason text,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT objections_decision_reason_check
    CHECK (status NOT IN ('accepted','rejected')
      OR (decision_reason IS NOT NULL AND btrim(decision_reason) <> ''))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_objections_one_open_per_record
  ON public.objections (student_id, record_type, record_id)
  WHERE status = 'under_review';

CREATE INDEX IF NOT EXISTS idx_objections_student
  ON public.objections (student_id, created_at);
CREATE INDEX IF NOT EXISTS idx_objections_reviewer_status
  ON public.objections (reviewer_id, status);

CREATE TABLE IF NOT EXISTS public.objection_correction_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  objection_id uuid NOT NULL REFERENCES public.objections(id) ON DELETE CASCADE,
  record_type text NOT NULL,
  record_id uuid NOT NULL,
  requested_by uuid,
  justification text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','applied','rejected')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_objection_corrections_objection
  ON public.objection_correction_requests (objection_id);

ALTER TABLE public.objection_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.objections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.objection_correction_requests ENABLE ROW LEVEL SECURITY;

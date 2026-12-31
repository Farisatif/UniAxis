-- UniAxis — واجهة الطلبات (مهمة Zeref «الطلبات»، 1 يناير 2027)
-- جدول طلبات موحد (إعذار غياب/تأجيل/مراجعة/شهادات) برقم متابعة فريد
-- ومسودات واستكمال بعد الإعادة، وجدول أحداث للخط الزمني بالقرارات
-- والفاعلين. الرفض بلا تعليل مستحيل بقيد قاعدة بيانات. RLS مفعّل بلا
-- سياسات عامة؛ الوصول عبر API الخادم بمفتاح الخدمة وعزل الأقسام.
-- شُغّل حيًا في Supabase الفريق في 2027-01-01 مع إثبات CRUD موثق في
-- docs/REQUESTS_SERVICE.md. لا تعديل على أنواع/تسلسل خدمة قائمة.

CREATE TABLE IF NOT EXISTS public.requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tracking_number text NOT NULL UNIQUE,
  requester_id uuid NOT NULL,
  department_id uuid,
  type_code text NOT NULL CHECK (type_code IN ('absence_excuse','deferral','review','certificate')),
  fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','under_review','returned','approved','rejected','withdrawn')),
  current_level integer NOT NULL DEFAULT 1 CHECK (current_level >= 1),
  decision_reason text,
  submitted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT requests_rejection_reason_check
    CHECK (status <> 'rejected' OR (decision_reason IS NOT NULL AND btrim(decision_reason) <> ''))
);

CREATE TABLE IF NOT EXISTS public.request_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.requests(id) ON DELETE CASCADE,
  event text NOT NULL,
  status text NOT NULL,
  actor_id uuid,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_requests_requester ON public.requests (requester_id);
CREATE INDEX IF NOT EXISTS idx_requests_department_status ON public.requests (department_id, status);
CREATE INDEX IF NOT EXISTS idx_request_events_request ON public.request_events (request_id, created_at);

ALTER TABLE public.requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.request_events ENABLE ROW LEVEL SECURITY;

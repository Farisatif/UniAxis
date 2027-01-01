-- UniAxis — ربط الطلاب بالمقررات (مهمة Zeref «ربط الطلاب
-- بالمقررات»، 2 يناير 2027)
-- الربط نفسه في student_enrollments القائم؛ الجديد سجل عمليات
-- الربط (جماعي/استيراد/يدوي) وبنودها لتمكين التراجع عن عملية
-- جماعية كاملة وتقارير العمليات لكل دفعة/فصل، مع سبب إلغاء
-- وفاعله. RLS مفعّل بلا سياسات عامة؛ الوصول عبر API الخادم
-- بمفتاح الخدمة وعزل الأقسام.
-- شُغّل حيًا في Supabase الفريق في 2 يناير 2027 وإثباته التجريبي
-- موثق في docs/STUDENT_COURSE_LINKING.md (تسجيلات 76→77→76).

CREATE TABLE IF NOT EXISTS public.linking_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('batch','import','manual')),
  department_id uuid,
  academic_level integer,
  term_id text,
  status text NOT NULL DEFAULT 'executed'
    CHECK (status IN ('executed','rolled_back')),
  links_count integer NOT NULL DEFAULT 0 CHECK (links_count >= 0),
  excluded_count integer NOT NULL DEFAULT 0 CHECK (excluded_count >= 0),
  excluded jsonb NOT NULL DEFAULT '[]'::jsonb,
  actor_id uuid,
  rollback_reason text,
  rolled_back_by uuid,
  rolled_back_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT linking_rollback_reason_check
    CHECK (status <> 'rolled_back' OR (rollback_reason IS NOT NULL AND btrim(rollback_reason) <> ''))
);

CREATE TABLE IF NOT EXISTS public.linking_operation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operation_id uuid NOT NULL REFERENCES public.linking_operations(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL,
  student_id uuid NOT NULL,
  course_id uuid NOT NULL,
  section_id uuid NOT NULL,
  override_reason text,
  cancelled_reason text,
  cancelled_by uuid,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (operation_id, enrollment_id)
);

CREATE INDEX IF NOT EXISTS idx_linking_operations_department
  ON public.linking_operations (department_id, academic_level, created_at);
CREATE INDEX IF NOT EXISTS idx_linking_items_operation
  ON public.linking_operation_items (operation_id);

ALTER TABLE public.linking_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.linking_operation_items ENABLE ROW LEVEL SECURITY;

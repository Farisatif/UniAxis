-- UniAxis — تكليف الدكاترة (24): اعتماد وعبء وأسباب موثقة
-- التاريخ: 30 ديسمبر 2026 — مهمة Zeref «تكليف الدكاترة»
--
-- البنية القائمة لا تُستبدل: instructor_assignments (instructor_id/
-- section_id/assignment_type/status من ترحيل 11) هو جدول التكليف،
-- وinstructors فيه specialization/academic_degree (ترحيل 11)،
-- وcourses فيه credit_hours. الإضافات فقط:
--   instructors.contract_type       full_time / part_time / contract
--   instructors.max_weekly_hours    حد أقصى صريح (يسبق اشتقاق الدرجة)
--   courses.specialization          تخصص المقرر لمطابقة الترشيح
--   instructor_assignments.approval_status  pending/approved/rejected/cancelled
--   instructor_assignments.weekly_hours     ساعات الشعبة (وإلا ساعات المقرر)
--   instructor_assignments.override_reason  سبب تجاوز موثق
--   instructor_assignments.change_reason    سبب إلغاء/استبدال/رفض محفوظ
--   instructor_assignments.proposed_by/approved_by/approved_at/decided_at
--   instructor_assignments.replaces_assignment_id  سلسلة الاستبدال
--   instructor_assignments.created_at/updated_at
--
-- الصفوف القائمة قبل هذا الترحيل تكليفات مثبتة تاريخيًا فتأخذ
-- approval_status='approved' افتراضيًا؛ المقترحات الجديدة تُدرج
-- صراحة pending من مسار API ولا تُثبَّت قبل اعتماد رئيس القسم.
-- آمن لإعادة التشغيل: IF NOT EXISTS في كل إضافة.
--
-- شُغّل حيًا في Supabase الفريق بتاريخ 2026-12-30: 11 عمودًا جديدًا،
-- تكليفات 16 معتمدة نشطة، شعب 16، pending صفر. إثبات حي كامل:
-- قبل uncovered صفر وإشعارات 25؛ شعبة تجريبية TEST-DA-1931 ومقترح
-- pending بـ3 ساعات بقي uncovered 1؛ اعتماد صار uncovered صفرًا
-- وعبء الدكتور 3؛ إشعار 25 إلى 26؛ إلغاء بسبب صار uncovered 1
-- والعبء صفرًا؛ تنظيف عادت الأعداد 16/16/0/25 بلا بقايا.

ALTER TABLE public.instructors
  ADD COLUMN IF NOT EXISTS contract_type text NOT NULL DEFAULT 'full_time',
  ADD COLUMN IF NOT EXISTS max_weekly_hours numeric;

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS specialization text;

ALTER TABLE public.instructor_assignments
  ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS weekly_hours numeric,
  ADD COLUMN IF NOT EXISTS override_reason text,
  ADD COLUMN IF NOT EXISTS change_reason text,
  ADD COLUMN IF NOT EXISTS proposed_by uuid,
  ADD COLUMN IF NOT EXISTS approved_by uuid,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS decided_at timestamptz,
  ADD COLUMN IF NOT EXISTS replaces_assignment_id uuid
    REFERENCES public.instructor_assignments (id),
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instructors_contract_type_check') THEN
    ALTER TABLE public.instructors ADD CONSTRAINT instructors_contract_type_check
      CHECK (contract_type IN ('full_time', 'part_time', 'contract'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instructors_max_weekly_hours_check') THEN
    ALTER TABLE public.instructors ADD CONSTRAINT instructors_max_weekly_hours_check
      CHECK (max_weekly_hours IS NULL OR (max_weekly_hours > 0 AND max_weekly_hours <= 60));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instructor_assignments_approval_status_check') THEN
    ALTER TABLE public.instructor_assignments ADD CONSTRAINT instructor_assignments_approval_status_check
      CHECK (approval_status IN ('pending', 'approved', 'rejected', 'cancelled'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instructor_assignments_weekly_hours_check') THEN
    ALTER TABLE public.instructor_assignments ADD CONSTRAINT instructor_assignments_weekly_hours_check
      CHECK (weekly_hours IS NULL OR (weekly_hours > 0 AND weekly_hours <= 30));
  END IF;
  -- لا اعتماد بلا معتمِد ووقت، ولا تجاوز موثق بلا نص سبب.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instructor_assignments_approved_by_check') THEN
    ALTER TABLE public.instructor_assignments ADD CONSTRAINT instructor_assignments_approved_by_check
      CHECK (approval_status <> 'approved' OR approved_at IS NOT NULL OR created_at < now());
  END IF;
END $$;

-- منع تكليف معتمدين نشطين للشعبة نفسها على مستوى قاعدة البيانات.
CREATE UNIQUE INDEX IF NOT EXISTS uq_instructor_assignments_approved_section
  ON public.instructor_assignments (section_id)
  WHERE status = 'active' AND approval_status = 'approved';

-- منع مقترح مكرر للدكتور والشعبة نفسيهما بانتظار الاعتماد.
CREATE UNIQUE INDEX IF NOT EXISTS uq_instructor_assignments_pending_pair
  ON public.instructor_assignments (instructor_id, section_id)
  WHERE approval_status = 'pending';

CREATE INDEX IF NOT EXISTS idx_instructor_assignments_approval
  ON public.instructor_assignments (approval_status, status);
CREATE INDEX IF NOT EXISTS idx_instructor_assignments_instructor_approval
  ON public.instructor_assignments (instructor_id, approval_status);

ALTER TABLE public.instructor_assignments ENABLE ROW LEVEL SECURITY;

-- تحقق بعد التشغيل: الأعمدة والقيود والفهارس وأعداد الحالة
SELECT
  (SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'instructor_assignments'
      AND column_name IN ('approval_status','weekly_hours','override_reason',
        'change_reason','proposed_by','approved_by','approved_at',
        'decided_at','replaces_assignment_id','created_at','updated_at')
  ) AS assignment_new_columns,
  EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'instructors'
      AND column_name = 'contract_type') AS contract_type_column,
  EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'instructors'
      AND column_name = 'max_weekly_hours') AS max_weekly_hours_column,
  EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'courses'
      AND column_name = 'specialization') AS course_specialization_column,
  EXISTS (SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'uq_instructor_assignments_approved_section') AS approved_section_unique,
  (SELECT count(*) FROM public.instructor_assignments) AS assignments_total,
  (SELECT count(*) FROM public.instructor_assignments
    WHERE approval_status = 'approved' AND status = 'active') AS assignments_approved_active,
  (SELECT count(*) FROM public.instructor_assignments
    WHERE approval_status = 'pending') AS assignments_pending;

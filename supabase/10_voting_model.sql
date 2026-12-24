-- UniAxis — خدمات التصويت: نموذج قاعدة بيانات حقيقي
-- مهمة Zeref «خدمات التصويت» — 23 ديسمبر 2026 (حصة عبدالرحمن الوصابي)
-- الهدف: تصويتات رسمية (انتخاب ممثلي الطلاب / استفتاءات إدارية / جداول
-- اختبارات)، مؤهلون ومرشحون/خيارات، إدلاء بسرية تامة ومنع تكرار، فرز
-- وإعلان بشفافية قابلة للتدقيق. (النص الحي الكامل أُعيد جلبه 23 ديسمبر عصرًا.)
-- مرجع SRS: §1.4.5؛ §3.7.2 FR-084..FR-095؛ BR-006/007/008.
--
-- السرية بنيويًا: voting_participation (من صوّت) منفصل تمامًا عن
-- voting_ballots (ماذا اختار) — لا عمود هوية في ورقة الاقتراع ولا توقيت
-- دقيق فيها، فلا رابط ولا مطابقة زمنية بين الناخب واختياره.
-- قابل لإعادة التشغيل بأمان (IF NOT EXISTS).
-- حدّ صريح: هذا SQL جاهز للتشغيل، لم يُشغَّل حيًا على قاعدة الفريق بعد.

BEGIN;

-- 1) التصويتات
CREATE TABLE IF NOT EXISTS public.voting_polls (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title         text NOT NULL CHECK (btrim(title) <> ''),
  description   text NOT NULL DEFAULT '',
  poll_type     text NOT NULL CHECK (poll_type IN
                  ('election','referendum','exam_schedule','survey')),
  choice_type   text NOT NULL DEFAULT 'single' CHECK (choice_type IN
                  ('single','multiple')),  -- 3.1 اختيار واحد أو متعدد
  eligibility_scope text NOT NULL DEFAULT 'all_students' CHECK
                  (eligibility_scope IN
                  ('department_students','all_students','faculty')),
  department_id text,  -- مطلوب لنطاق طلاب قسم معين (3.1)
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN
                  ('draft','open','closed','results_announced','cancelled')),
  cancelled_at  timestamptz,
  cancel_reason text,  -- إلغاء بسبب موثق (3.2)
  CHECK (eligibility_scope <> 'department_students'
         OR (department_id IS NOT NULL AND btrim(department_id) <> '')),
  CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)),
  CHECK (status <> 'cancelled'
         OR (cancel_reason IS NOT NULL AND btrim(cancel_reason) <> '')),
  starts_at     timestamptz NOT NULL,          -- FR-085
  ends_at       timestamptz NOT NULL,          -- FR-085
  created_by    text NOT NULL,                 -- FR-092 الجهة المنشئة
  created_at    timestamptz NOT NULL DEFAULT now(),
  opened_at     timestamptz,                   -- FR-092 وقت الفتح
  closed_at     timestamptz,                   -- FR-092 وقت الإغلاق
  approved_by   text,                          -- BR-008 / FR-093
  approved_at   timestamptz,
  approval_note text,
  CHECK (ends_at > starts_at),
  CHECK ((approved_by IS NULL) = (approved_at IS NULL))
);

-- 2) الخيارات / المرشحون
CREATE TABLE IF NOT EXISTS public.voting_options (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id  uuid NOT NULL REFERENCES public.voting_polls(id) ON DELETE CASCADE,
  label    text NOT NULL CHECK (btrim(label) <> ''),
  person_id text,  -- إن كان المرشح شخصًا (تُتحقق أهليته في الخدمة، 3.1)
  position int  NOT NULL DEFAULT 0,
  UNIQUE (poll_id, label)
);
CREATE INDEX IF NOT EXISTS voting_options_poll_idx
  ON public.voting_options (poll_id, position);

-- 3) المؤهلون للتصويت (FR-086)
CREATE TABLE IF NOT EXISTS public.voting_eligible_voters (
  poll_id  uuid NOT NULL REFERENCES public.voting_polls(id) ON DELETE CASCADE,
  voter_id text NOT NULL,  -- هوية الطالب/المستخدم المعتمدة (FR-087)
  PRIMARY KEY (poll_id, voter_id)
);

-- 4) سجل المشاركة: من صوّت ومتى — بلا أي إشارة إلى الاختيار.
--    قيد الفرادة يمنع التكرار على مستوى قاعدة البيانات (FR-088 / BR-006).
CREATE TABLE IF NOT EXISTS public.voting_participation (
  poll_id  uuid NOT NULL REFERENCES public.voting_polls(id) ON DELETE CASCADE,
  voter_id text NOT NULL,
  cast_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, voter_id)
);

-- 5) أوراق الاقتراع: ماذا اختير فقط — بلا هوية وبلا توقيت دقيق (سرية تامة).
CREATE TABLE IF NOT EXISTS public.voting_ballots (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id   uuid NOT NULL REFERENCES public.voting_polls(id) ON DELETE CASCADE,
  option_id uuid NOT NULL REFERENCES public.voting_options(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS voting_ballots_poll_option_idx
  ON public.voting_ballots (poll_id, option_id);

-- 6) سجل تدقيق دورة الحياة والاعتماد (FR-092/093) — لا أصوات أفراد.
CREATE TABLE IF NOT EXISTS public.voting_audit_log (
  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  poll_id  uuid NOT NULL REFERENCES public.voting_polls(id) ON DELETE CASCADE,
  event    text NOT NULL CHECK (event IN
             ('created','definition_updated','opened','closed','cancelled','result_approved')),
  actor    text NOT NULL,
  detail   text,
  at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS voting_audit_poll_idx
  ON public.voting_audit_log (poll_id, at);

-- 7) إخطارات المؤهلين (FR-094): تصويت جديد / انتهاء / نتيجة معتمدة.
CREATE TABLE IF NOT EXISTS public.voting_notifications (
  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  poll_id  uuid NOT NULL REFERENCES public.voting_polls(id) ON DELETE CASCADE,
  voter_id text NOT NULL,
  kind     text NOT NULL CHECK (kind IN
             ('new_poll','poll_ended','result_approved')),
  at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (poll_id, voter_id, kind)
);

-- 8) إدلاء ذري واحد: يتحقق من الفتح والفترة (FR-089/BR-007) والأهلية
--    (FR-086)، ثم يسجل المشاركة والورقة منفصلتين في معاملة واحدة.
--    تكرار الإدلاء يفشل بقيد فرادة المشاركة (FR-088/BR-006).
CREATE OR REPLACE FUNCTION public.cast_vote(
  p_poll_id uuid, p_voter_id text, p_option_ids uuid[])
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE v_poll public.voting_polls%ROWTYPE;
BEGIN
  SELECT * INTO v_poll FROM public.voting_polls
   WHERE id = p_poll_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'التصويت غير موجود'; END IF;
  IF v_poll.status <> 'open' THEN
    RAISE EXCEPTION 'التصويت ليس مفتوحًا'; END IF;
  IF now() < v_poll.starts_at THEN
    RAISE EXCEPTION 'لم يبدأ التصويت بعد'; END IF;
  IF now() > v_poll.ends_at THEN
    RAISE EXCEPTION 'انتهت مهلة التصويت'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.voting_eligible_voters
                  WHERE poll_id = p_poll_id AND voter_id = p_voter_id) THEN
    RAISE EXCEPTION 'غير مؤهل للتصويت في هذا التصويت'; END IF;
  IF p_option_ids IS NULL OR array_length(p_option_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'يلزم اختيار خيار واحد على الأقل'; END IF;
  IF v_poll.choice_type = 'single' AND array_length(p_option_ids, 1) <> 1 THEN
    RAISE EXCEPTION 'هذا تصويت اختيار واحد؛ اختر خيارًا واحدًا فقط'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_option_ids) AS chosen(id)
              WHERE NOT EXISTS (SELECT 1 FROM public.voting_options o
                                 WHERE o.id = chosen.id AND o.poll_id = p_poll_id)) THEN
    RAISE EXCEPTION 'الخيار المحدد غير موجود في هذا التصويت'; END IF;
  BEGIN
    INSERT INTO public.voting_participation (poll_id, voter_id)
    VALUES (p_poll_id, p_voter_id);
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'لقد صوّتَّ مسبقًا؛ صوت واحد كحد أقصى';
  END;
  INSERT INTO public.voting_ballots (poll_id, option_id)
  SELECT p_poll_id, chosen.id FROM unnest(p_option_ids) AS chosen(id);
  RETURN true;
END $$;

-- 9) فرز شفاف قابل للتدقيق (FR-090): مجاميع لكل خيار وعدد مشاركين،
--    دون أي كشف لصوت فرد.
CREATE OR REPLACE VIEW public.voting_results AS
SELECT p.id AS poll_id, p.title, p.status,
       (p.approved_at IS NOT NULL) AS final,          -- BR-008
       p.approved_by, p.approved_at,
       (SELECT count(*) FROM public.voting_eligible_voters e
         WHERE e.poll_id = p.id) AS eligible_count,
       (SELECT count(*) FROM public.voting_participation pa
         WHERE pa.poll_id = p.id) AS participants_count,
       o.id AS option_id, o.label,
       count(b.id) AS votes
  FROM public.voting_polls p
  JOIN public.voting_options o ON o.poll_id = p.id
  LEFT JOIN public.voting_ballots b ON b.option_id = o.id
 GROUP BY p.id, p.title, p.status, p.approved_by,
          p.approved_at, o.id, o.label, o.position
 ORDER BY p.id, o.position;

-- 10) حماية: RLS مفعّل بلا سياسات عامة — الوصول عبر الخادم فقط،
--     فلا تُقرأ المشاركة ولا الأوراق من واجهة عامة (FR-087 حماية البيانات).
ALTER TABLE public.voting_polls            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voting_options          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voting_eligible_voters  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voting_participation    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voting_ballots          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voting_audit_log        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voting_notifications    ENABLE ROW LEVEL SECURITY;

COMMIT;

-- تحقق بعد التشغيل:
-- SELECT poll_id, label, votes, participants_count, final
--   FROM public.voting_results;
-- تحقق السرية (المتوقع: لا عمود هوية في الأوراق):
-- SELECT column_name FROM information_schema.columns
--  WHERE table_name = 'voting_ballots';

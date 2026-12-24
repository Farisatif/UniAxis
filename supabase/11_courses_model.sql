-- UniAxis — نموذج إدارة المقررات (مهمة Zeref «المقررات»، 23 ديسمبر 2026)
-- يبني على جدول public.courses القائم: أعمدة إن غابت + قيود تفرّد
-- الرمز داخل القسم + صحة الساعات/المستوى/الفصل + متطلب سابق من
-- القسم نفسه فقط (محفّز). لا حذف نهائي: الحالة active/suspended.
-- لم يُشغَّل حيًا بعد — دين موثق عند تجهيز البيئة (انظر ملف الأدلة).
-- آمن لإعادة التشغيل (idempotent).

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS department_id uuid,
  ADD COLUMN IF NOT EXISTS credit_hours integer,
  ADD COLUMN IF NOT EXISTS level integer,
  ADD COLUMN IF NOT EXISTS semester integer,
  ADD COLUMN IF NOT EXISTS description text DEFAULT '',
  ADD COLUMN IF NOT EXISTS prerequisite_id uuid,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

-- تفرّد الرمز داخل القسم فقط (الرمز نفسه مسموح في قسم آخر).
CREATE UNIQUE INDEX IF NOT EXISTS uq_courses_department_code
  ON public.courses (department_id, upper(code))
  WHERE code IS NOT NULL AND department_id IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_courses_credit_hours') THEN
    ALTER TABLE public.courses ADD CONSTRAINT ck_courses_credit_hours
      CHECK (credit_hours IS NULL OR credit_hours BETWEEN 1 AND 6);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_courses_level') THEN
    ALTER TABLE public.courses ADD CONSTRAINT ck_courses_level
      CHECK (level IS NULL OR level BETWEEN 1 AND 4);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_courses_semester') THEN
    ALTER TABLE public.courses ADD CONSTRAINT ck_courses_semester
      CHECK (semester IS NULL OR semester IN (1, 2));
  END IF;
  -- قيد الحالة يُضاف فقط إن لم توجد قيم قائمة خارج active/suspended؛
  -- وإلا يُبلَّغ عنها بدل إفشال الملف كله (تُصحَّح القيم ثم يُعاد التشغيل).
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_courses_status') THEN
    IF EXISTS (SELECT 1 FROM public.courses WHERE status NOT IN ('active', 'suspended')) THEN
      RAISE NOTICE 'ck_courses_status لم يُضف: توجد قيم حالة قائمة خارج active/suspended';
    ELSE
      ALTER TABLE public.courses ADD CONSTRAINT ck_courses_status
        CHECK (status IN ('active', 'suspended'));
    END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_courses_prerequisite_not_self') THEN
    ALTER TABLE public.courses ADD CONSTRAINT ck_courses_prerequisite_not_self
      CHECK (prerequisite_id IS NULL OR prerequisite_id <> id);
  END IF;
END $$;

-- المتطلب السابق من مقررات القسم نفسه فقط.
CREATE OR REPLACE FUNCTION public.assert_course_prerequisite_same_department()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  prerequisite_department uuid;
BEGIN
  IF NEW.prerequisite_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT department_id INTO prerequisite_department
    FROM public.courses WHERE id = NEW.prerequisite_id;
  IF prerequisite_department IS NULL THEN
    RAISE EXCEPTION 'المتطلب السابق غير موجود' USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF prerequisite_department IS DISTINCT FROM NEW.department_id THEN
    RAISE EXCEPTION 'المتطلب السابق يجب أن يكون من مقررات القسم نفسه'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_courses_prerequisite_same_department ON public.courses;
CREATE TRIGGER trg_courses_prerequisite_same_department
  BEFORE INSERT OR UPDATE OF prerequisite_id, department_id ON public.courses
  FOR EACH ROW
  EXECUTE FUNCTION public.assert_course_prerequisite_same_department();

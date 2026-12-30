ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS building text,
  ADD COLUMN IF NOT EXISTS floor integer,
  ADD COLUMN IF NOT EXISTS equipment text;

-- توحيد نوع equipment مع القاعدة الحية: العمود في بيئة
-- الفريق من نوع text، والخدمة ترسله نصًا. هذا التحويل
-- الصريح يعيده إلى text إن كان jsonb في بيئة أخرى،
-- ويعمل كما هو إن كان text أصلًا (قابل لإعادة التشغيل).
ALTER TABLE public.rooms
  ALTER COLUMN equipment DROP NOT NULL,
  ALTER COLUMN equipment DROP DEFAULT;

ALTER TABLE public.rooms
  ALTER COLUMN equipment TYPE text USING (
    CASE
      WHEN equipment IS NULL THEN NULL
      WHEN btrim(equipment::text) IN ('', 'null', '[]') THEN NULL
      ELSE equipment::text
    END
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_rooms_code_unique
  ON public.rooms (code) WHERE code IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.room_unavailability (
  id uuid PRIMARY KEY,
  room_id uuid NOT NULL REFERENCES public.rooms(id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  reason text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT room_unavailability_range_check CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_room_unavailability_room_time
  ON public.room_unavailability (room_id, starts_at, ends_at);

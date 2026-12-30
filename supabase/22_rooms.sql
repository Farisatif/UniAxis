-- خدمات القاعات والمعامل — ترحيل 22: المبنى والتجهيزات وفرادة الرمز داخل المبنى.
-- آمن لإعادة التشغيل.
ALTER TABLE public.rooms ADD COLUMN IF NOT EXISTS building text;
ALTER TABLE public.rooms ADD COLUMN IF NOT EXISTS equipment text;
CREATE UNIQUE INDEX IF NOT EXISTS idx_rooms_building_code_unique
  ON public.rooms (building, code) WHERE building IS NOT NULL;

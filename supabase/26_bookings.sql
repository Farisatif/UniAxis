-- خدمات الحجوزات — ترحيل 26: غرض الحجز وجهته ومسؤول
-- التواصل وسبب الإلغاء ومنفّذه. آمن لإعادة التشغيل.
ALTER TABLE public.room_bookings ADD COLUMN IF NOT EXISTS purpose text;
ALTER TABLE public.room_bookings ADD COLUMN IF NOT EXISTS requesting_party text;
ALTER TABLE public.room_bookings ADD COLUMN IF NOT EXISTS contact_person text;
ALTER TABLE public.room_bookings ADD COLUMN IF NOT EXISTS cancel_reason text;
ALTER TABLE public.room_bookings ADD COLUMN IF NOT EXISTS cancelled_by uuid;

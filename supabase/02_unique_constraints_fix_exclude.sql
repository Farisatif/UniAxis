-- UniAxis — Task 04 — إصلاح قيد استبعاد تداخل الحجوزات (ملف إصلاح لمرة واحدة)
-- السبب: قيد ex_room_bookings_no_overlap الموجود في قاعدة البيانات لا يرفض الحجز المتداخل
--   (اختبار T6 فشل مرتين: الحجز المتداخل قُبل بدل رفضه)، رغم أن سكربت الفرض 00_all.sql صحيح
--   (المعامل &&). القيد الحي تعريفه مقطوع في لقطات الاستخراج ولم يُتحقق من معامله، أو مؤشره غير سارٍ.
-- الإصلاح: حذف القيد الحالي وإعادة إنشائه بالتعريف الصحيح الموثّق (نفس القاعدة SRS §5.3.4
--   وقرار المدير 9 ديسمبر 2026). لا يمسّ أي بيانات: جدول room_bookings فارغ من بيانات حقيقية
--   (الفحص الأولي 0)، وصفوف اختبار T6 تُحذف داخل سكربت الاختبار نفسه.
-- يُنفَّذ مرة واحدة في SQL Editor بمشروع Supabase UniAxis، ثم يُعاد اختبار T6 (الجزء د)
--   المتوقع بعده: 3 PASS / 0 FAIL + 1 NOTE.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE public.room_bookings DROP CONSTRAINT IF EXISTS ex_room_bookings_no_overlap;

ALTER TABLE public.room_bookings
    ADD CONSTRAINT ex_room_bookings_no_overlap
    EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, ends_at) WITH &&);

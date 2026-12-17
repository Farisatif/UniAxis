-- ============================================================
-- UniAxis — إعدادات النظام الافتراضية
-- الملف: supabase/07_system_settings.sql
-- المصدر الحاكم: SRS (نوفمبر 2026) + قاموس الخصائص + قرارات المدير
-- توضيح المدير (17 ديسمبر 2026): لا تُدخل أي قيمة مؤسسية من عندك؛ جهّز بنية
--   السكربت وجدول الإعدادات كاملين، واترك مواضع القيم المنتظرة موسومة
--   «بانتظار اعتماد فارس» مع رقم السؤال.
-- ------------------------------------------------------------
-- ما يُدخله هذا السكربت عند تشغيله الآن: 3 صفوف فقط — قيم الدخول المعتمدة
--   من قرار المدير في مهمة تسجيل الدخول (10 ديسمبر 2026):
--   5 محاولات فاشلة، إيقاف 15 دقيقة، صلاحية الرمز 60 دقيقة.
-- ما لا يُدخله: القيم المؤسسية الثماني (A1–A3، B1–B3، D1، F1) — قوالب
--   معلّقة أدناه تُفعَّل بعد اعتماد فارس؛ ومجموعة صيغ التسمية بلا مفتاح بعد.
-- ------------------------------------------------------------
-- اتفاقية النطاق (مقترحة، بانتظار تأكيد فارس — السؤال 10 هنا، والسؤال 6 من
--   أسئلة سلامة البيانات): الصفوف العامة scope_type = 'system' وscope_id = NULL.
-- نمط المفاتيح (مقترح من مثال القاموس الوحيد attendance.late_threshold):
--   النطاق.الاسم.
-- القيمة في setting_value مجرّدة JSON (عدد/نص/منطقي) حسب نوع الإعداد؛
--   والوصف والأثر ونوع القيمة وقواعد التحقق في جدول الإعدادات النهائي
--   (UniAxis_System_Settings_Table.md) لأن الجدول بلا عمود وصف.
-- إعادة التشغيل آمنة: كل إدخال محمي بـ WHERE NOT EXISTS على
--   (scope_type, setting_key) — لا يوجد قيد UNIQUE على setting_key.
-- التشغيل: الصق الملف كاملاً في محرر SQL في Supabase ثم شغّله مرة واحدة.
-- التحقق بعد التشغيل:
--   SELECT setting_key, setting_value FROM public.system_settings
--   ORDER BY setting_key;
--   يسرد كل صفوف الجدول؛ ويجب أن تظهر فيه صفوف الدخول الثلاث بقيم 5 و15 و60.
--   (وجد التشغيل الحي في 17 ديسمبر 2026 أن الجدول يحوي 5 صفوف موجودة مسبقاً
--   إضافة إلى الثلاثة — المجموع 8.)
-- ============================================================

-- ---------- الجزء 1: القيم المعتمدة (تُدخل الآن) ----------

-- C1 — auth.max_login_attempts = 5
-- المصدر: قرار المدير في مهمة تسجيل الدخول (10 ديسمبر 2026).
INSERT INTO public.system_settings (id, scope_type, scope_id, setting_key, setting_value)
SELECT gen_random_uuid(), 'system', NULL, 'auth.max_login_attempts', '5'::jsonb
WHERE NOT EXISTS (
    SELECT 1 FROM public.system_settings
    WHERE setting_key = 'auth.max_login_attempts' AND scope_type = 'system'
);

-- C2 — auth.lockout_minutes = 15
-- المصدر: قرار المدير في مهمة تسجيل الدخول (10 ديسمبر 2026).
INSERT INTO public.system_settings (id, scope_type, scope_id, setting_key, setting_value)
SELECT gen_random_uuid(), 'system', NULL, 'auth.lockout_minutes', '15'::jsonb
WHERE NOT EXISTS (
    SELECT 1 FROM public.system_settings
    WHERE setting_key = 'auth.lockout_minutes' AND scope_type = 'system'
);

-- C3 — auth.session_validity_minutes = 60
-- المصدر: قرار المدير في مهمة تسجيل الدخول (10 ديسمبر 2026) — صلاحية الرمز ساعة.
INSERT INTO public.system_settings (id, scope_type, scope_id, setting_key, setting_value)
SELECT gen_random_uuid(), 'system', NULL, 'auth.session_validity_minutes', '60'::jsonb
WHERE NOT EXISTS (
    SELECT 1 FROM public.system_settings
    WHERE setting_key = 'auth.session_validity_minutes' AND scope_type = 'system'
);

-- ---------- الجزء 2: قوالب معلّقة — بانتظار اعتماد فارس ----------
-- (لا تُفعَّل إلا بعد رد فارس؛ كل قالب يحمل رقم سؤاله.)

-- A1 — attendance.warning_percentage — بانتظار اعتماد فارس — السؤال 1
-- المصدر: FR-141 + FR-039/040. القيمة: نسبة مئوية (0–100).
-- INSERT INTO public.system_settings (id, scope_type, scope_id, setting_key, setting_value)
-- SELECT gen_random_uuid(), 'system', NULL, 'attendance.warning_percentage', '<VALUE>'::jsonb
-- WHERE NOT EXISTS (
--     SELECT 1 FROM public.system_settings
--     WHERE setting_key = 'attendance.warning_percentage' AND scope_type = 'system'
-- );

-- A2 — attendance.deprivation_percentage — بانتظار اعتماد فارس — السؤال 2
-- المصدر: FR-141 + FR-039/040 + قاعدة عمل §3.4.3 (تبقى قابلة للتعديل).
-- القيمة: نسبة مئوية (0–100).
-- INSERT INTO public.system_settings (id, scope_type, scope_id, setting_key, setting_value)
-- SELECT gen_random_uuid(), 'system', NULL, 'attendance.deprivation_percentage', '<VALUE>'::jsonb
-- WHERE NOT EXISTS (
--     SELECT 1 FROM public.system_settings
--     WHERE setting_key = 'attendance.deprivation_percentage' AND scope_type = 'system'
-- );

-- A3 — attendance.late_threshold — بانتظار اعتماد فارس — السؤال 3
-- المصدر: FR-142 + §5.3.3 AttendancePolicy.late_threshold + مثال القاموس.
-- القيمة: عدد صحيح موجب (دقائق). مثال القاموس 15 توضيحي فقط، ليس قيمة معتمدة.
-- INSERT INTO public.system_settings (id, scope_type, scope_id, setting_key, setting_value)
-- SELECT gen_random_uuid(), 'system', NULL, 'attendance.late_threshold', '<VALUE>'::jsonb
-- WHERE NOT EXISTS (
--     SELECT 1 FROM public.system_settings
--     WHERE setting_key = 'attendance.late_threshold' AND scope_type = 'system'
-- );

-- B1 — poll.default_duration — بانتظار اعتماد فارس — السؤال 4
-- المصدر: FR-144. القيمة: عدد موجب (الوحدة تحدد بإجابة السؤال 4: أيام/ساعات).
-- INSERT INTO public.system_settings (id, scope_type, scope_id, setting_key, setting_value)
-- SELECT gen_random_uuid(), 'system', NULL, 'poll.default_duration', '<VALUE>'::jsonb
-- WHERE NOT EXISTS (
--     SELECT 1 FROM public.system_settings
--     WHERE setting_key = 'poll.default_duration' AND scope_type = 'system'
-- );

-- B2 — poll.default_opening — بانتظار اعتماد فارس — السؤال 5
-- المصدر: FR-085/092. القيمة وشكلها يحددان بإجابة السؤال 5 (مدة؟ قاعدة فتح؟).
-- INSERT INTO public.system_settings (id, scope_type, scope_id, setting_key, setting_value)
-- SELECT gen_random_uuid(), 'system', NULL, 'poll.default_opening', '<VALUE>'::jsonb
-- WHERE NOT EXISTS (
--     SELECT 1 FROM public.system_settings
--     WHERE setting_key = 'poll.default_opening' AND scope_type = 'system'
-- );

-- B3 — poll.alternative_schedules_count — بانتظار اعتماد فارس — السؤال 6
-- المصدر: FR-084 "جدولين أو ثلاثة". القيمة: 2 أو 3 فقط.
-- INSERT INTO public.system_settings (id, scope_type, scope_id, setting_key, setting_value)
-- SELECT gen_random_uuid(), 'system', NULL, 'poll.alternative_schedules_count', '<VALUE>'::jsonb
-- WHERE NOT EXISTS (
--     SELECT 1 FROM public.system_settings
--     WHERE setting_key = 'poll.alternative_schedules_count' AND scope_type = 'system'
-- );

-- D1 — academic.current_term — بانتظار اعتماد فارس — السؤال 8
-- المصدر: المهمة §3.1. شكل القيمة يحدد بإجابتي السؤالين 8 و13
--   (term_id يستلزم صف الفصل في academic_terms أولاً، أو نص الاسم/السنة).
-- INSERT INTO public.system_settings (id, scope_type, scope_id, setting_key, setting_value)
-- SELECT gen_random_uuid(), 'system', NULL, 'academic.current_term', '<VALUE>'::jsonb
-- WHERE NOT EXISTS (
--     SELECT 1 FROM public.system_settings
--     WHERE setting_key = 'academic.current_term' AND scope_type = 'system'
-- );

-- F1 — attendance.code_validity — بانتظار اعتماد فارس — السؤال 7
-- المصدر: FR-143. القيمة: عدد موجب (الوحدة تحدد بإجابة السؤال 7).
-- INSERT INTO public.system_settings (id, scope_type, scope_id, setting_key, setting_value)
-- SELECT gen_random_uuid(), 'system', NULL, 'attendance.code_validity', '<VALUE>'::jsonb
-- WHERE NOT EXISTS (
--     SELECT 1 FROM public.system_settings
--     WHERE setting_key = 'attendance.code_validity' AND scope_type = 'system'
-- );

-- ---------- الجزء 3: صيغ التسمية — بانتظار اعتماد فارس — السؤال 15 ----------
-- لا مفتاح بعد: الصيغ الداخلة في النطاق (رقم الطالب؟ رقم الموظف؟ رموز المقرر/
-- القسم/القاعة؟) وأنماطها بانتظار الاعتماد. تُضاف قوالبها هنا بعد الرد.

-- ---------- التحقق (شغّلها وحدها بعد السكربت) ----------
-- SELECT setting_key, setting_value FROM public.system_settings ORDER BY setting_key;
-- يسرد كل الصفوف؛ ويجب أن تظهر صفوف الدخول الثلاث بقيم 5 و15 و60.
-- SELECT count(*) FROM public.system_settings
-- WHERE setting_key IN ('auth.max_login_attempts', 'auth.lockout_minutes',
--                        'auth.session_validity_minutes');
-- المتوقع: 3.

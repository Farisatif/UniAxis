-- ============================================================
-- UniAxis — إدارة الجلسات: أعمدة دورة الحياة + توحيد مفاتيح المدد
-- الملف: supabase/09_session_management.sql
-- المصدر الحاكم: قرارات المدير في مهمة «إدارة الجلسات» (19 ديسمبر 2026)
-- ------------------------------------------------------------
-- ما يفعله هذا السكربت:
--   1. يضيف أعمدة دورة حياة الجلسة إلى user_sessions: تجزئة الرمز،
--      آخر نشاط، السقف المطلق، مدة الخمول المختومة، الحالة الصريحة
--      (نشطة/منتهية/مُبطلة)، ملخص الجهاز، مفتاح عدم تكرار الدخول،
--      وعدّاد التجديدات لنافذة الاشتباه.
--   2. قيد CHECK على الحالة + فهرسا حد التزامن وعدم التكرار.
--   3. يوحّد مفاتيح مدة الجلسة: يحذف auth.session_ttl_seconds
--      المزدوج، ويبقي auth.session_validity_minutes=60 مفتاحًا وحيدًا
--      للمدة القصوى، ويضيف auth.session_idle_minutes=30 (قرار 2).
-- إعادة التشغيل آمنة: كل عبارة محمية (IF NOT EXISTS / WHERE NOT EXISTS).
-- التشغيل: الصق الملف كاملاً في محرر SQL في Supabase ثم شغّله مرة واحدة.
-- التحقق بعد التشغيل:
--   SELECT column_name FROM information_schema.columns
--   WHERE table_name = 'user_sessions' ORDER BY column_name;
--   SELECT setting_key, setting_value FROM public.system_settings
--   WHERE setting_key LIKE 'auth.session%' ORDER BY setting_key;
--   (المتوقع: مفتاحان فقط — validity_minutes=60 وidle_minutes=30.)
-- ============================================================

-- ---------- 1. أعمدة دورة حياة الجلسة ----------
ALTER TABLE public.user_sessions
    ADD COLUMN IF NOT EXISTS token_hash text,
    ADD COLUMN IF NOT EXISTS last_activity_at timestamptz,
    ADD COLUMN IF NOT EXISTS absolute_expires_at timestamptz,
    ADD COLUMN IF NOT EXISTS idle_timeout_minutes integer,
    ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS device_summary text,
    ADD COLUMN IF NOT EXISTS login_idempotency_key text,
    ADD COLUMN IF NOT EXISTS renewals_in_window integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS renewal_window_started_at timestamptz;

-- تعبئة دفاعية لأي صف قديم (الجدول لم يكتبه كود قبل هذه المهمة):
UPDATE public.user_sessions
SET absolute_expires_at = expires_at,
    last_activity_at = issued_at,
    idle_timeout_minutes = 30
WHERE absolute_expires_at IS NULL;

-- ---------- 2. قيد الحالة الصريحة والفهارس ----------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_user_sessions_status'
          AND conrelid = 'public.user_sessions'::regclass
    ) THEN
        ALTER TABLE public.user_sessions
            ADD CONSTRAINT chk_user_sessions_status
            CHECK (status IN ('active', 'expired', 'revoked'));
    END IF;
END $$;

-- حد التزامن (3 جلسات نشطة) واستعلام الإدارة:
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_status_issued
    ON public.user_sessions (user_id, status, issued_at);

-- عدم تكرار الدخول: مفتاح واحد لجلسة نشطة واحدة لكل مستخدم
-- (الصفوف النهائية لا تحجب جلسة جديدة بالمفتاح نفسه لاحقًا):
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_sessions_active_idempotency
    ON public.user_sessions (user_id, login_idempotency_key)
    WHERE login_idempotency_key IS NOT NULL AND status = 'active';

-- ---------- 3. توحيد مفاتيح مدد الجلسة (قرار المدير 2) ----------
-- حذف المفتاح المزدوج (3600 ثانية = 60 دقيقة — القيمة نفسها بمفتاحين):
DELETE FROM public.system_settings
WHERE setting_key = 'auth.session_ttl_seconds' AND scope_type = 'system';

-- المفتاح الوحيد للمدة القصوى = 60 (قيمة فارس المعتمدة):
UPDATE public.system_settings
SET setting_value = '60'::jsonb
WHERE setting_key = 'auth.session_validity_minutes' AND scope_type = 'system';

INSERT INTO public.system_settings (id, scope_type, scope_id, setting_key, setting_value)
SELECT gen_random_uuid(), 'system', NULL, 'auth.session_validity_minutes', '60'::jsonb
WHERE NOT EXISTS (
    SELECT 1 FROM public.system_settings
    WHERE setting_key = 'auth.session_validity_minutes' AND scope_type = 'system'
);

-- مفتاح مدة الخمول = 30 دقيقة:
INSERT INTO public.system_settings (id, scope_type, scope_id, setting_key, setting_value)
SELECT gen_random_uuid(), 'system', NULL, 'auth.session_idle_minutes', '30'::jsonb
WHERE NOT EXISTS (
    SELECT 1 FROM public.system_settings
    WHERE setting_key = 'auth.session_idle_minutes' AND scope_type = 'system'
);

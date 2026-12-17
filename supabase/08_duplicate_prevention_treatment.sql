-- UniAxis — منع تكرار البيانات — سكربت المعالجة (جزء عبدالرحمن الوصابي)
-- 17 ديسمبر 2026 — إغلاق بنود إرجاع المحاولة 3 (قرار المدير 17 ديسمبر 2026):
-- معالجة D5 بإسقاط النسخ قصيرة الاسم فقط من قيود الفرادة المكررة حرفياً،
-- ثم فحص A5 «بعد»، واستعلامات §3.2 و§3.3 بمخرجاتها الحية.
-- الأسماء الطويلة على نفس الأعمدة تبقى، فلا حماية تُفقد.
-- قابل لإعادة التشغيل (DROP CONSTRAINT IF EXISTS).

BEGIN;

-- D5: إسقاط النسخ قصيرة الاسم فقط
ALTER TABLE public.attendance_records
  DROP CONSTRAINT IF EXISTS uq_attendance_session_student;
ALTER TABLE public.external_identities
  DROP CONSTRAINT IF EXISTS uq_external_identities_provider_subject;
ALTER TABLE public.poll_votes
  DROP CONSTRAINT IF EXISTS uq_poll_votes_poll_student;

COMMIT;

-- A5 «بعد»: قيد فرادة واحد في كل زوج (المتوقع 3 صفوف بالأسماء الطويلة)
SELECT conrelid::regclass::text AS tbl, conname,
       pg_get_constraintdef(oid) AS def
FROM pg_constraint
WHERE contype = 'u'
  AND conrelid IN ('public.attendance_records'::regclass,
                   'public.external_identities'::regclass,
                   'public.poll_votes'::regclass)
ORDER BY tbl, conname;

-- §3.2 صفوف مكررة الدلالة: نفس الكيان بقيم معرّفة متطابقة دلالياً
-- (اختلاف حالة أحرف أو مسافات طرفية لا يغيّر الدلالة)
SELECT 'users.email' AS check_name, lower(btrim(email)) AS val, count(*) AS n
FROM public.users GROUP BY lower(btrim(email)) HAVING count(*) > 1
UNION ALL
SELECT 'academic_departments.name', lower(btrim(name)), count(*)
FROM public.academic_departments GROUP BY lower(btrim(name)) HAVING count(*) > 1
UNION ALL
SELECT 'academic_departments.code', lower(btrim(code)), count(*)
FROM public.academic_departments GROUP BY lower(btrim(code)) HAVING count(*) > 1
UNION ALL
SELECT 'courses.course_code', lower(btrim(course_code)), count(*)
FROM public.courses GROUP BY lower(btrim(course_code)) HAVING count(*) > 1
UNION ALL
SELECT 'roles.name', lower(btrim(name)), count(*)
FROM public.roles GROUP BY lower(btrim(name)) HAVING count(*) > 1
UNION ALL
SELECT 'permissions.code', lower(btrim(code)), count(*)
FROM public.permissions GROUP BY lower(btrim(code)) HAVING count(*) > 1;

-- §3.3 توحيد كتابة القيم المرجعية: قيم فيها مسافات طرفية أو حالة غير موحدة
SELECT 'academic_departments.code' AS check_name, code AS val
FROM public.academic_departments WHERE code <> btrim(code) OR code <> upper(code)
UNION ALL
SELECT 'academic_departments.name', name
FROM public.academic_departments WHERE name <> btrim(name)
UNION ALL
SELECT 'roles.name', name
FROM public.roles WHERE name <> btrim(name) OR name <> lower(name)
UNION ALL
SELECT 'permissions.code', code
FROM public.permissions WHERE code <> btrim(code) OR code <> lower(code)
UNION ALL
SELECT 'users.email', email
FROM public.users WHERE email <> btrim(email) OR email <> lower(email)
UNION ALL
SELECT 'absence_excuses.status', status::text
FROM public.absence_excuses WHERE status::text <> btrim(status::text) OR status::text <> lower(status::text)
UNION ALL
SELECT 'attendance_appeals.status', status::text
FROM public.attendance_appeals WHERE status::text <> btrim(status::text) OR status::text <> lower(status::text);

-- أنواع الطلبات وحالات الكيانات كما هي حياً (مصدر الحقيقة الواحد)
SELECT 'absence_excuses.status' AS col, status::text AS val, count(*) AS n
FROM public.absence_excuses GROUP BY status
UNION ALL
SELECT 'attendance_appeals.status', status::text, count(*)
FROM public.attendance_appeals GROUP BY status;

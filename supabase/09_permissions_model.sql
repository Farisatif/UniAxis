-- UniAxis — إدارة الصلاحيات: نموذج وحدة×إجراء مخزّن في قاعدة البيانات
-- إصلاح إرجاع فارس 22 ديسمبر 2026: التخزين في قاعدة البيانات لا الذاكرة،
-- ربط بالأدوار، منع تكرار بالقيد، منح/سحب دون تعديل كود، سجل تغييرات محفوظ.
-- قابل لإعادة التشغيل بأمان (IF NOT EXISTS / ON CONFLICT DO NOTHING).
-- يعتمد على الجداول القائمة: roles(id,name) وpermissions(id,code,description)
-- وrole_permissions(role_id,permission_id) بقيد فرادة (role_id,permission_id).

BEGIN;

-- 0) تحصين ضد اختلاف المخطط الحي: إدخالات هذا الملف بلا id تعتمد
-- قيمة افتراضية (gen_random_uuid) — تُثبَّت صراحة؛ وON CONFLICT على
-- (role_id, permission_id) يحتاج قيد فرادة — تُزال التكرارات القائمة
-- أولًا ثم يُنشأ فهرس فريد إن غاب القيد.
ALTER TABLE public.permissions ALTER COLUMN id SET DEFAULT gen_random_uuid();
DELETE FROM public.role_permissions a
USING public.role_permissions b
WHERE a.ctid < b.ctid
  AND a.role_id = b.role_id AND a.permission_id = b.permission_id;
CREATE UNIQUE INDEX IF NOT EXISTS role_permissions_role_permission_unique
  ON public.role_permissions (role_id, permission_id);

-- 1) نموذج الصلاحية وحدة×إجراء على جدول permissions القائم
ALTER TABLE public.permissions ADD COLUMN IF NOT EXISTS module text;
ALTER TABLE public.permissions ADD COLUMN IF NOT EXISTS action text;

-- قيد فرادة على الرمز: لا صلاحية مكررة
CREATE UNIQUE INDEX IF NOT EXISTS permissions_code_unique
  ON public.permissions (code);
-- قيد فرادة على الزوج (وحدة، إجراء) للصلاحيات ذات النموذج
CREATE UNIQUE INDEX IF NOT EXISTS permissions_module_action_unique
  ON public.permissions (module, action)
  WHERE module IS NOT NULL AND action IS NOT NULL;

-- 2) كتالوج الصلاحيات: 12 وحدة × 6 إجراءات = 72 صلاحية (module:action)
INSERT INTO public.permissions (code, module, action, description) VALUES
  ('users:view', 'users', 'view', 'users view'),
  ('users:create', 'users', 'create', 'users create'),
  ('users:edit', 'users', 'edit', 'users edit'),
  ('users:delete', 'users', 'delete', 'users delete'),
  ('users:approve', 'users', 'approve', 'users approve'),
  ('users:export', 'users', 'export', 'users export'),
  ('students:view', 'students', 'view', 'students view'),
  ('students:create', 'students', 'create', 'students create'),
  ('students:edit', 'students', 'edit', 'students edit'),
  ('students:delete', 'students', 'delete', 'students delete'),
  ('students:approve', 'students', 'approve', 'students approve'),
  ('students:export', 'students', 'export', 'students export'),
  ('doctors:view', 'doctors', 'view', 'doctors view'),
  ('doctors:create', 'doctors', 'create', 'doctors create'),
  ('doctors:edit', 'doctors', 'edit', 'doctors edit'),
  ('doctors:delete', 'doctors', 'delete', 'doctors delete'),
  ('doctors:approve', 'doctors', 'approve', 'doctors approve'),
  ('doctors:export', 'doctors', 'export', 'doctors export'),
  ('courses:view', 'courses', 'view', 'courses view'),
  ('courses:create', 'courses', 'create', 'courses create'),
  ('courses:edit', 'courses', 'edit', 'courses edit'),
  ('courses:delete', 'courses', 'delete', 'courses delete'),
  ('courses:approve', 'courses', 'approve', 'courses approve'),
  ('courses:export', 'courses', 'export', 'courses export'),
  ('sections:view', 'sections', 'view', 'sections view'),
  ('sections:create', 'sections', 'create', 'sections create'),
  ('sections:edit', 'sections', 'edit', 'sections edit'),
  ('sections:delete', 'sections', 'delete', 'sections delete'),
  ('sections:approve', 'sections', 'approve', 'sections approve'),
  ('sections:export', 'sections', 'export', 'sections export'),
  ('schedules:view', 'schedules', 'view', 'schedules view'),
  ('schedules:create', 'schedules', 'create', 'schedules create'),
  ('schedules:edit', 'schedules', 'edit', 'schedules edit'),
  ('schedules:delete', 'schedules', 'delete', 'schedules delete'),
  ('schedules:approve', 'schedules', 'approve', 'schedules approve'),
  ('schedules:export', 'schedules', 'export', 'schedules export'),
  ('attendance:view', 'attendance', 'view', 'attendance view'),
  ('attendance:create', 'attendance', 'create', 'attendance create'),
  ('attendance:edit', 'attendance', 'edit', 'attendance edit'),
  ('attendance:delete', 'attendance', 'delete', 'attendance delete'),
  ('attendance:approve', 'attendance', 'approve', 'attendance approve'),
  ('attendance:export', 'attendance', 'export', 'attendance export'),
  ('halls:view', 'halls', 'view', 'halls view'),
  ('halls:create', 'halls', 'create', 'halls create'),
  ('halls:edit', 'halls', 'edit', 'halls edit'),
  ('halls:delete', 'halls', 'delete', 'halls delete'),
  ('halls:approve', 'halls', 'approve', 'halls approve'),
  ('halls:export', 'halls', 'export', 'halls export'),
  ('exams:view', 'exams', 'view', 'exams view'),
  ('exams:create', 'exams', 'create', 'exams create'),
  ('exams:edit', 'exams', 'edit', 'exams edit'),
  ('exams:delete', 'exams', 'delete', 'exams delete'),
  ('exams:approve', 'exams', 'approve', 'exams approve'),
  ('exams:export', 'exams', 'export', 'exams export'),
  ('voting:view', 'voting', 'view', 'voting view'),
  ('voting:create', 'voting', 'create', 'voting create'),
  ('voting:edit', 'voting', 'edit', 'voting edit'),
  ('voting:delete', 'voting', 'delete', 'voting delete'),
  ('voting:approve', 'voting', 'approve', 'voting approve'),
  ('voting:export', 'voting', 'export', 'voting export'),
  ('requests:view', 'requests', 'view', 'requests view'),
  ('requests:create', 'requests', 'create', 'requests create'),
  ('requests:edit', 'requests', 'edit', 'requests edit'),
  ('requests:delete', 'requests', 'delete', 'requests delete'),
  ('requests:approve', 'requests', 'approve', 'requests approve'),
  ('requests:export', 'requests', 'export', 'requests export'),
  ('reports:view', 'reports', 'view', 'reports view'),
  ('reports:create', 'reports', 'create', 'reports create'),
  ('reports:edit', 'reports', 'edit', 'reports edit'),
  ('reports:delete', 'reports', 'delete', 'reports delete'),
  ('reports:approve', 'reports', 'approve', 'reports approve'),
  ('reports:export', 'reports', 'export', 'reports export')
ON CONFLICT (code) DO UPDATE
  SET module = EXCLUDED.module, action = EXCLUDED.action;

-- 3) سجل تغييرات المصفوفة: من غيّر، متى، ماذا تغيّر (محفوظ في القاعدة)
CREATE TABLE IF NOT EXISTS public.permission_change_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor text NOT NULL,
  role_name text NOT NULL,
  permission_code text NOT NULL,
  change text NOT NULL CHECK (change IN ('grant','revoke')),
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS permission_change_log_changed_at_idx
  ON public.permission_change_log (changed_at DESC);

-- 4) بذرة مصفوفة الأدوار الخمسة (منع التكرار بقيد role_permissions)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM (VALUES
  ('admin', 'users:view'),
  ('admin', 'users:create'),
  ('admin', 'users:edit'),
  ('admin', 'users:delete'),
  ('admin', 'users:export'),
  ('admin', 'students:view'),
  ('admin', 'doctors:view'),
  ('admin', 'courses:view'),
  ('admin', 'sections:view'),
  ('admin', 'schedules:view'),
  ('admin', 'attendance:view'),
  ('admin', 'halls:view'),
  ('admin', 'halls:create'),
  ('admin', 'halls:edit'),
  ('admin', 'halls:delete'),
  ('admin', 'exams:view'),
  ('admin', 'voting:view'),
  ('admin', 'requests:view'),
  ('admin', 'reports:view'),
  ('admin', 'reports:export'),
  ('head', 'users:view'),
  ('head', 'students:view'),
  ('head', 'students:export'),
  ('head', 'doctors:view'),
  ('head', 'doctors:create'),
  ('head', 'doctors:edit'),
  ('head', 'doctors:export'),
  ('head', 'courses:view'),
  ('head', 'courses:approve'),
  ('head', 'courses:export'),
  ('head', 'sections:view'),
  ('head', 'sections:approve'),
  ('head', 'schedules:view'),
  ('head', 'schedules:approve'),
  ('head', 'schedules:export'),
  ('head', 'attendance:view'),
  ('head', 'attendance:approve'),
  ('head', 'attendance:export'),
  ('head', 'halls:view'),
  ('head', 'exams:view'),
  ('head', 'exams:approve'),
  ('head', 'exams:export'),
  ('head', 'voting:view'),
  ('head', 'voting:approve'),
  ('head', 'voting:export'),
  ('head', 'requests:view'),
  ('head', 'requests:approve'),
  ('head', 'requests:export'),
  ('head', 'reports:view'),
  ('head', 'reports:export'),
  ('supervisor', 'users:view'),
  ('supervisor', 'students:view'),
  ('supervisor', 'students:create'),
  ('supervisor', 'students:edit'),
  ('supervisor', 'students:delete'),
  ('supervisor', 'students:export'),
  ('supervisor', 'doctors:view'),
  ('supervisor', 'doctors:create'),
  ('supervisor', 'doctors:edit'),
  ('supervisor', 'doctors:export'),
  ('supervisor', 'courses:view'),
  ('supervisor', 'courses:create'),
  ('supervisor', 'courses:edit'),
  ('supervisor', 'courses:delete'),
  ('supervisor', 'courses:export'),
  ('supervisor', 'sections:view'),
  ('supervisor', 'sections:create'),
  ('supervisor', 'sections:edit'),
  ('supervisor', 'sections:delete'),
  ('supervisor', 'schedules:view'),
  ('supervisor', 'schedules:create'),
  ('supervisor', 'schedules:edit'),
  ('supervisor', 'schedules:delete'),
  ('supervisor', 'schedules:export'),
  ('supervisor', 'attendance:view'),
  ('supervisor', 'attendance:create'),
  ('supervisor', 'attendance:edit'),
  ('supervisor', 'attendance:export'),
  ('supervisor', 'halls:view'),
  ('supervisor', 'halls:create'),
  ('supervisor', 'halls:edit'),
  ('supervisor', 'exams:view'),
  ('supervisor', 'exams:create'),
  ('supervisor', 'exams:edit'),
  ('supervisor', 'exams:export'),
  ('supervisor', 'voting:view'),
  ('supervisor', 'voting:create'),
  ('supervisor', 'voting:edit'),
  ('supervisor', 'voting:export'),
  ('supervisor', 'requests:view'),
  ('supervisor', 'requests:create'),
  ('supervisor', 'requests:edit'),
  ('supervisor', 'requests:export'),
  ('supervisor', 'reports:view'),
  ('supervisor', 'reports:export'),
  ('doctor', 'students:view'),
  ('doctor', 'courses:view'),
  ('doctor', 'sections:view'),
  ('doctor', 'schedules:view'),
  ('doctor', 'attendance:view'),
  ('doctor', 'attendance:create'),
  ('doctor', 'attendance:edit'),
  ('doctor', 'attendance:export'),
  ('doctor', 'halls:view'),
  ('doctor', 'exams:view'),
  ('doctor', 'exams:create'),
  ('doctor', 'exams:edit'),
  ('doctor', 'voting:view'),
  ('doctor', 'requests:view'),
  ('doctor', 'requests:create'),
  ('doctor', 'reports:view'),
  ('student', 'courses:view'),
  ('student', 'sections:view'),
  ('student', 'schedules:view'),
  ('student', 'attendance:view'),
  ('student', 'exams:view'),
  ('student', 'voting:view'),
  ('student', 'voting:create'),
  ('student', 'requests:view'),
  ('student', 'requests:create')
) AS v(role_name, code)
JOIN public.roles r ON r.name = v.role_name
JOIN public.permissions p ON p.code = v.code
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 5) منح/سحب دون تعديل كود، مع تسجيل التغيير في السجل.
-- فصل التنفيذ عن الاعتماد: approve لرئيس القسم (head) فقط.
CREATE OR REPLACE FUNCTION public.grant_permission(
  p_role text, p_code text, p_actor text)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE v_inserted int;
BEGIN
  IF p_code LIKE '%:approve' AND p_role <> 'head' THEN
    RAISE EXCEPTION 'فصل التنفيذ عن الاعتماد: الاعتماد لرئيس القسم فقط';
  END IF;
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM public.roles r, public.permissions p
  WHERE r.name = p_role AND p.code = p_code
  ON CONFLICT (role_id, permission_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted > 0 THEN
    INSERT INTO public.permission_change_log (actor, role_name, permission_code, change)
    VALUES (p_actor, p_role, p_code, 'grant');
    RETURN true;
  END IF;
  RETURN false;
END $$;

CREATE OR REPLACE FUNCTION public.revoke_permission(
  p_role text, p_code text, p_actor text)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE v_deleted int;
BEGIN
  DELETE FROM public.role_permissions rp
  USING public.roles r, public.permissions p
  WHERE rp.role_id = r.id AND rp.permission_id = p.id
    AND r.name = p_role AND p.code = p_code;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  IF v_deleted > 0 THEN
    INSERT INTO public.permission_change_log (actor, role_name, permission_code, change)
    VALUES (p_actor, p_role, p_code, 'revoke');
    RETURN true;
  END IF;
  RETURN false;
END $$;

COMMIT;

-- 6) تحقق: عدد صلاحيات كل دور من نموذج وحدة×إجراء
SELECT r.name AS role, count(*) AS permissions_count
FROM public.roles r
JOIN public.role_permissions rp ON rp.role_id = r.id
JOIN public.permissions p ON p.id = rp.permission_id
WHERE p.module IS NOT NULL
GROUP BY r.name ORDER BY r.name;

-- تحقق منع التكرار (المتوقع: صفر صفوف)
SELECT role_id, permission_id, count(*) AS duplicates
FROM public.role_permissions
GROUP BY role_id, permission_id HAVING count(*) > 1;

-- آخر تغييرات مسجلة
SELECT actor, role_name, permission_code, change, changed_at
FROM public.permission_change_log ORDER BY changed_at DESC LIMIT 20;

-- UniAxis — الأدوار والصلاحيات — بذرة الصلاحيات وربطها بالأدوار (جزء عبدالرحمن الوصابي)
-- 17 ديسمبر 2026 — إغلاق بنود إرجاع المحاولة 2 (قرار المدير 17 ديسمبر 2026):
-- بذر permissions قيماً مرجعية مسماة، وتعبئة role_permissions وفق المصفوفة
-- المعتمدة خلية بخلية. قابل لإعادة التشغيل دون تكرار (ON CONFLICT / NOT EXISTS).
-- الأدوار الخمسة المعتمدة قائمة حياً: admin, head, supervisor, doctor, student
-- (لا سكرتارية مستقلة — مدمجة في supervisor). الصلاحيات المشروطة (قسمه/ذاته/
-- شعبته) تُفرض بسياسات RLS؛ جدول الربط يثبت منح الصلاحية للدور.

BEGIN;

-- 1) الصلاحيات المرجعية المسماة (الخمس الأولى قائمة حياً، والباقي جديد)
INSERT INTO public.permissions (id, code, description) VALUES
  ('10000000-0000-0000-0000-000000000101', 'system.manage',      'إدارة النظام'),
  ('10000000-0000-0000-0000-000000000102', 'users.manage',       'إدارة المستخدمين'),
  ('10000000-0000-0000-0000-000000000103', 'academic.manage',    'إدارة البيانات الأكاديمية'),
  ('10000000-0000-0000-0000-000000000104', 'attendance.manage',  'إدارة الحضور'),
  ('10000000-0000-0000-0000-000000000105', 'grades.manage',      'إدارة الدرجات'),
  ('10000000-0000-0000-0000-000000000106', 'system.view',        'عرض إعدادات النظام'),
  ('10000000-0000-0000-0000-000000000107', 'users.view',         'عرض المستخدمين'),
  ('10000000-0000-0000-0000-000000000108', 'academic.view',      'عرض البيانات الأكاديمية'),
  ('10000000-0000-0000-0000-000000000109', 'academic.approve',   'اعتماد الهيكل الأكاديمي'),
  ('10000000-0000-0000-0000-000000000110', 'attendance.record',  'تسجيل الحضور'),
  ('10000000-0000-0000-0000-000000000111', 'attendance.view',    'عرض الحضور'),
  ('10000000-0000-0000-0000-000000000112', 'grades.view',        'عرض الدرجات'),
  ('10000000-0000-0000-0000-000000000113', 'schedules.manage',   'إدارة الجداول'),
  ('10000000-0000-0000-0000-000000000114', 'schedules.view',     'عرض الجداول'),
  ('10000000-0000-0000-0000-000000000115', 'schedules.approve',  'اعتماد الجداول'),
  ('10000000-0000-0000-0000-000000000116', 'polls.manage',       'إدارة التصويت'),
  ('10000000-0000-0000-0000-000000000117', 'polls.vote',         'التصويت على الجداول'),
  ('10000000-0000-0000-0000-000000000118', 'requests.process',   'معالجة الطلبات'),
  ('10000000-0000-0000-0000-000000000119', 'requests.submit',    'تقديم الطلبات'),
  ('10000000-0000-0000-0000-000000000120', 'requests.view',      'عرض الطلبات'),
  ('10000000-0000-0000-0000-000000000121', 'requests.approve',   'اعتماد الطلبات'),
  ('10000000-0000-0000-0000-000000000122', 'excuses.review',     'مراجعة الأعذار'),
  ('10000000-0000-0000-0000-000000000123', 'excuses.approve',    'اعتماد الأعذار'),
  ('10000000-0000-0000-0000-000000000124', 'excuses.submit',     'تقديم الأعذار'),
  ('10000000-0000-0000-0000-000000000125', 'notifications.send', 'إرسال الإشعارات'),
  ('10000000-0000-0000-0000-000000000126', 'notifications.view', 'عرض الإشعارات'),
  ('10000000-0000-0000-0000-000000000127', 'audit.view',         'عرض سجلات التدقيق'),
  ('10000000-0000-0000-0000-000000000128', 'reports.view',       'عرض التقارير'),
  ('10000000-0000-0000-0000-000000000129', 'sync.manage',        'إدارة المزامنة والاستيراد'),
  ('10000000-0000-0000-0000-000000000130', 'sync.view',          'عرض المزامنة'),
  ('10000000-0000-0000-0000-000000000131', 'sync.self',          'مزامنة البيانات الذاتية'),
  ('10000000-0000-0000-0000-000000000132', 'excuses.view',       'عرض الأعذار')
ON CONFLICT (id) DO NOTHING;

-- إصلاح تكرار code: حذف أي صف صلاحية مكرر الكود مع إبقاء الأقدم معرّفاً
-- (لا قيد فرادة على code حياً؛ روابط role_permissions تُحذف بالتتالي CASCADE
-- روابط الصف المكرر تُحذف أولاً ثم تُعاد تعبئتها في القسم 2 أدناه)
DELETE FROM public.role_permissions rp
USING public.permissions p, public.permissions q
WHERE rp.permission_id = p.id AND p.code = q.code AND p.id > q.id;
DELETE FROM public.permissions p
USING public.permissions q
WHERE p.code = q.code AND p.id > q.id;

-- إكمال أي صلاحية غائبة بالكود مهما كان معرّفها القائم
INSERT INTO public.permissions (code, description)
SELECT v.code, v.description FROM (VALUES
  ('attendance.manage','إدارة الحضور'),
  ('grades.manage','إدارة الدرجات'),
  ('audit.view','عرض سجلات التدقيق')
) AS v(code, description)
WHERE NOT EXISTS (SELECT 1 FROM public.permissions p WHERE p.code = v.code);

-- 2) ربط الصلاحيات بالأدوار وفق المصفوفة المعتمدة
-- admin: كل الصلاحيات
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE r.name = 'admin'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- head: إشراف واعتماد قسمه
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.code IN ('system.view','users.view','academic.view','academic.approve',
                'attendance.view','grades.view','schedules.view','schedules.approve',
                'requests.view','requests.approve','excuses.view','excuses.approve',
                'notifications.send','audit.view','reports.view','sync.view')
WHERE r.name = 'head'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- supervisor: تشغيل قسمه ومهام السكرتارية المدمجة
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.code IN ('users.view','academic.view','academic.manage','attendance.view',
                'attendance.manage','grades.view','schedules.manage','schedules.view',
                'polls.manage','requests.process','requests.view','excuses.view',
                'excuses.review','notifications.send','audit.view','reports.view',
                'sync.manage')
WHERE r.name = 'supervisor'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- doctor: محاضراته وشعبته
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.code IN ('academic.view','attendance.record','attendance.view',
                'grades.manage','grades.view','schedules.view','requests.view',
                'excuses.view','notifications.send')
WHERE r.name = 'doctor'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- student: ذاته فقط
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.code IN ('users.view','academic.view','attendance.view','grades.view',
                'schedules.view','polls.vote','requests.submit','requests.view',
                'excuses.submit','excuses.view','notifications.view','sync.self')
WHERE r.name = 'student'
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;

-- 3) جدول التحقق: الأدوار وصلاحيات كل منها كما أُدخلت فعلياً
SELECT r.name AS role, count(*) AS permissions_count,
       string_agg(p.code, ', ' ORDER BY p.code) AS permissions
FROM public.roles r
JOIN public.role_permissions rp ON rp.role_id = r.id
JOIN public.permissions p ON p.id = rp.permission_id
GROUP BY r.name
ORDER BY r.name;

-- صلاحيات بلا أي دور (المتوقع: صفر صفوف)
SELECT p.code AS orphan_permission
FROM public.permissions p
LEFT JOIN public.role_permissions rp ON rp.permission_id = p.id
WHERE rp.permission_id IS NULL;

-- بيانات اختبار فقط لبيئة التطوير — يُمنع تشغيلها على الإنتاج.
-- يُشغَّل بعد supabase/03_auth_password_hash.sql (يضيف عمود password_hash أولًا).
-- آمن لإعادة التشغيل: يحذف روابط ومستخدمي الاختبار بالبريد أولًا ثم يدخلها من جديد.
--
-- المستخدم النشط: login.test@alnasser.edu.ye (مربوط بدور وقسم اختبار).
-- المستخدم المعطّل: login.disabled@alnasser.edu.ye (بلا روابط — يُرفَض بـ 403 ACCOUNT_DISABLED).
-- كلمة المرور غير مكتوبة في هذا الملف أبدًا؛ القيمتان أدناه تجزئتا scrypt فقط
-- (ملحان عشوائيان مختلفان)، وكلمة مرور الاختبار تُبلَّغ شفهيًا فقط لمن يشغّل الاختبار.

-- حذف روابط ومستخدمي الاختبار أولًا (إعادة تشغيل آمنة)
DELETE FROM user_departments
WHERE user_id IN (SELECT id FROM users WHERE email IN ('login.test@alnasser.edu.ye', 'login.disabled@alnasser.edu.ye'));
DELETE FROM user_roles
WHERE user_id IN (SELECT id FROM users WHERE email IN ('login.test@alnasser.edu.ye', 'login.disabled@alnasser.edu.ye'));
DELETE FROM users WHERE email IN ('login.test@alnasser.edu.ye', 'login.disabled@alnasser.edu.ye');
DELETE FROM academic_departments WHERE id = '9bbc7d2f-9b23-4908-bad5-67c463207cf9';
DELETE FROM roles WHERE id = '98b1d2e8-789f-46bb-8860-ecfaa3b3762d';

-- قسم اختبار واحد ودور اختبار واحد (معرّفان ثابتان)
INSERT INTO academic_departments (id, code, name, status)
VALUES ('9bbc7d2f-9b23-4908-bad5-67c463207cf9', 'TEST', 'قسم الاختبار', 'active');

INSERT INTO roles (id, name, description)
VALUES ('98b1d2e8-789f-46bb-8860-ecfaa3b3762d', 'test_role', 'دور اختبار لمهمة تسجيل الدخول');

-- مستخدم نشط + مستخدم معطّل (التجزئتان scrypt فقط)
INSERT INTO users (id, full_name, email, phone, status, created_at, password_hash)
VALUES
  ('13e91f8a-1c3c-47de-b97e-b6ca7ead32dc', 'مستخدم اختبار الدخول', 'login.test@alnasser.edu.ye', NULL, 'active', now(), 'scrypt$16384$8$1$8c71aba36e316fcdbe2cbdf096e6397a$39d7bac4890fedbd4dc14a8832631a162226cc1e6f47e383752f47238f84b35cccd1d49e3a497cf50c3d0220bd3b86fffea35b588819b4ed0ca613b7938df8f5'),
  ('39eddbe9-7676-47e5-bd58-03eae7e3e436', 'مستخدم اختبار معطّل', 'login.disabled@alnasser.edu.ye', NULL, 'disabled', now(), 'scrypt$16384$8$1$844684180611db61f45ece398c00c3e5$e5b3f7ef35efe2888ba6e33d23f0ba38980159ec6a89777688757704b9f4922385c3119bd22af1f5c4633210ca41f0f38705d46c3c302695c4f334321579ee66');

-- ربط المستخدم النشط بالدور والقسم
INSERT INTO user_roles (user_id, role_id, scope_id)
VALUES ('13e91f8a-1c3c-47de-b97e-b6ca7ead32dc', '98b1d2e8-789f-46bb-8860-ecfaa3b3762d', NULL);

INSERT INTO user_departments (user_id, department_id, membership_status)
VALUES ('13e91f8a-1c3c-47de-b97e-b6ca7ead32dc', '9bbc7d2f-9b23-4908-bad5-67c463207cf9', 'active');

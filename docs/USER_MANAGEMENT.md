# توثيق خدمة إدارة المستخدمين (User Management) – نظام UniAxis

## 1. الملفات المنفّذة

- `src/lib/auth/sessionStore.ts`: إضافة `revokeAllUserSessions(userId)` لإبطال جميع الجلسات النشطة فوراً.
- `src/services/user.service.ts`: خدمات إنشاء، تعديل، إعادة تعيين كلمة المرور، تفعيل/تعطيل، بحث وتصفية وترقيم المستخدمين.
- `src/app/api/admin/users/_auth.ts`: التحقق من صلاحية مدير النظام عبر رمز الجلسة والدور.
- `src/app/api/admin/users/route.ts`: `GET` (عرض وبحث وتصفية وترقيم) و`POST` (إنشاء).
- `src/app/api/admin/users/[id]/route.ts`: `PATCH` (تعديل البيانات الأساسية).
- `src/app/api/admin/users/[id]/status/route.ts`: `PATCH` (تفعيل / تعطيل).
- `src/app/api/admin/users/[id]/reset-password/route.ts`: `POST` (إعادة تعيين كلمة المرور).
- `src/services/user.service.test.ts`: اختبارات وحدة (7/7 ناجحة).

## 2. بيانات الحساب الإلزامية وقواعد عدم التكرار

- **الاسم الكامل (`fullName`)**: إلزامي وغير فارغ.
- **البريد الجامعي (`email`)**: إلزامي وفريد (يُطبَّع إلى أحرف صغيرة وتُرفض القيم المكررة بـ `409 CONFLICT` عند الإنشاء أو التعديل).
- **كلمة المرور (`password` / `newPassword`)**: إلزامية وبحد أدنى 8 أحرف، تُجزَّأ عبر `scrypt` (`hashPassword`) ولا تُرجَع أبداً في أي استجابة أو سجل.
- **الحالة الابتدائية (`status`)**: `active` وجاهزة للدخول فور الإنشاء.

## 3. حماية آخر مدير نظام فعّال

- عند طلب تعطيل مستخدم (`status: "disabled"`)، تتحقق دالة `isLastActiveAdmin` من عدد الحسابات التي تحمل دوراً إدارياً (`admin`, `super_admin`, `system_admin`, `مدير النظام`, `مدير`) وحالتها `active`.
- إذا كان العدد `<= 1`، يُرفض التعطيل برسالة واضحة (`409 CONFLICT`) حتى لا يُقفل النظام.

## 4. إبطال الجلسات وسجل الأنشطة (`audit_logs`)

- عند تعطيل الحساب أو إعادة تعيين كلمة المرور تُستدعى `revokeAllUserSessions(userId)` لإبطال جميع جلساته النشطة فوراً.
- تُسجَّل العمليات الجوهرية في جدول `audit_logs` باسم `actor_id`: `USER_CREATED`, `USER_UPDATED`, `USER_PASSWORD_RESET`, `USER_DISABLED`, `USER_ACTIVATED`.

- **ملاحظة المخطط (username):** لا يوجد عمود \username\ في مخطط جدول \users\ الحالي، لذلك تم الاكتفاء بالبريد الجامعي الفريد (\email\) كمُعرّف للحساب.

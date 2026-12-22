# دليل تنفيذ مهمة «ربط المستخدم بالأقسام» (PR #39)

- **الفرع:** `feat/user-department-assignment`
- **طلب الدمج (PR):** https://github.com/Farisatif/UniAxis/pull/39

## الملفات المنفّذة

- `src/services/user-department.service.ts` — خدمة ربط ونقل المستخدمين بالأقسام مع التحقق وسجل التدقيق.
- `src/services/user-department.service.test.ts` — اختبارات الوحدة (`vitest`).
- `src/app/api/admin/users/[id]/department/route.ts` — مسار API لربط/نقل المستخدم.
- `src/app/api/admin/departments/[departmentId]/users/route.ts` — مسار API لعرض مستخدمي القسم مصنّفين حسب الدور.
- `supabase/12_user_departments.sql` — ترحيل عمود `students.academic_level` (عدد صحيح، آمن لإعادة التشغيل).

## معايير القبول المغطاة بالاختبارات (6/6 Passed)

1. `assigns a student and lists them only under their department grouped by role` — الربط عند الإنشاء، العزل، والعرض حسب القسم والدور.
2. `transfers a student to another department, updates level, and logs audit` — النقل ينعكس على القسمين مع تحديث المستوى وتسجيل العملية في `audit_logs`.
3. `rejects assigning an exclusive department role to two conflicting departments` — منع ربط دور إداري حصري بقسمين متناقضين.
4. `rejects transferring a user who is not an active member of the source department` — النقل يتحقق من عضوية نشطة في القسم السابق قبل أي كتابة.
5. `rolls back the assignment and level when the audit write fails` — فشل التدقيق يتراجع عن الربط والمستوى.
6. `rolls back the transfer and level when the audit write fails` — فشل التدقيق يتراجع عن النقل والمستوى ويعيد تفعيل عضوية القسم السابق.

## إصلاحات قرار الإرجاع (22 ديسمبر 2026، 8:42 م)

1. **عمود المستوى:** كان الكود يكتب `students.current_level` وهو عمود غير موجود في المخطط — صحّح إلى `students.academic_level` (يطابق قراءة لوحة الطالب) وأُضيف بالترحيل `supabase/12_user_departments.sql`.
2. **التحقق من العضوية قبل النقل:** النقل يتحقق الآن من عضوية نشطة في القسم السابق ويرفض نقل غير العضو (422 NOT_A_MEMBER) دون إنشاء عضوية جديدة.
3. **التدقيق الذري:** فشل كتابة `audit_logs` بعد الربط أو النقل يتراجع تعويضيًا عن كل الكتابات السابقة (حذف الربط الجديد، إعادة تفعيل عضوية القسم السابق، إعادة المستوى السابق) ثم يُعاد رمي الخطأ — لا ربط أو نقل منفّذ بلا سجل.

## نتائج الفحوصات المحلية

- `npx vitest run src/services/user-department.service.test.ts` → **1 passed (6 tests passed)**
- `npx tsc --noEmit` → **0 errors**
- `npx prettier --write` → **All formatted**

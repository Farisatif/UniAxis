# دليل تنفيذ مهمة «ربط المستخدم بالأقسام» (PR #39)

- **الفرع:** `feat/user-department-assignment`
- **طلب الدمج (PR):** https://github.com/Farisatif/UniAxis/pull/39

## الملفات المنفّذة

- `src/services/user-department.service.ts` — خدمة ربط ونقل المستخدمين بالأقسام مع التحقق وسجل التدقيق.
- `src/services/user-department.service.test.ts` — اختبارات الوحدة (`vitest`).
- `src/app/api/admin/users/[id]/department/route.ts` — مسار API لربط/نقل المستخدم.
- `src/app/api/admin/departments/[departmentId]/users/route.ts` — مسار API لعرض مستخدمي القسم مصنّفين حسب الدور.

## معايير القبول المغطاة بالاختبارات (3/3 Passed)

1. `assigns a student and lists them only under their department grouped by role` — الربط عند الإنشاء، العزل، والعرض حسب القسم والدور.
2. `transfers a student to another department, updates level, and logs audit` — النقل ينعكس على القسمين مع تحديث المستوى وتسجيل العملية في `audit_logs`.
3. `rejects assigning an exclusive department role to two conflicting departments` — منع ربط دور إداري حصري بقسمين متناقضين.

## نتائج الفحوصات المحلية

- `npx vitest run src/services/user-department.service.test.ts` → **1 passed (3 tests passed)**
- `npx tsc --noEmit` → **0 errors**
- `npx prettier --write` → **All formatted**

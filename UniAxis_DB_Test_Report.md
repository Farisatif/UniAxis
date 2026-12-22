# تقرير اختبار قاعدة بيانات الإنتاج – نظام UniAxis (نسخة محدثة بعد الإرجاع #2)

**المشروع على Supabase:** UniAxis (منظمة zeref-team)
**التاريخ:** 2026-12-19

---

## 1. فحص بنية القاعدة والقيود والعدّادات الفعلية

- عدد جداول public (BASE TABLE): 54
- عدد قيود PRIMARY KEY: 52
- عدد قيود UNIQUE: 8
- عدد قيود FOREIGN KEY: 68

---

## 2. نتائج اختبارات العمليات الأساسية (CRUD) والترميز العربي

تم تنفيذ الاختبار داخل معاملة آمنة (BEGIN; ... ROLLBACK;) على جدول public.academic_departments باستخدام بيانات اختبار مؤقتة (TEST-DEPT-999):

- INSERT + العربية: نجح
- SELECT: نجح
- UPDATE: نجح
- DELETE: نجح
- ROLLBACK: نجح (لم يُحفظ أي سجل اختباري)

---

## 3. نتائج اختبارات انتهاك القيود (Constraint Violation Tests)

### أولاً: انتهاك قيد التكرار (UNIQUE)

- الاستعلام: BEGIN; INSERT INTO public.academic_departments (id, code, name) VALUES (gen_random_uuid(), 'DUP-TEST-01', 'قسم اختبار التكرار الأول'); INSERT INTO public.academic_departments (id, code, name) VALUES (gen_random_uuid(), 'DUP-TEST-01', 'قسم اختبار التكرار الثاني'); ROLLBACK;
- رسالة الرفض الفعلية: ERROR: 23505: duplicate key value violates unique constraint "uq_academic_departments_code" | DETAIL: Key (code)=(DUP-TEST-01) already exists.
- الحالة: ناجح

### ثانياً: انتهاك قيد المفتاح الأجنبي (FOREIGN KEY)

- الاستعلام: BEGIN; INSERT INTO public.academic_programs (id, department_id, code, name) VALUES (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'FK-TEST-01', 'برنامج اختبار مفتاح أجنبي غير موجود'); ROLLBACK;
- رسالة الرفض الفعلية: ERROR: 23503: insert or update on table "academic_programs" violates foreign key constraint "fk_academic_programs_academic_departments" | DETAIL: Key (department_id)=(00000000-0000-0000-0000-000000000000) is not present in table "academic_departments".
- الحالة: ناجح

---

## 4. فحص الأداء الأولي (EXPLAIN ANALYZE)

- الاستعلام: EXPLAIN ANALYZE SELECT * FROM public.lectures LIMIT 50;
- Planning Time: 2.265 ms
- Execution Time: 0.663 ms
- rows=32

---

## 5. تأكيد تنظيف بيانات الاختبار

تم تنفيذ جميع الاختبارات داخل معاملات (BEGIN ... ROLLBACK) لضمان خلو قاعدة الإنتاج من أي بيانات اختبار.

-- UniAxis — إدخال الأقسام الأكاديمية المعتمدة (بيانات أولية مرجعية)
-- المهمة: «الأقسام» — سكربت إدخال محفوظ في المستودع وقابل لإعادة التشغيل بأمان دون تكرار.
-- مصدر القائمة المعتمدة: دليل البيانات التجريبية النهائي المعتمد على SRS
--   (وثيقة «إعداد بيانات تجريبية» في مشروع UniAxis): قسمان فقط —
--   تقنية المعلومات، نظم المعلومات. SRS نفسه لا يعدّد أقسامًا أخرى.
-- الجدول: public.academic_departments (id uuid PK، code varchar(50) UNIQUE،
--   name varchar(150)، status department_status ENUM: active/inactive).
-- لا يوجد عمود وصف في الجدول الفعلي، فلا يُدخل وصف.
-- إعادة التشغيل: ON CONFLICT (code) يحدّث الاسم والحالة فقط، بلا صفوف مكررة.

begin;

insert into public.academic_departments (code, name, status)
values
  ('IT', 'تقنية المعلومات', 'active'),
  ('IS', 'نظم المعلومات', 'active')
on conflict (code) do update
set name = excluded.name,
    status = excluded.status;

commit;

-- التحقق بعد الإدخال (يُشغَّل بعد السكربت، وتُطابَق النتائج مع القائمة المعتمدة):
-- 1) القائمة كما أُدخلت فعليًا — المتوقع صفان: IT/تقنية المعلومات، IS/نظم المعلومات، كلاهما active.
select code, name, status
from public.academic_departments
order by code;

-- 2) لا أسماء أو رموز مكررة — المتوقع صفر صفوف.
select code, count(*) as n
from public.academic_departments
group by code
having count(*) > 1;

select name, count(*) as n
from public.academic_departments
group by name
having count(*) > 1;

-- 3) العدد الكلي يطابق القائمة المعتمدة (2).
select count(*) as departments_total
from public.academic_departments;

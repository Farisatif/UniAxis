# تطبيق سياسات الوصول — تنفيذ إداري واختبار امتيازات

**المهمة:** تطبيق سياسات الوصول (مستحقة 2026-12-15) — تنفيذ مدير بأمر فارس 2026-12-16 01:27 عدن بعد إرجاع جزء عبدالرحمن الوصابي محاولة 1 وقبول Abduisalam nasser دون تقديم.
**السكربت:** `supabase/05_access_policies.sql` فوق `04_rls.sql`.
**حالة التطبيق الحي — صريحة:** RLS مطبق حيًا منذ 2026-12-13 (54/54 جدولًا، 74 سياسة، تحقق Dragon الحي 2026-12-15: anon على users أعاد [] صفر صفوف). سكربت 05 نفسه لم يُلصق بعد في SQL Editor بمشروع UniAxis (ref zvlmbemqkfpqrrutoqdh): لا موصّل Supabase ولا كلمة مرور قاعدة ملتقطة، والطريق الحي الوحيد جلسة SQL Editor بالمتصفح. لا يُدَّعى تطبيق لم يحدث؛ الإتمام الإداري للأجزاء بعد اللصق والتحقق الحي.

## مصفوفة الوصول القاعدية (54 جدولًا، بلا تعميم)

| فئة | الدور | النطاق |
|---|---|---|
| التطبيق التشغيلي | `uniaxis_app` NOLOGIN | أ) قراءة فقط: roles, permissions, role_permissions, system_settings, academic_departments, academic_years, academic_terms. ب) SELECT/INSERT/UPDATE بلا DELETE (سجلات): users, attendance_records, attendance_revisions, absence_excuses, attendance_appeals, audit_logs, audit_changes, exam_student_assignments, poll_votes, sync_operations, sync_conflicts, data_versions, backup_jobs, data_import_jobs, report_jobs, export_artifacts, notification_deliveries. ج) SELECT/INSERT/UPDATE/DELETE (تشغيلية): بقية الجداول الثلاثون المسماة في السكربت |
| قراءة التقارير | `uniaxis_reports` NOLOGIN | SELECT على 47 جدولًا؛ مستثناة حساسة: users, user_sessions, external_identities, device_registrations, attendance_tokens, audit_logs, audit_changes |
| إدارة القاعدة | `uniaxis_dba` NOLOGIN | ALL على الجداول والتسلسلات، يُمنح مؤقتًا عند الترحيل فقط |
| مجهول | `anon` | لا شيء: سُحبت كل منح الجداول والتسلسلات والافتراضية |
| مسجّل | `authenticated` | SELECT محكوم بـRLS + UPDATE ذاتي فقط على users, notifications, device_registrations؛ سُحبت كتابته الزائدة |
| خادم التطبيق | `service_role` | يتجاوز RLS بتصميم Supabase، خادمي فقط — يبقى لأن كسره يكسر الدخول (قراءة users وكتابة audit_logs) |
| مالك جذري | `postgres` | لا يستخدمه التطبيق في أي بيئة |

## إغلاق بنود الإرجاع الأربعة

1. التطبيق والاختبار: اختبار منفذ فعليًا على نسخة Postgres معزولة بمخطط الجداول الـ54 ومنح Supabase الافتراضية ثم 04+05+06 (إعادة تطبيق 05/06 للتحقق من idempotency). اللصق الحي المتبقي موثق أعلاه.
2. المصفوفة جدولًا جدولًا: 7+17+30=54، وDELETE موجود على التشغيلية فقط، وroles/permissions/audit_logs خارج كتابة التطبيق.
3. منح anon/authenticated/service_role القائمة معالجة صراحة في §2 من السكربت مع تبرير بقاء service_role.
4. الدفع إلى مستودع Farisatif/UniAxis: `supabase/05_access_policies.sql` + هذه الوثيقة.

## نتائج اختبار الامتيازات المنفذ (نسخة معزولة، 2026-12-16)

- tables=54، rls_off=0، anon/PUBLIC grants=0، authenticated write grants (INSERT/DELETE/TRUNCATE)=0، UPDATE فقط على device_registrations,notifications,users.
- uniaxis_app: يغطي 54 جدولًا، DELETE على جداول السجلات=0.
- uniaxis_reports: كتابة=0، منح على جداول حساسة=0.
- PASS anon_read_users denied؛ PASS reports_select allowed؛ PASS reports_update denied؛ PASS reports_audit denied؛ PASS app_delete_records denied؛ PASS app_delete_operational allowed؛ PASS app_insert_roles denied.

## حماية بيانات الاعتماد وحدود

بيانات الاتصال في متغيرات بيئة الخادم فقط (`.env.example`: مفتاح service_role بلا بادئة NEXT_PUBLIC)، ولا كلمات مرور في السكربت أو المستودع، والأدوار NOLOGIN. سياسات السكرتارية/المشرف تنتظر حسم أدوار SRS (خمسة أم ستة)، وPK-01 لا يُلمس.

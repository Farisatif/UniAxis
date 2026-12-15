# عزل بيانات الأقسام — تنفيذ إداري واختبار تسرب

**المهمة:** عزل بيانات الأقسام (مستحقة 2026-12-15) — تنفيذ مدير بأمر فارس 2026-12-16 01:27 عدن بعد إرجاع جزء عبدالرحمن الوصابي محاولة 1 وقبول Abduisalam nasser دون تقديم.
**السكربت:** `supabase/06_department_isolation.sql` فوق `04_rls.sql` و`05_access_policies.sql`.
**حالة التطبيق الحي — صريحة:** أساس RLS مطبق حيًا منذ 2026-12-13 (54/54، 74 سياسة). سكربت 06 لم يُلصق بعد في SQL Editor بمشروع UniAxis (ref zvlmbemqkfpqrrutoqdh) لغياب موصّل/كلمة مرور قاعدة؛ الطريق الحي جلسة SQL Editor بالمتصفح. لا يُدَّعى تطبيق لم يحدث، والإتمام الإداري بعد اللصق والتحقق الحي. PK-01 (معنى user_roles.scope_id) مفتوح عند فارس ولم يُفسَّر؛ الانتماء من user_departments الصريح. مطالبة app_role غير صادرة بعد فسياسات الدور خاملة والرفض افتراضي آمن؛ عزل القسم يعمل بمطالبة sub. سياسات السكرتارية/المشرف/رئيس القسم تنتظر حسم أدوار SRS (5 أم 6).

## آلية التقييد المصححة

سياسة `dept_isolation` **RESTRICTIVE** (تُجمع AND) على 30 جدولًا خاضعًا، لا متساهلة تُجمع OR. دوال اشتقاق `SECURITY DEFINER` بـsearch_path مثبّت حتى لا تخضع سلاسل الاشتقاق لـRLS الجداول الوسيطة وتعود فارغة. مدير النظام وحده يتجاوز (`app_role='admin'` داخل شرط التقييدية نفسها)، وservice_role يتجاوز RLS بتصميم Supabase خادميًا فقط. أُضيفت قراءة `dept_member_select` المتساهلة لحامل sub على الجداول الخاضعة — كشفها الاختبار: بلا بها الحجوزات وخيارات الاستطلاع محجوبة كليًا عن غير المدير — والتقييدية تحصرها بقسم المستخدم.

## الجداول الخاضعة (30) وقاعدة اشتقاقها

- department_id مباشر: academic_programs, courses, rooms, attendance_policies, schedule_polls, user_departments.
- عبر المقرر/الشعبة: course_sections, lectures, exams, student_enrollments, instructor_assignments.
- عبر المحاضرة: attendance_sessions, instructor_attendances. عبر الامتحان: exam_student_assignments, exam_invigilators.
- عبر الاستطلاع: poll_options, poll_votes, poll_results, schedule_approvals.
- عبر القاعة: room_availabilities. عبر جلسة الحضور وسجلها: attendance_tokens, attendance_records, attendance_revisions, absence_excuses, attendance_appeals.
- عبر الحجز: room_booking_revisions. مرجعان قسميان معًا (كل حاضر داخل القسم): room_bookings, exam_room_assignments.
- الأشخاص عبر user_departments: students, instructors. حدّ موثق: شخص بلا صف انتماء لا يرى ملفه الذاتي حتى يُسند لقسم؛ المدير يتجاوز.

## المستثناة (24) ومبررها

roles/permissions/role_permissions (تعريفات عامة)، academic_departments (مرجعية)، academic_years/academic_terms (تقويم مشترك)، users/user_roles (هوية ذاتية؛ نطاق user_roles معلّق PK-01)، user_sessions/external_identities/device_registrations/notifications/notification_deliveries (ذاتية)، report_jobs/export_artifacts/data_import_jobs/backup_jobs (وظائف نظام/طالب)، audit_logs/audit_changes/system_settings (تدقيق/إعدادات للمدير وservice_role)، sync_operations/sync_checkpoints/sync_conflicts/data_versions (مزامنة ذاتية/نظامية).

## نتائج اختبار التسرب المنفذ (نسخة Postgres معزولة، قسمان وحسابان، 2026-12-16)

طُبّق مخطط 54 جدولًا بمنح Supabase الافتراضية وبيانات قسمين، ثم 04+05+06 وإعادة 05/06 (idempotent، rc=0 كلها). السياسات: 136 إجمالًا، dept_isolation تقييدية=30.

- مستخدم قسم A (authenticated + sub): courses مرئي=1 وعابر=0، enrollments=1، attendance_records=1، rooms=1، room_bookings=1، poll_options=1، students=1، users=1 (ذاتي)، audit_logs=0.
- تعديل عابر على courses: مرفوض (امتياز authenticated بلا UPDATE). إدخال مقرر بقسم آخر: PASS denied.
- مستخدم قسم B مرآة: courses=1 وعابر=0، records=1 — العزل بالاتجاهين، ومسار الربط والتجميعي محصوران بصفوف القسم نفسه.
- بلا مطالبات: courses=0. بمطالبة admin: courses=2 وrecords=2 — تجاوز المدير وحده.
- anon: قراءة users مرفوضة بالامتياز أصلًا (منح anon=0 بعد 05).

## إغلاق بنود الإرجاع الأربعة

1. اختبار تسرب منفذ بحسابين من قسمين (قراءة/تعديل عابران + ربط + تجميعي)؛ اللصق الحي المتبقي موثق أعلاه وPK-01 بلا اختراع.
2. قائمة كاملة 30 خاضعًا + 24 مستثنى بمبرر، بلا تعميم.
3. الآلية RESTRICTIVE ودوال SECURITY DEFINER ضد فراغ RLS الوسيط.
4. الدفع إلى Farisatif/UniAxis: `supabase/06_department_isolation.sql` + هذه الوثيقة.

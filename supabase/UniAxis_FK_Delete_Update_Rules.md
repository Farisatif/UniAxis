# جدول قواعد الحذف والتعديل المعتمد لقاعدة بيانات UniAxis (`ON DELETE` / `ON UPDATE`)

- **المشروع:** `UniAxis` (PostgreSQL / Supabase).
- **المرجع الأساسي:** `supabase/01_foreign_keys.sql` (جميع العلاقات الـ 68 المباشرة).
- **ملفات التنفيذ والاختبار في المستودع:**
  - `supabase/05_fk_delete_update_rules.sql` — سكربت فرض القيود على القاعدة.
  - `supabase/05_fk_delete_update_test.sql` — سكربت التحقق الآمن (`BEGIN ... ROLLBACK`).

## 1. السياسة الأكاديمية الحاكمة (قاعدة الفريق)
1. **تفضيل التعطيل (`status`) على الحذف الفعلي:** الكيانات التاريخية الأساسية (`users`, `students`, `instructors`, `courses`, `academic_departments`, `academic_terms`, `rooms`) **لا تُحذف فيزيائياً** في بيئة الإنتاج، بل تُعطّل عبر حقل الحالة (`status = 'disabled' | 'inactive' | 'archived'`) للحفاظ على تكامل السجل الأكاديمي وأثر التدقيق.
2. **ثبات المفاتيح الأساسية (`ON UPDATE RESTRICT`):** جميع العلاقات الـ 68 تفرض `ON UPDATE RESTRICT` لمنع أي تعديل على معرّفات `UUID` المرجعية.
3. **حماية السجلات التاريخية من الحذف المتسلسل:** يُمنع `ON DELETE CASCADE` منعاً باتاً على أي جدول يحفظ حضوراً (`attendance_records`) أو اختبارات/نتائج (`exam_student_assignments`) أو أصواتاً مدلى بها (`poll_votes`) أو سجلات تدقيق (`audit_logs`).
4. **استثناء المسودات والبيانات التقنية العابرة (`CASCADE` / `SET NULL`):** يُسمح بالحذف المتسلسل فقط للكيانات التقنية التابعة أو خيارات التصويت قبل بدء التصويت (`poll_options` عند عدم وجود `poll_votes`، لأن `poll_votes` محمية بـ `RESTRICT` فتمنع حذف أي تصويت بدأ فعلياً).

## 2. جدول القواعد الكامل لجميع العلاقات الـ 68
| # | اسم القيد (`Constraint`) | الجدول الابن (`Child.Column`) | الجدول الأب (`Parent.Column`) | `ON UPDATE` | `ON DELETE` | المبرر الأكاديمي والتشغيلي |
| :---: | :--- | :--- | :--- | :---: | :---: | :--- |
| 1 | `fk_user_roles_users` | `user_roles.user_id` | `users.id` | `RESTRICT` | `RESTRICT` | المستخدم كيان تاريخي يُعطّل ولا يُحذف لحفظ أثر الصلاحيات. |
| 2 | `fk_user_roles_roles` | `user_roles.role_id` | `roles.id` | `RESTRICT` | `RESTRICT` | منع حذف دور نظامي مُسند لمستخدمين. |
| 3 | `fk_role_permissions_roles` | `role_permissions.role_id` | `roles.id` | `RESTRICT` | `CASCADE` | تنظيف روابط صلاحيات الدور عند حذف دور غير مستخدم. |
| 4 | `fk_role_permissions_permissions` | `role_permissions.permission_id` | `permissions.id` | `RESTRICT` | `RESTRICT` | منع حذف صلاحية مرجعية مرتبطة بأدوار. |
| 5 | `fk_user_departments_users` | `user_departments.user_id` | `users.id` | `RESTRICT` | `RESTRICT` | حفظ تاريخ انتماء المستخدم للأقسام وتفضيل التعطيل. |
| 6 | `fk_user_departments_academic_departments` | `user_departments.department_id` | `academic_departments.id` | `RESTRICT` | `RESTRICT` | منع حذف قسم أكاديمي يضم أعضاء. |
| 7 | `fk_user_sessions_users` | `user_sessions.user_id` | `users.id` | `RESTRICT` | `CASCADE` | جلسات الدخول بيانات تقنية عابرة تابعة للحساب. |
| 8 | `fk_external_identities_users` | `external_identities.user_id` | `users.id` | `RESTRICT` | `CASCADE` | روابط الهوية الخارجية التابعة للحساب تُحذف تبعاً له. |
| 9 | `fk_students_users` | `students.user_id` | `users.id` | `RESTRICT` | `RESTRICT` | ملف الطالب كيان أكاديمي تاريخي لا يُحذف بحذف الحساب. |
| 10 | `fk_instructors_users` | `instructors.user_id` | `users.id` | `RESTRICT` | `RESTRICT` | ملف الدكتور كيان أكاديمي تاريخي لا يُحذف بحذف الحساب. |
| 11 | `fk_academic_programs_academic_departments` | `academic_programs.department_id` | `academic_departments.id` | `RESTRICT` | `RESTRICT` | حماية البرامج الأكاديمية التابعة للقسم. |
| 12 | `fk_academic_terms_academic_years` | `academic_terms.academic_year_id` | `academic_years.id` | `RESTRICT` | `RESTRICT` | حماية الفصول الدراسية المرتبطة بالعام الدراسي. |
| 13 | `fk_courses_academic_departments` | `courses.department_id` | `academic_departments.id` | `RESTRICT` | `RESTRICT` | المقرر كيان تاريخي يُعطّل ولا يُحذف مع القسم. |
| 14 | `fk_course_sections_courses` | `course_sections.course_id` | `courses.id` | `RESTRICT` | `RESTRICT` | منع حذف مقرر له شعب دراسية مسجلة. |
| 15 | `fk_course_sections_academic_terms` | `course_sections.term_id` | `academic_terms.id` | `RESTRICT` | `RESTRICT` | منع حذف فصل دراسي مرتبط بشعب مقررات. |
| 16 | `fk_student_enrollments_students` | `student_enrollments.student_id` | `students.id` | `RESTRICT` | `RESTRICT` | منع حذف طالب مسجل في مقررات دراسية. |
| 17 | `fk_student_enrollments_course_sections` | `student_enrollments.section_id` | `course_sections.id` | `RESTRICT` | `RESTRICT` | منع حذف شعبة دراسية مسجل فيها طلاب. |
| 18 | `fk_instructor_assignments_instructors` | `instructor_assignments.instructor_id` | `instructors.id` | `RESTRICT` | `RESTRICT` | منع حذف دكتور مسندة إليه شعب تدريسية. |
| 19 | `fk_instructor_assignments_course_sections` | `instructor_assignments.section_id` | `course_sections.id` | `RESTRICT` | `RESTRICT` | منع حذف شعبة مرتبطة بتكليفات تدريس. |
| 20 | `fk_lectures_course_sections` | `lectures.section_id` | `course_sections.id` | `RESTRICT` | `RESTRICT` | منع حذف شعبة لها محاضرات مجدولة أو منفذة. |
| 21 | `fk_lectures_instructors` | `lectures.instructor_id` | `instructors.id` | `RESTRICT` | `RESTRICT` | منع حذف دكتور مرتبط بمحاضرات في الجدول. |
| 22 | `fk_lectures_rooms` | `lectures.room_id` | `rooms.id` | `RESTRICT` | `SET NULL` | تصفير مرجع القاعة عند إلغائها مع بقاء سجل المحاضرة (إن كان العمود يقبل `NULL`). |
| 23 | `fk_attendance_sessions_lectures` | `attendance_sessions.lecture_id` | `lectures.id` | `RESTRICT` | `RESTRICT` | حماية جلسات التحضير المرتبطة بالمحاضرة. |
| 24 | `fk_attendance_tokens_attendance_sessions` | `attendance_tokens.session_id` | `attendance_sessions.id` | `RESTRICT` | `CASCADE` | رموز التحضير المؤقتة بيانات عابرة تابعة للجلسة. |
| 25 | `fk_attendance_records_attendance_sessions` | `attendance_records.session_id` | `attendance_sessions.id` | `RESTRICT` | `RESTRICT` | حماية سجلات حضور الطلاب التاريخية من الحذف المتسلسل. |
| 26 | `fk_attendance_records_students` | `attendance_records.student_id` | `students.id` | `RESTRICT` | `RESTRICT` | حماية سجل حضور الطالب؛ الطالب يُعطّل ولا يُحذف. |
| 27 | `fk_attendance_revisions_attendance_records` | `attendance_revisions.attendance_record_id` | `attendance_records.id` | `RESTRICT` | `RESTRICT` | سجل تعديلات الحضور أثر تدقيقي غير قابل للحذف. |
| 28 | `fk_attendance_revisions_users` | `attendance_revisions.changed_by` | `users.id` | `RESTRICT` | `RESTRICT` | حفظ هوية مُعدّل سجل الحضور. |
| 29 | `fk_absence_excuses_attendance_records` | `absence_excuses.attendance_record_id` | `attendance_records.id` | `RESTRICT` | `RESTRICT` | حماية أعذار الغياب المرتبطة بسجل الحضور. |
| 30 | `fk_absence_excuses_users` | `absence_excuses.submitted_by` | `users.id` | `RESTRICT` | `RESTRICT` | حفظ هوية مقدم عذر الغياب. |
| 31 | `fk_attendance_appeals_attendance_records` | `attendance_appeals.attendance_record_id` | `attendance_records.id` | `RESTRICT` | `RESTRICT` | حماية تظلمات الحضور المرتبطة بسجل الحضور. |
| 32 | `fk_attendance_appeals_users` | `attendance_appeals.submitted_by` | `users.id` | `RESTRICT` | `RESTRICT` | حفظ هوية مقدم التظلم. |
| 33 | `fk_attendance_policies_academic_departments` | `attendance_policies.department_id` | `academic_departments.id` | `RESTRICT` | `RESTRICT` | منع حذف قسم لديه سياسات حضور معتمدة. |
| 34 | `fk_instructor_attendances_lectures` | `instructor_attendances.lecture_id` | `lectures.id` | `RESTRICT` | `RESTRICT` | حماية سجل حضور الدكتور للمحاضرة. |
| 35 | `fk_instructor_attendances_instructors` | `instructor_attendances.instructor_id` | `instructors.id` | `RESTRICT` | `RESTRICT` | حماية السجل التاريخي لحضور الدكتور. |
| 36 | `fk_rooms_academic_departments` | `rooms.department_id` | `academic_departments.id` | `RESTRICT` | `RESTRICT` | منع حذف قسم تتبعه قاعات ومعامل. |
| 37 | `fk_room_availabilities_rooms` | `room_availabilities.room_id` | `rooms.id` | `RESTRICT` | `CASCADE` | أوقات إتاحة القاعة إعدادات تابعة للقاعة عند خلوها من الحجوزات. |
| 38 | `fk_room_bookings_rooms` | `room_bookings.room_id` | `rooms.id` | `RESTRICT` | `RESTRICT` | منع حذف قاعة عليها حجوزات مسجلة. |
| 39 | `fk_room_bookings_lectures` | `room_bookings.lecture_id` | `lectures.id` | `RESTRICT` | `SET NULL` | حفظ واقعة حجز القاعة مع تصفير مرجع المحاضرة الملغاة (إن كان العمود يقبل `NULL`). |
| 40 | `fk_room_bookings_users` | `room_bookings.created_by` | `users.id` | `RESTRICT` | `RESTRICT` | حفظ هوية منشئ حجز القاعة. |
| 41 | `fk_room_booking_revisions_room_bookings` | `room_booking_revisions.booking_id` | `room_bookings.id` | `RESTRICT` | `RESTRICT` | سجل تعديلات الحجز أثر تدقيقي محمي. |
| 42 | `fk_room_booking_revisions_users` | `room_booking_revisions.changed_by` | `users.id` | `RESTRICT` | `RESTRICT` | حفظ هوية مُعدّل الحجز. |
| 43 | `fk_exams_course_sections` | `exams.section_id` | `course_sections.id` | `RESTRICT` | `RESTRICT` | منع حذف شعبة مرتبطة باختبارات. |
| 44 | `fk_exam_room_assignments_exams` | `exam_room_assignments.exam_id` | `exams.id` | `RESTRICT` | `RESTRICT` | منع حذف اختبار له توزيع قاعات معتمد. |
| 45 | `fk_exam_room_assignments_rooms` | `exam_room_assignments.room_id` | `rooms.id` | `RESTRICT` | `RESTRICT` | منع حذف قاعة مخصصة لاختبار. |
| 46 | `fk_exam_student_assignments_exams` | `exam_student_assignments.exam_id` | `exams.id` | `RESTRICT` | `RESTRICT` | حماية سجلات جلوس ونتائج الطلاب في الاختبار من الحذف المتسلسل. |
| 47 | `fk_exam_student_assignments_students` | `exam_student_assignments.student_id` | `students.id` | `RESTRICT` | `RESTRICT` | حماية سجل اختبارات الطالب التاريخي. |
| 48 | `fk_exam_student_assignments_rooms` | `exam_student_assignments.room_id` | `rooms.id` | `RESTRICT` | `SET NULL` | تصفير القاعة عند إعادة التوزيع دون المساس بسجل جلوس الطالب. |
| 49 | `fk_exam_invigilators_exams` | `exam_invigilators.exam_id` | `exams.id` | `RESTRICT` | `RESTRICT` | حماية سجل مراقبي الاختبار. |
| 50 | `fk_exam_invigilators_instructors` | `exam_invigilators.instructor_id` | `instructors.id` | `RESTRICT` | `RESTRICT` | منع حذف دكتور مكلف بمراقبة اختبار. |
| 51 | `fk_schedule_polls_academic_departments` | `schedule_polls.department_id` | `academic_departments.id` | `RESTRICT` | `RESTRICT` | منع حذف قسم مرتبط باستطلاعات جداول. |
| 52 | `fk_schedule_polls_academic_terms` | `schedule_polls.term_id` | `academic_terms.id` | `RESTRICT` | `RESTRICT` | منع حذف فصل دراسي مرتبط باستطلاعات جداول. |
| 53 | `fk_poll_options_schedule_polls` | `poll_options.poll_id` | `schedule_polls.id` | `RESTRICT` | `CASCADE` | حذف تصويت مسودة بلا أصوات يتسلسل لخياراته؛ أما إذا وُجدت أصوات فيمنعه `FK #54`. |
| 54 | `fk_poll_votes_schedule_polls` | `poll_votes.poll_id` | `schedule_polls.id` | `RESTRICT` | `RESTRICT` | حماية الأصوات المدلى بها من الحذف المتسلسل لأي تصويت بدأ فعلياً. |
| 55 | `fk_poll_votes_students` | `poll_votes.student_id` | `students.id` | `RESTRICT` | `RESTRICT` | حماية سجل تصويت الطالب التاريخي. |
| 56 | `fk_poll_votes_poll_options` | `poll_votes.option_id` | `poll_options.id` | `RESTRICT` | `RESTRICT` | منع حذف خيار تصويت أدلى الطلاب بأصواتهم عليه. |
| 57 | `fk_poll_results_schedule_polls` | `poll_results.poll_id` | `schedule_polls.id` | `RESTRICT` | `CASCADE` | ملخص النتائج المحسوب تابع للتصويت (محمي بـ `RESTRICT` على `poll_votes`). |
| 58 | `fk_schedule_approvals_schedule_polls` | `schedule_approvals.poll_id` | `schedule_polls.id` | `RESTRICT` | `RESTRICT` | اعتماد الجدول وثيقة أكاديمية تمنع حذف التصويت المعتمد. |
| 59 | `fk_schedule_approvals_users` | `schedule_approvals.approved_by` | `users.id` | `RESTRICT` | `RESTRICT` | حفظ هوية المسؤول الذي اعتمد الجدول. |
| 60 | `fk_notification_deliveries_notifications` | `notification_deliveries.notification_id` | `notifications.id` | `RESTRICT` | `CASCADE` | سجلات محاولات الإرسال التقنية تابعة للإشعار. |
| 61 | `fk_report_jobs_users` | `report_jobs.requested_by` | `users.id` | `RESTRICT` | `RESTRICT` | حفظ هوية طالب التقرير في سجل العمليات. |
| 62 | `fk_export_artifacts_report_jobs` | `export_artifacts.report_job_id` | `report_jobs.id` | `RESTRICT` | `CASCADE` | ملفات التصدير المولّدة مخرجات عابرة تابعة لمهمة التقرير. |
| 63 | `fk_audit_logs_users` | `audit_logs.actor_id` | `users.id` | `RESTRICT` | `RESTRICT` | سجل التدقيق الأمني غير قابل للحذف أو الفقدان. |
| 64 | `fk_audit_changes_audit_logs` | `audit_changes.audit_log_id` | `audit_logs.id` | `RESTRICT` | `RESTRICT` | تفاصيل التغييرات التدقيقية محمية مع سجل التدقيق الأب. |
| 65 | `fk_data_import_jobs_users` | `data_import_jobs.requested_by` | `users.id` | `RESTRICT` | `RESTRICT` | حفظ هوية منفذ عملية استيراد البيانات. |
| 66 | `fk_sync_operations_users` | `sync_operations.user_id` | `users.id` | `RESTRICT` | `RESTRICT` | حفظ سجل عمليات المزامنة المرتبطة بالمستخدم. |
| 67 | `fk_sync_conflicts_sync_operations` | `sync_conflicts.operation_id` | `sync_operations.id` | `RESTRICT` | `CASCADE` | سجل تعارض المزامنة جزء تابع لعملية المزامنة نفسها. |
| 68 | `fk_device_registrations_users` | `device_registrations.user_id` | `users.id` | `RESTRICT` | `CASCADE` | تسجيلات الأجهزة للإشعارات بيانات تقنية عابرة تابعة للحساب. |

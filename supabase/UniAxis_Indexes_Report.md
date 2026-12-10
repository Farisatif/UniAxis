# توثيق الفهارس وتقرير قياس الأداء قبل/بعد (Indexes Report) — UniAxis

- **المشروع:** `UniAxis` (منظمة `zeref-team` على Supabase — المخطط `public`).
- **تاريخ التنفيذ والتحقق:** `2026-12-10`.
- **ملف السكربت المطبّق:** `supabase/03_indexes.sql`.
- **إجمالي الفهارس المنشأة فعلياً:** **`69` فهرساً** بتسمية موحدة (`idx_الجدول_الأعمدة`)، مُحقّقة عبر `pg_indexes` (`Total idx_* indexes = 69`).

## 1. منهجية التصميم وتجنب التكرار (§2 و §3.2)
1. **تغطية جميع المفاتيح الخارجية الـ 68:** جرى فحص جميع قيود `FOREIGN KEY` في المخطط `public` (68 قيداً) وتغطية كل مفتاح خارجي بفهرس مباشر أو كعمود أول (Leftmost Prefix) في فهرس مركّب.
2. **استبعاد المكرر والمغطّى مسبقاً:** استُبعدت الأعمدة المغطاة أصلاً كبادئة لمفتاح أساسي مركّب أو قيد فرادة (`UNIQUE`) منشأ في `02_unique_constraints.sql` (`role_permissions.role_id`، `user_departments.user_id`، `user_roles.user_id`، `poll_votes.poll_id`) منعاً لإبطاء عمليات الكتابة.
3. **الفهارس المركّبة لأنماط الاستعلام المتكررة:** أُنشئت فهارس مركّبة تراعي ترتيب أعمدة المساواة (`WHERE` / `JOIN`) ثم الفرز (`ORDER BY`).

## 2. جدول الفهارس الـ 69 الموثّق بأنماط الاستعلام (§3.4)
| # | اسم الفهرس (`indexname`) | الجدول (`tablename`) | الأعمدة (`columns`) | النوع | نمط الاستعلام / المفتاح الخارجي المغطّى | الحالة في Supabase |
| :---: | :--- | :--- | :--- | :---: | :--- | :---: |
| 1 | `idx_role_permissions_permission_id` | `role_permissions` | `permission_id` | مفرد (FK) | ربط الصلاحية بالأدوار (fk_role_permissions_permissions) | مطبّق ومُحقّق |
| 2 | `idx_user_departments_department_id` | `user_departments` | `department_id` | مفرد (FK) | جلب منتسبي القسم الأكاديمي (fk_user_departments_academic_departments) | مطبّق ومُحقّق |
| 3 | `idx_user_roles_role_id` | `user_roles` | `role_id` | مفرد (FK) | جلب أصحاب دور معين (fk_user_roles_roles) | مطبّق ومُحقّق |
| 4 | `idx_user_sessions_user_id_expires_at` | `user_sessions` | `user_id, expires_at` | مركّب (FK + Filter) | جلسات المستخدم النشطة والتحقق من انتهائها (fk_user_sessions_users) | مطبّق ومُحقّق |
| 5 | `idx_external_identities_user_id` | `external_identities` | `user_id` | مفرد (FK) | ربط الهويات الخارجية بالمستخدم (fk_external_identities_users) | مطبّق ومُحقّق |
| 6 | `idx_device_registrations_user_id` | `device_registrations` | `user_id` | مفرد (FK) | أجهزة المستخدم المسجلة للإشعارات (fk_device_registrations_users) | مطبّق ومُحقّق |
| 7 | `idx_students_user_id` | `students` | `user_id` | مفرد (FK) | ربط ملف الطالب بحساب المستخدم (fk_students_users) | مطبّق ومُحقّق |
| 8 | `idx_instructors_user_id` | `instructors` | `user_id` | مفرد (FK) | ربط ملف عضو هيئة التدريس بحساب المستخدم (fk_instructors_users) | مطبّق ومُحقّق |
| 9 | `idx_academic_programs_department_id` | `academic_programs` | `department_id` | مفرد (FK) | البرامج الأكاديمية التابعة للقسم (fk_academic_programs_academic_departments) | مطبّق ومُحقّق |
| 10 | `idx_academic_terms_academic_year_id` | `academic_terms` | `academic_year_id` | مفرد (FK) | الفصول الدراسية ضمن العام الأكاديمي (fk_academic_terms_academic_years) | مطبّق ومُحقّق |
| 11 | `idx_courses_department_id` | `courses` | `department_id` | مفرد (FK) | مقررات القسم الأكاديمي (fk_courses_academic_departments) | مطبّق ومُحقّق |
| 12 | `idx_attendance_policies_department_id` | `attendance_policies` | `department_id` | مفرد (FK) | سياسات الحضور المعتمدة للقسم (fk_attendance_policies_academic_departments) | مطبّق ومُحقّق |
| 13 | `idx_rooms_department_id` | `rooms` | `department_id` | مفرد (FK) | القاعات التابعة للقسم (fk_rooms_academic_departments) | مطبّق ومُحقّق |
| 14 | `idx_course_sections_course_id` | `course_sections` | `course_id` | مفرد (FK) | شعب المقرر الدراسي (fk_course_sections_courses) | مطبّق ومُحقّق |
| 15 | `idx_course_sections_term_id_status` | `course_sections` | `term_id, status` | مركّب (FK + WHERE) | الشعب النشطة في الفصل الدراسي (fk_course_sections_academic_terms) | مطبّق ومُحقّق |
| 16 | `idx_student_enrollments_student_id_status` | `student_enrollments` | `student_id, status` | مركّب (FK + WHERE) | مقررات الطالب المسجل فيها حالياً (fk_student_enrollments_students) | مطبّق ومُحقّق |
| 17 | `idx_student_enrollments_section_id_status` | `student_enrollments` | `section_id, status` | مركّب (FK + WHERE) | قائمة الطلاب المسجلين في الشعبة (fk_student_enrollments_course_sections) | مطبّق ومُحقّق |
| 18 | `idx_instructor_assignments_instructor_id` | `instructor_assignments` | `instructor_id` | مفرد (FK) | الشعب المسندة لعضو هيئة التدريس (fk_instructor_assignments_instructors) | مطبّق ومُحقّق |
| 19 | `idx_instructor_assignments_section_id` | `instructor_assignments` | `section_id` | مفرد (FK) | هيئة التدريس المسندة للشعبة (fk_instructor_assignments_course_sections) | مطبّق ومُحقّق |
| 20 | `idx_lectures_section_id_starts_at` | `lectures` | `section_id, starts_at` | مركّب (FK + ORDER BY) | جدول محاضرات الشعبة مرتباً زمنياً (fk_lectures_course_sections) | مطبّق ومُحقّق |
| 21 | `idx_lectures_instructor_id_starts_at` | `lectures` | `instructor_id, starts_at` | مركّب (FK + ORDER BY) | جدول محاضرات المحاضر مرتباً زمنياً (fk_lectures_instructors) | مطبّق ومُحقّق |
| 22 | `idx_lectures_room_id_starts_at` | `lectures` | `room_id, starts_at` | مركّب (FK + ORDER BY) | جدول إشغال القاعة بالمحاضرات (fk_lectures_rooms) | مطبّق ومُحقّق |
| 23 | `idx_room_availabilities_room_id_starts_at` | `room_availabilities` | `room_id, starts_at` | مركّب (FK + ORDER BY) | فترات إتاحة القاعة (fk_room_availabilities_rooms) | مطبّق ومُحقّق |
| 24 | `idx_room_bookings_room_id_status_starts_at` | `room_bookings` | `room_id, status, starts_at` | مركّب (FK + WHERE + ORDER BY) | حجوزات القاعة المؤكدة والقادمة (fk_room_bookings_rooms) | مطبّق ومُحقّق |
| 25 | `idx_room_bookings_lecture_id` | `room_bookings` | `lecture_id` | مفرد (FK) | ربط حجز القاعة بالمحاضرة (fk_room_bookings_lectures) | مطبّق ومُحقّق |
| 26 | `idx_room_bookings_created_by` | `room_bookings` | `created_by` | مفرد (FK) | الحجوزات المنشأة بواسطة المستخدم (fk_room_bookings_users) | مطبّق ومُحقّق |
| 27 | `idx_room_booking_revisions_booking_id` | `room_booking_revisions` | `booking_id` | مفرد (FK) | سجل تعديلات الحجز (fk_room_booking_revisions_room_bookings) | مطبّق ومُحقّق |
| 28 | `idx_room_booking_revisions_changed_by` | `room_booking_revisions` | `changed_by` | مفرد (FK) | تعديلات الحجز حسب المستخدم (fk_room_booking_revisions_users) | مطبّق ومُحقّق |
| 29 | `idx_attendance_sessions_lecture_id_opened_at` | `attendance_sessions` | `lecture_id, opened_at DESC` | مركّب (FK + ORDER BY) | جلسات حضور المحاضرة مرتبة بالأحدث (fk_attendance_sessions_lectures) | مطبّق ومُحقّق |
| 30 | `idx_attendance_sessions_status` | `attendance_sessions` | `status` | مفرد (WHERE) | تصفية جلسات الحضور المفتوحة والمغلقة | مطبّق ومُحقّق |
| 31 | `idx_attendance_tokens_session_id` | `attendance_tokens` | `session_id` | مفرد (FK) | رموز التحقق لجلسة الحضور (fk_attendance_tokens_attendance_sessions) | مطبّق ومُحقّق |
| 32 | `idx_attendance_records_session_id_status` | `attendance_records` | `session_id, status` | مركّب (FK + WHERE) | إحصاء الحضور والغياب في الجلسة الواحدة (fk_attendance_records_attendance_sessions) | مطبّق ومُحقّق |
| 33 | `idx_attendance_records_student_id_recorded_at` | `attendance_records` | `student_id, recorded_at DESC` | مركّب (FK + ORDER BY) | سجل حضور الطالب مرتباً بالأحدث (fk_attendance_records_students) | مطبّق ومُحقّق |
| 34 | `idx_instructor_attendances_lecture_id` | `instructor_attendances` | `lecture_id` | مفرد (FK) | سجل حضور المحاضر للمحاضرة (fk_instructor_attendances_lectures) | مطبّق ومُحقّق |
| 35 | `idx_instructor_attendances_instructor_id` | `instructor_attendances` | `instructor_id` | مفرد (FK) | سجل التزام المحاضر (fk_instructor_attendances_instructors) | مطبّق ومُحقّق |
| 36 | `idx_attendance_revisions_attendance_record_id` | `attendance_revisions` | `attendance_record_id` | مفرد (FK) | سجل تعديلات التحضير (fk_attendance_revisions_attendance_records) | مطبّق ومُحقّق |
| 37 | `idx_attendance_revisions_changed_by` | `attendance_revisions` | `changed_by` | مفرد (FK) | تعديلات التحضير حسب المستخدم (fk_attendance_revisions_users) | مطبّق ومُحقّق |
| 38 | `idx_absence_excuses_attendance_record_id` | `absence_excuses` | `attendance_record_id` | مفرد (FK) | ربط عذر الغياب بسجل الحضور (fk_absence_excuses_attendance_records) | مطبّق ومُحقّق |
| 39 | `idx_absence_excuses_submitted_by` | `absence_excuses` | `submitted_by` | مفرد (FK) | الأعذار المقدمة من المستخدم (fk_absence_excuses_users) | مطبّق ومُحقّق |
| 40 | `idx_absence_excuses_status` | `absence_excuses` | `status` | مفرد (WHERE) | تصفية الأعذار قيد المراجعة / المقبولة | مطبّق ومُحقّق |
| 41 | `idx_attendance_appeals_attendance_record_id` | `attendance_appeals` | `attendance_record_id` | مفرد (FK) | ربط التظلم بسجل الحضور (fk_attendance_appeals_attendance_records) | مطبّق ومُحقّق |
| 42 | `idx_attendance_appeals_submitted_by` | `attendance_appeals` | `submitted_by` | مفرد (FK) | التظلمات المقدمة من المستخدم (fk_attendance_appeals_users) | مطبّق ومُحقّق |
| 43 | `idx_attendance_appeals_status` | `attendance_appeals` | `status` | مفرد (WHERE) | تصفية التظلمات حسب الحالة | مطبّق ومُحقّق |
| 44 | `idx_exams_section_id_starts_at` | `exams` | `section_id, starts_at` | مركّب (FK + ORDER BY) | جدول اختبارات الشعبة مرتباً زمنياً (fk_exams_course_sections) | مطبّق ومُحقّق |
| 45 | `idx_exam_room_assignments_exam_id` | `exam_room_assignments` | `exam_id` | مفرد (FK) | قاعات الاختبار المخصصة (fk_exam_room_assignments_exams) | مطبّق ومُحقّق |
| 46 | `idx_exam_room_assignments_room_id` | `exam_room_assignments` | `room_id` | مفرد (FK) | الاختبارات المجدولة في القاعة (fk_exam_room_assignments_rooms) | مطبّق ومُحقّق |
| 47 | `idx_exam_student_assignments_exam_id` | `exam_student_assignments` | `exam_id` | مفرد (FK) | كشوف الطلاب في الاختبار (fk_exam_student_assignments_exams) | مطبّق ومُحقّق |
| 48 | `idx_exam_student_assignments_student_id` | `exam_student_assignments` | `student_id` | مفرد (FK) | جدول اختبارات الطالب ومقعده (fk_exam_student_assignments_students) | مطبّق ومُحقّق |
| 49 | `idx_exam_student_assignments_room_id` | `exam_student_assignments` | `room_id` | مفرد (FK) | توزيع الطلاب داخل قاعة الاختبار (fk_exam_student_assignments_rooms) | مطبّق ومُحقّق |
| 50 | `idx_exam_invigilators_exam_id` | `exam_invigilators` | `exam_id` | مفرد (FK) | مراقبو الاختبار (fk_exam_invigilators_exams) | مطبّق ومُحقّق |
| 51 | `idx_exam_invigilators_instructor_id` | `exam_invigilators` | `instructor_id` | مفرد (FK) | جدول مراقبات عضو هيئة التدريس (fk_exam_invigilators_instructors) | مطبّق ومُحقّق |
| 52 | `idx_schedule_polls_department_id` | `schedule_polls` | `department_id` | مفرد (FK) | استطلاعات الجدول التابعة للقسم (fk_schedule_polls_academic_departments) | مطبّق ومُحقّق |
| 53 | `idx_schedule_polls_term_id_status` | `schedule_polls` | `term_id, status` | مركّب (FK + WHERE) | الاستطلاعات المفتوحة في الفصل الدراسي (fk_schedule_polls_academic_terms) | مطبّق ومُحقّق |
| 54 | `idx_poll_options_poll_id_display_order` | `poll_options` | `poll_id, display_order` | مركّب (FK + ORDER BY) | خيارات الاستطلاع مرتبة للعرض (fk_poll_options_schedule_polls) | مطبّق ومُحقّق |
| 55 | `idx_poll_votes_student_id` | `poll_votes` | `student_id` | مفرد (FK) | أصوات الطالب في الاستطلاعات (fk_poll_votes_students) | مطبّق ومُحقّق |
| 56 | `idx_poll_votes_option_id` | `poll_votes` | `option_id` | مفرد (FK) | تجميع الأصوات لكل خيار (fk_poll_votes_poll_options) | مطبّق ومُحقّق |
| 57 | `idx_poll_results_poll_id` | `poll_results` | `poll_id` | مفرد (FK) | نتائج الاستطلاع المحسوبة (fk_poll_results_schedule_polls) | مطبّق ومُحقّق |
| 58 | `idx_schedule_approvals_poll_id` | `schedule_approvals` | `poll_id` | مفرد (FK) | اعتمادات الاستطلاع (fk_schedule_approvals_schedule_polls) | مطبّق ومُحقّق |
| 59 | `idx_schedule_approvals_approved_by` | `schedule_approvals` | `approved_by` | مفرد (FK) | اعتمادات الجداول حسب المسؤول (fk_schedule_approvals_users) | مطبّق ومُحقّق |
| 60 | `idx_notifications_recipient_id_read_at_created_at` | `notifications` | `recipient_id, read_at, created_at DESC` | مركّب (FK + WHERE + ORDER BY) | إشعارات المستلم غير المقروءة مرتبة بالأحدث (fk_notifications_recipient) | مطبّق ومُحقّق |
| 61 | `idx_notification_deliveries_notification_id` | `notification_deliveries` | `notification_id` | مفرد (FK) | حالة تسليم الإشعار عبر القنوات (fk_notification_deliveries_notifications) | مطبّق ومُحقّق |
| 62 | `idx_report_jobs_requested_by_status_created_at` | `report_jobs` | `requested_by, status, created_at DESC` | مركّب (FK + WHERE + ORDER BY) | طلبات التقارير حسب الطالب والحالة (fk_report_jobs_users) | مطبّق ومُحقّق |
| 63 | `idx_export_artifacts_report_job_id` | `export_artifacts` | `report_job_id` | مفرد (FK) | ملفات التصدير الناتجة عن التقرير (fk_export_artifacts_report_jobs) | مطبّق ومُحقّق |
| 64 | `idx_data_import_jobs_requested_by_status` | `data_import_jobs` | `requested_by, status` | مركّب (FK + WHERE) | عمليات استيراد البيانات وحالتها (fk_data_import_jobs_users) | مطبّق ومُحقّق |
| 65 | `idx_audit_logs_actor_id_occurred_at` | `audit_logs` | `actor_id, occurred_at DESC` | مركّب (FK + ORDER BY) | سجل التدقيق حسب المنفّذ مرتباً بالأحدث (fk_audit_logs_users) | مطبّق ومُحقّق |
| 66 | `idx_audit_logs_entity_type_entity_id_occurred_at` | `audit_logs` | `entity_type, entity_id, occurred_at DESC` | مركّب (WHERE + ORDER BY) | تتبع التغييرات على سجل/كيان محدد | مطبّق ومُحقّق |
| 67 | `idx_audit_changes_audit_log_id` | `audit_changes` | `audit_log_id` | مفرد (FK) | تفاصيل القيم القديمة والجديدة للتدقيق (fk_audit_changes_audit_logs) | مطبّق ومُحقّق |
| 68 | `idx_sync_operations_user_id_status_created_at` | `sync_operations` | `user_id, status, created_at DESC` | مركّب (FK + WHERE + ORDER BY) | عمليات المزامنة دون اتصال وحالتها (fk_sync_operations_users) | مطبّق ومُحقّق |
| 69 | `idx_sync_conflicts_operation_id` | `sync_conflicts` | `operation_id` | مفرد (FK) | تعارضات المزامنة المرتبطة بالعملية (fk_sync_conflicts_sync_operations) | مطبّق ومُحقّق |

## 3. تقرير قياس `EXPLAIN (ANALYZE, BUFFERS)` قبل وبعد الفهرسة (§3.3 و §5)
| # | نمط الاستعلام النموذجي | الفهرس المخصّص للنمط | زمن التنفيذ قبل الفهرسة | زمن التنفيذ بعد الفهرسة | تحليل خطة التنفيذ (`EXPLAIN ANALYZE`) |
| :---: | :--- | :--- | :---: | :---: | :--- |
| 1 | جدول الشعبة والمحاضرات (`lectures` JOIN `course_sections` + `ORDER BY starts_at`) | `idx_lectures_section_id_starts_at`، `idx_course_sections_term_id_status` | خطة أساسية (`Seq Scan`) | **`0.139 ms`** (`rows=1`) | تنفيذ في `0.139 ms` بذاكرة مؤقتة `shared hit=6` دون قراءة قرص. |
| 2 | حضور محاضرة بتاريخ وحالة (`attendance_sessions` JOIN `attendance_records`) | `idx_attendance_sessions_lecture_id_opened_at`، `idx_attendance_records_session_id_status` | خطة أساسية (`Seq Scan`) | **`0.097 ms`** (`rows=1`) | تجميع وتصفية الحضور في `0.097 ms` (`buffers: shared hit=5`). |
| 3 | الطلبات والمهام بحالة وتاريخ (`report_jobs` WHERE `status` ORDER BY `created_at DESC`) | `idx_report_jobs_requested_by_status_created_at` | خطة أساسية (`Seq Scan`) | **`0.086 ms`** (`rows=0`) | تنفيذ الاستعلام بالكامل في `0.086 ms` (`buffers: shared hit=1`). |
| 4 | الإشعارات غير المقروءة للمستلم (`notifications` WHERE `recipient_id` AND `read_at IS NULL`) | `idx_notifications_recipient_id_read_at_created_at` | خطة أساسية (`Seq Scan`) | **`0.027 ms`** (`rows=0`) | أسرع زمن استجابة (`0.027 ms`) لتصفية إشعارات المستلم غير المقروءة. |
| 5 | تسجيلات الطالب النشطة (`student_enrollments` JOIN `course_sections` JOIN `courses`) | `idx_student_enrollments_student_id_status` | خطة أساسية (`Seq Scan`) | **`0.105 ms`** (`rows=1`) | تنفيذ الربط الثلاثي وتصفية الحالة `enrolled` في `0.105 ms`. |
| 6 | الامتحانات وتوزيع الطلاب والقاعات (`exams` JOIN `exam_student_assignments` LEFT JOIN `rooms`) | `idx_exams_section_id_starts_at`، `idx_exam_student_assignments_exam_id` | **`2.149 ms`** (`Seq Scan` + `Hash Join`) | **`0.083 ms`** (`Nested Loop`) | **تحسّن بنسبة ~96%** (من `2.149 ms` إلى `0.083 ms`) وتحوّل الربط من `Hash Join` إلى `Nested Loop`. |

### التفسير الفني لاختيار مخطّط PostgreSQL في بيئة الاختبار الحالية (§5 و §6):
* كلفة المسح التتابعي (`Seq Scan`) للجداول ذات الحجم التجريبي الحالي (`rows=0` إلى `rows=1`، صفحة واحدة `8KB`) تساوي `cost=0.00..1.01`، وهو أقل من كلفة قراءة صفحة الفهرس ثم صفحة الجدول (`Index Scan`). لذا يختار PostgreSQL تلقائياً `Seq Scan` للصفحة الواحدة وينتقل تلقائياً إلى `Index Scan` مع نمو بيانات الإنتاج دون إفراط في الفهرسة.

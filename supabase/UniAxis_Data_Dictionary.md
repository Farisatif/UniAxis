# قاموس البيانات الشامل لجميع جداول وحقول نظام UniAxis (54 جدولاً / 268 حقلاً)

## 2. قاموس البيانات الشامل لجميع الجداول والحقول (54 جدولاً / 268 حقلاً)

### 2.1 جدول `absence_excuses` — [سجلات معاملات (Transactional)]
- **الوحدة:** 4. الحضور والغياب والأعذار والتظلمات | **الغرض:** طلبات أعذار الغياب المقدمة من الطلاب عن سجلات غياب محددة وحالة مراجعتها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `attendance_record_id` | `uuid` | نعم (NULL) | — | FK -> attendance_records(id) | مرجع إلى جدول attendance_records. |
| 3 | `submitted_by` | `uuid` | نعم (NULL) | — | FK -> users(id) | المستخدم الذي قدّم الطلب (users.id). |
| 4 | `reason` | `varchar(1000)` | نعم (NULL) | — | — | السبب أو المبرر النصي المرفق مع العملية. |
| 5 | `status` | `absence_excuse_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |

### 2.2 جدول `academic_departments` — [مرجعي (Reference)]
- **الوحدة:** 2. البنية الأكاديمية والمقررات والكادر | **الغرض:** الأقسام الأكاديمية في الجامعة (الرمز، الاسم، الحالة) وتمثل محور العزل المؤسسي.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `code` | `varchar(50)` | نعم (NULL) | — | UNIQUE | الرمز التعريفي المختصر. |
| 3 | `name` | `varchar(150)` | نعم (NULL) | — | — | الاسم الرسمي للكيان. |
| 4 | `status` | `department_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |

### 2.3 جدول `academic_programs` — [مرجعي (Reference)]
- **الوحدة:** 2. البنية الأكاديمية والمقررات والكادر | **الغرض:** البرامج والتخصصات الأكاديمية التابعة لكل قسم أكاديمي.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `department_id` | `uuid` | نعم (NULL) | — | FK -> academic_departments(id) | مرجع إلى جدول academic_departments. |
| 3 | `code` | `varchar(50)` | نعم (NULL) | — | — | الرمز التعريفي المختصر. |
| 4 | `name` | `varchar(200)` | نعم (NULL) | — | — | الاسم الرسمي للكيان. |

### 2.4 جدول `academic_terms` — [مرجعي (Reference)]
- **الوحدة:** 2. البنية الأكاديمية والمقررات والكادر | **الغرض:** الفصول الدراسية التابعة لكل سنة أكاديمية.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `academic_year_id` | `uuid` | نعم (NULL) | — | FK -> academic_years(id) | مرجع إلى جدول academic_years. |
| 3 | `name` | `varchar(100)` | نعم (NULL) | — | — | الاسم الرسمي للكيان. |
| 4 | `start_date` | `date` | نعم (NULL) | — | — | تاريخ البداية. |
| 5 | `end_date` | `date` | نعم (NULL) | — | — | تاريخ النهاية. |

### 2.5 جدول `academic_years` — [مرجعي (Reference)]
- **الوحدة:** 2. البنية الأكاديمية والمقررات والكادر | **الغرض:** السنوات الدراسية وتواريخ بدايتها ونهايتها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `name` | `varchar(50)` | نعم (NULL) | — | — | الاسم الرسمي للكيان. |
| 3 | `start_date` | `date` | نعم (NULL) | — | — | تاريخ البداية. |
| 4 | `end_date` | `date` | نعم (NULL) | — | — | تاريخ النهاية. |

### 2.6 جدول `attendance_appeals` — [سجلات معاملات (Transactional)]
- **الوحدة:** 4. الحضور والغياب والأعذار والتظلمات | **الغرض:** طلبات التظلم والاعتراض على رصد الحضور أو الغياب وحالة البت فيها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `attendance_record_id` | `uuid` | نعم (NULL) | — | FK -> attendance_records(id) | مرجع إلى جدول attendance_records. |
| 3 | `submitted_by` | `uuid` | نعم (NULL) | — | FK -> users(id) | المستخدم الذي قدّم الطلب (users.id). |
| 4 | `reason` | `varchar(1000)` | نعم (NULL) | — | — | السبب أو المبرر النصي المرفق مع العملية. |
| 5 | `status` | `attendance_appeal_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |

### 2.7 جدول `attendance_policies` — [مرجعي (Reference)]
- **الوحدة:** 4. الحضور والغياب والأعذار والتظلمات | **الغرض:** سياسات الحضور والتأخير وحدود الغياب المسموحة لكل قسم أكاديمي.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `department_id` | `uuid` | نعم (NULL) | — | FK -> academic_departments(id) | مرجع إلى جدول academic_departments. |
| 3 | `late_threshold` | `int4` | نعم (NULL) | — | CHECK (late_threshold >= 0) | حقل `late_threshold` في جدول `attendance_policies`. |
| 4 | `absence_limit` | `int4` | نعم (NULL) | — | CHECK (absence_limit >= 0) | حقل `absence_limit` في جدول `attendance_policies`. |
| 5 | `effective_from` | `timestamptz` | نعم (NULL) | — | — | حقل `effective_from` في جدول `attendance_policies`. |

### 2.8 جدول `attendance_records` — [سجلات معاملات (Transactional)]
- **الوحدة:** 4. الحضور والغياب والأعذار والتظلمات | **الغرض:** سجلات حضور وغياب الطلاب في كل جلسة تحضير مع توقيت التسجيل والاعتماد.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `session_id` | `uuid` | نعم (NULL) | — | FK -> attendance_sessions(id) | UNIQUE | UNIQUE | مرجع إلى جدول attendance_sessions. |
| 3 | `student_id` | `uuid` | نعم (NULL) | — | FK -> students(id) | UNIQUE | UNIQUE | مرجع إلى جدول students. |
| 4 | `status` | `attendance_record_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |
| 5 | `recorded_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني للحظة رصد الحدث. |
| 6 | `approved_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني للحظة الاعتماد. |

### 2.9 جدول `attendance_revisions` — [سجلات تدقيق (Audit/Log)]
- **الوحدة:** 4. الحضور والغياب والأعذار والتظلمات | **الغرض:** سجل التعديلات اليدوية على حالات حضور الطلاب وسبب التعديل ومن نفذه.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `attendance_record_id` | `uuid` | نعم (NULL) | — | FK -> attendance_records(id) | مرجع إلى جدول attendance_records. |
| 3 | `old_value` | `text` | نعم (NULL) | — | — | القيمة السابقة قبل التعديل. |
| 4 | `new_value` | `text` | نعم (NULL) | — | — | القيمة الجديدة بعد التعديل. |
| 5 | `changed_by` | `uuid` | نعم (NULL) | — | FK -> users(id) | المستخدم الذي أجرى التعديل (users.id). |
| 6 | `reason` | `varchar(1000)` | نعم (NULL) | — | — | السبب أو المبرر النصي المرفق مع العملية. |

### 2.10 جدول `attendance_sessions` — [سجلات معاملات (Transactional)]
- **الوحدة:** 4. الحضور والغياب والأعذار والتظلمات | **الغرض:** جلسات تحضير الطلاب المفتوحة أثناء المحاضرات ووقت فتحها وإغلاقها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `lecture_id` | `uuid` | نعم (NULL) | — | FK -> lectures(id) | مرجع إلى جدول lectures. |
| 3 | `opened_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لفتح الجلسة أو الاستطلاع. |
| 4 | `closed_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لإغلاق الجلسة. |
| 5 | `status` | `attendance_session_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |

### 2.11 جدول `attendance_tokens` — [سجلات معاملات (Transactional)]
- **الوحدة:** 4. الحضور والغياب والأعذار والتظلمات | **الغرض:** رموز التحقق المؤقتة (QR/Token Hash) المرتبطة بجلسة الحضور وصلاحيتها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `session_id` | `uuid` | نعم (NULL) | — | FK -> attendance_sessions(id) | مرجع إلى جدول attendance_sessions. |
| 3 | `token_hash` | `varchar(255)` | نعم (NULL) | — | — | حقل `token_hash` في جدول `attendance_tokens`. |
| 4 | `expires_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لانتهاء الصلاحية. |
| 5 | `revoked_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني للإلغاء (تعطيل منطقي). |

### 2.12 جدول `audit_changes` — [سجلات تدقيق (Audit/Log)]
- **الوحدة:** 8. المزامنة والتدقيق والإعدادات والنسخ | **الغرض:** تفاصيل القيم القديمة والجديدة لكل حقل تم تعديله ضمن سجل التدقيق.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `audit_log_id` | `uuid` | نعم (NULL) | — | FK -> audit_logs(id) | مرجع إلى جدول audit_logs. |
| 3 | `field_name` | `varchar(100)` | نعم (NULL) | — | — | حقل `field_name` في جدول `audit_changes`. |
| 4 | `old_value` | `text` | نعم (NULL) | — | — | القيمة السابقة قبل التعديل. |
| 5 | `new_value` | `text` | نعم (NULL) | — | — | القيمة الجديدة بعد التعديل. |

### 2.13 جدول `audit_logs` — [سجلات تدقيق (Audit/Log)]
- **الوحدة:** 8. المزامنة والتدقيق والإعدادات والنسخ | **الغرض:** سجل التدقيق الأمني والرقابي لجميع العمليات الحساسة في النظام.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `actor_id` | `uuid` | نعم (NULL) | — | FK -> users(id) | المستخدم المنفّذ للعملية (users.id). |
| 3 | `action` | `varchar(100)` | نعم (NULL) | — | — | حقل `action` في جدول `audit_logs`. |
| 4 | `entity_type` | `varchar(50)` | نعم (NULL) | — | — | نوع الكيان المستهدف. |
| 5 | `entity_id` | `uuid` | نعم (NULL) | — | — | معرّف الكيان المستهدف. |
| 6 | `occurred_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لوقوع الحدث. |
| 7 | `result` | `varchar(30)` | نعم (NULL) | — | — | حقل `result` في جدول `audit_logs`. |

### 2.14 جدول `backup_jobs` — [سجلات تدقيق (Audit/Log)]
- **الوحدة:** 8. المزامنة والتدقيق والإعدادات والنسخ | **الغرض:** سجل مهام النسخ الاحتياطي لقاعدة البيانات ومواقع تخزينها وحالتها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `started_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لبدء المهمة. |
| 3 | `completed_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لاكتمال المهمة. |
| 4 | `status` | `backup_job_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |
| 5 | `storage_reference` | `varchar(1024)` | نعم (NULL) | — | — | حقل `storage_reference` في جدول `backup_jobs`. |

### 2.15 جدول `course_sections` — [مرجعي تشغيلي (Reference/Operational)]
- **الوحدة:** 2. البنية الأكاديمية والمقررات والكادر | **الغرض:** الشعب الدراسية المفتوحة لمقرر معين في فصل دراسي محدد.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `course_id` | `uuid` | نعم (NULL) | — | FK -> courses(id) | مرجع إلى جدول courses. |
| 3 | `term_id` | `uuid` | نعم (NULL) | — | FK -> academic_terms(id) | مرجع إلى جدول academic_terms. |
| 4 | `section_code` | `varchar(50)` | نعم (NULL) | — | — | حقل `section_code` في جدول `course_sections`. |
| 5 | `status` | `course_section_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |

### 2.16 جدول `courses` — [مرجعي (Reference)]
- **الوحدة:** 2. البنية الأكاديمية والمقررات والكادر | **الغرض:** المقررات الدراسية المعتمدة لكل قسم أكاديمي وساعاتها المعتمدة.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `department_id` | `uuid` | نعم (NULL) | — | FK -> academic_departments(id) | مرجع إلى جدول academic_departments. |
| 3 | `course_code` | `varchar(50)` | نعم (NULL) | — | — | حقل `course_code` في جدول `courses`. |
| 4 | `title` | `varchar(250)` | نعم (NULL) | — | — | العنوان النصي. |
| 5 | `credit_hours` | `int4` | نعم (NULL) | — | CHECK (credit_hours >= 0) | حقل `credit_hours` في جدول `courses`. |

### 2.17 جدول `data_import_jobs` — [سجلات معاملات (Transactional)]
- **الوحدة:** 7. الإشعارات والتقارير والاستيراد | **الغرض:** مهام استيراد البيانات المجمعة (Bulk Import) ومصدرها وحالة تنفيذها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `source_type` | `varchar(50)` | نعم (NULL) | — | — | حقل `source_type` في جدول `data_import_jobs`. |
| 3 | `requested_by` | `uuid` | نعم (NULL) | — | FK -> users(id) | المستخدم الذي طلب المهمة (users.id). |
| 4 | `status` | `data_import_job_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |
| 5 | `started_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لبدء المهمة. |
| 6 | `completed_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لاكتمال المهمة. |

### 2.18 جدول `data_versions` — [سجلات تدقيق (Audit/Log)]
- **الوحدة:** 8. المزامنة والتدقيق والإعدادات والنسخ | **الغرض:** تتبع أرقام الإصدارات للكيانات لدعم التزامن واكتشاف التعارض.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `entity_type` | `varchar(50)` | نعم (NULL) | — | — | نوع الكيان المستهدف. |
| 2 | `entity_id` | `uuid` | نعم (NULL) | — | — | معرّف الكيان المستهدف. |
| 3 | `version_number` | `int4` | نعم (NULL) | — | CHECK (version_number >= 0) | حقل `version_number` في جدول `data_versions`. |
| 4 | `updated_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لآخر تحديث على السجل. |

### 2.19 جدول `device_registrations` — [مرجعي تشغيلي (Reference/Operational)]
- **الوحدة:** 1. المستخدمون والصلاحيات والجلسات | **الغرض:** تسجيل الأجهزة الموثوقة للمستخدمين وتاريخ إلغاء اعتمادها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `user_id` | `uuid` | نعم (NULL) | — | FK -> users(id) | مرجع إلى جدول users. |
| 3 | `device_identifier` | `varchar(255)` | نعم (NULL) | — | — | حقل `device_identifier` في جدول `device_registrations`. |
| 4 | `registered_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لتسجيل الجهاز. |
| 5 | `revoked_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني للإلغاء (تعطيل منطقي). |

### 2.20 جدول `exam_invigilators` — [سجلات معاملات (Transactional)]
- **الوحدة:** 5. الاختبارات واللجان والمراقبة | **الغرض:** تكليف أعضاء هيئة التدريس بمراقبة لجان الاختبارات وحالة التكليف.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `exam_id` | `uuid` | نعم (NULL) | — | FK -> exams(id) | مرجع إلى جدول exams. |
| 3 | `instructor_id` | `uuid` | نعم (NULL) | — | FK -> instructors(id) | مرجع إلى جدول instructors. |
| 4 | `assignment_status` | `exam_invigilator_status` | نعم (NULL) | — | — | حقل `assignment_status` في جدول `exam_invigilators`. |

### 2.21 جدول `exam_room_assignments` — [سجلات معاملات (Transactional)]
- **الوحدة:** 5. الاختبارات واللجان والمراقبة | **الغرض:** توزيع القاعات على الاختبارات وتحديد السعة المخصصة لكل قاعة في الاختبار.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `exam_id` | `uuid` | نعم (NULL) | — | FK -> exams(id) | مرجع إلى جدول exams. |
| 3 | `room_id` | `uuid` | نعم (NULL) | — | FK -> rooms(id) | مرجع إلى جدول rooms. |
| 4 | `capacity` | `int4` | نعم (NULL) | — | CHECK (capacity >= 0) | السعة الاستيعابية (>= 0). |
| 5 | `status` | `exam_room_assignment_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |

### 2.22 جدول `exam_student_assignments` — [سجلات معاملات (Transactional)]
- **الوحدة:** 5. الاختبارات واللجان والمراقبة | **الغرض:** توزيع الطلاب على قاعات الاختبار وتحديد أرقام مقاعدهم.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `exam_id` | `uuid` | نعم (NULL) | — | FK -> exams(id) | مرجع إلى جدول exams. |
| 3 | `student_id` | `uuid` | نعم (NULL) | — | FK -> students(id) | مرجع إلى جدول students. |
| 4 | `room_id` | `uuid` | نعم (NULL) | — | FK -> rooms(id) | مرجع إلى جدول rooms. |
| 5 | `seat_number` | `int4` | نعم (NULL) | — | CHECK (seat_number >= 0) | حقل `seat_number` في جدول `exam_student_assignments`. |

### 2.23 جدول `exams` — [سجلات معاملات (Transactional)]
- **الوحدة:** 5. الاختبارات واللجان والمراقبة | **الغرض:** جداول الاختبارات (نصفية، نهائية) للشعب الدراسية ومواعيدها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `section_id` | `uuid` | نعم (NULL) | — | FK -> course_sections(id) | مرجع إلى جدول course_sections. |
| 3 | `exam_type` | `varchar(30)` | نعم (NULL) | — | — | حقل `exam_type` في جدول `exams`. |
| 4 | `starts_at` | `timestamptz` | نعم (NULL) | — | — | تاريخ ووقت البداية. |
| 5 | `ends_at` | `timestamptz` | نعم (NULL) | — | — | تاريخ ووقت النهاية. |
| 6 | `status` | `exam_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |

### 2.24 جدول `export_artifacts` — [سجلات معاملات (Transactional)]
- **الوحدة:** 7. الإشعارات والتقارير والاستيراد | **الغرض:** ملفات التصدير الناتجة عن مهام التقارير وروابطها وتاريخ انتهاء صلاحيتها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `report_job_id` | `uuid` | نعم (NULL) | — | FK -> report_jobs(id) | مرجع إلى جدول report_jobs. |
| 3 | `file_reference` | `varchar(1024)` | نعم (NULL) | — | — | حقل `file_reference` في جدول `export_artifacts`. |
| 4 | `expires_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لانتهاء الصلاحية. |

### 2.25 جدول `external_identities` — [مرجعي رابط (Reference)]
- **الوحدة:** 1. المستخدمون والصلاحيات والجلسات | **الغرض:** ربط حسابات المستخدمين بمزودي الهوية الخارجيين (SSO/OAuth).

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `user_id` | `uuid` | نعم (NULL) | — | FK -> users(id) | مرجع إلى جدول users. |
| 3 | `provider` | `varchar(50)` | نعم (NULL) | — | UNIQUE | UNIQUE | حقل `provider` في جدول `external_identities`. |
| 4 | `external_subject` | `varchar(255)` | نعم (NULL) | — | UNIQUE | UNIQUE | حقل `external_subject` في جدول `external_identities`. |

### 2.26 جدول `instructor_assignments` — [مرجعي رابط (Reference Junction)]
- **الوحدة:** 2. البنية الأكاديمية والمقررات والكادر | **الغرض:** تكليف أعضاء هيئة التدريس بتدريس الشعب الدراسية وتحديد نوع التكليف.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `instructor_id` | `uuid` | نعم (NULL) | — | FK -> instructors(id) | مرجع إلى جدول instructors. |
| 3 | `section_id` | `uuid` | نعم (NULL) | — | FK -> course_sections(id) | مرجع إلى جدول course_sections. |
| 4 | `assignment_type` | `varchar(50)` | نعم (NULL) | — | — | حقل `assignment_type` في جدول `instructor_assignments`. |

### 2.27 جدول `instructor_attendances` — [سجلات معاملات (Transactional)]
- **الوحدة:** 4. الحضور والغياب والأعذار والتظلمات | **الغرض:** سجل حضور والتزام أعضاء هيئة التدريس في المحاضرات المجدولة.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `lecture_id` | `uuid` | نعم (NULL) | — | FK -> lectures(id) | مرجع إلى جدول lectures. |
| 3 | `instructor_id` | `uuid` | نعم (NULL) | — | FK -> instructors(id) | مرجع إلى جدول instructors. |
| 4 | `status` | `instructor_attendance_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |
| 5 | `recorded_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني للحظة رصد الحدث. |

### 2.28 جدول `instructors` — [مرجعي أساسي (Master/Reference)]
- **الوحدة:** 2. البنية الأكاديمية والمقررات والكادر | **الغرض:** الملف الأكاديمي لأعضاء هيئة التدريس المرتبط بحساباتهم في جدول users ورقمهم الوظيفي.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `user_id` | `uuid` | نعم (NULL) | — | FK -> users(id) | مرجع إلى جدول users. |
| 3 | `employee_number` | `varchar(50)` | نعم (NULL) | — | — | حقل `employee_number` في جدول `instructors`. |
| 4 | `academic_status` | `instructor_academic_status` | نعم (NULL) | — | — | حقل `academic_status` في جدول `instructors`. |

### 2.29 جدول `lectures` — [سجلات معاملات (Transactional)]
- **الوحدة:** 3. الجداول الدراسية والقاعات والحجوزات | **الغرض:** المحاضرات المجدولة للشعب الدراسية (المدرس، القاعة، وقت البداية والنهاية، الحالة).

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `section_id` | `uuid` | نعم (NULL) | — | FK -> course_sections(id) | مرجع إلى جدول course_sections. |
| 3 | `instructor_id` | `uuid` | نعم (NULL) | — | FK -> instructors(id) | مرجع إلى جدول instructors. |
| 4 | `room_id` | `uuid` | نعم (NULL) | — | FK -> rooms(id) | مرجع إلى جدول rooms. |
| 5 | `starts_at` | `timestamptz` | نعم (NULL) | — | — | تاريخ ووقت البداية. |
| 6 | `ends_at` | `timestamptz` | نعم (NULL) | — | — | تاريخ ووقت النهاية. |
| 7 | `status` | `lecture_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |

### 2.30 جدول `notification_deliveries` — [سجلات تدقيق (Audit/Log)]
- **الوحدة:** 7. الإشعارات والتقارير والاستيراد | **الغرض:** تتبع محاولات إرسال الإشعارات عبر القنوات المختلفة (Push/Email/SMS).

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `notification_id` | `uuid` | نعم (NULL) | — | FK -> notifications(id) | مرجع إلى جدول notifications. |
| 3 | `channel` | `varchar(30)` | نعم (NULL) | — | — | حقل `channel` في جدول `notification_deliveries`. |
| 4 | `provider_id` | `varchar(100)` | نعم (NULL) | — | — | حقل `provider_id` في جدول `notification_deliveries`. |
| 5 | `status` | `notification_delivery_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |
| 6 | `attempted_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لمحاولة إرسال الإشعار. |

### 2.31 جدول `notifications` — [سجلات معاملات (Transactional)]
- **الوحدة:** 7. الإشعارات والتقارير والاستيراد | **الغرض:** الإشعارات الموجهة للمستخدمين وحالة قراءتها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `recipient_id` | `uuid` | نعم (NULL) | — | — | المستخدم المستلم للإشعار (users.id). |
| 3 | `type` | `varchar(50)` | نعم (NULL) | — | — | حقل `type` في جدول `notifications`. |
| 4 | `title` | `varchar(250)` | نعم (NULL) | — | — | العنوان النصي. |
| 5 | `body` | `varchar(2000)` | نعم (NULL) | — | — | حقل `body` في جدول `notifications`. |
| 6 | `created_at` | `timestamptz` | نعم (NULL) | `now()` | — | طابع زمني لتاريخ ووقت إنشاء السجل. |
| 7 | `read_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لقراءة الإشعار. |

### 2.32 جدول `permissions` — [مرجعي (Reference)]
- **الوحدة:** 1. المستخدمون والصلاحيات والجلسات | **الغرض:** قائمة الصلاحيات الذرية المعتمدة للتحكم في الوصول إلى عمليات النظام.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `code` | `varchar(100)` | نعم (NULL) | — | — | الرمز التعريفي المختصر. |
| 3 | `description` | `varchar(500)` | نعم (NULL) | — | — | الوصف التفصيلي. |

### 2.33 جدول `poll_options` — [مرجعي تشغيلي (Reference/Operational)]
- **الوحدة:** 6. التصويت واعتماد الجداول | **الغرض:** الخيارات والبدائل المطروحة للتصويت داخل كل استطلاع جدول.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `poll_id` | `uuid` | نعم (NULL) | — | FK -> schedule_polls(id) | مرجع إلى جدول schedule_polls. |
| 3 | `schedule_reference` | `varchar(500)` | نعم (NULL) | — | — | حقل `schedule_reference` في جدول `poll_options`. |
| 4 | `display_order` | `int4` | نعم (NULL) | — | CHECK (display_order >= 0) | حقل `display_order` في جدول `poll_options`. |

### 2.34 جدول `poll_results` — [سجلات معاملات (Transactional)]
- **الوحدة:** 6. التصويت واعتماد الجداول | **الغرض:** النتائج المجمّعة والمحسوبة لكل استطلاع بصيغة JSONB.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `poll_id` | `uuid` | نعم (NULL) | — | FK -> schedule_polls(id) | مرجع إلى جدول schedule_polls. |
| 3 | `calculated_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لاحتساب النتائج. |
| 4 | `result_data` | `jsonb` | نعم (NULL) | — | — | حقل `result_data` في جدول `poll_results`. |
| 5 | `status` | `poll_result_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |

### 2.35 جدول `poll_votes` — [سجلات معاملات (Transactional)]
- **الوحدة:** 6. التصويت واعتماد الجداول | **الغرض:** أصوات الطلاب في الاستطلاعات مع قيد تفرد يمنع تكرار تصويت الطالب.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `poll_id` | `uuid` | نعم (NULL) | — | FK -> schedule_polls(id) | UNIQUE | UNIQUE | مرجع إلى جدول schedule_polls. |
| 3 | `student_id` | `uuid` | نعم (NULL) | — | FK -> students(id) | UNIQUE | UNIQUE | مرجع إلى جدول students. |
| 4 | `option_id` | `uuid` | نعم (NULL) | — | FK -> poll_options(id) | مرجع إلى جدول poll_options. |
| 5 | `submitted_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لإرسال التصويت. |

### 2.36 جدول `report_jobs` — [سجلات معاملات (Transactional)]
- **الوحدة:** 7. الإشعارات والتقارير والاستيراد | **الغرض:** مهام توليد التقارير المطلوبة من المستخدمين وحالة تنفيذها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `requested_by` | `uuid` | نعم (NULL) | — | FK -> users(id) | المستخدم الذي طلب المهمة (users.id). |
| 3 | `report_type` | `varchar(50)` | نعم (NULL) | — | — | حقل `report_type` في جدول `report_jobs`. |
| 4 | `status` | `report_job_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |
| 5 | `created_at` | `timestamptz` | نعم (NULL) | `now()` | — | طابع زمني لتاريخ ووقت إنشاء السجل. |
| 6 | `completed_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لاكتمال المهمة. |

### 2.37 جدول `role_permissions` — [مرجعي رابط (Reference Junction)]
- **الوحدة:** 1. المستخدمون والصلاحيات والجلسات | **الغرض:** جدول ربط متعدد-إلى-متعدد يحدد الصلاحيات الممنوحة لكل دور.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `role_id` | `uuid` | لا (NOT NULL) | — | FK -> roles(id) | PK | مرجع إلى جدول roles. |
| 2 | `permission_id` | `uuid` | لا (NOT NULL) | — | FK -> permissions(id) | PK | مرجع إلى جدول permissions. |

### 2.38 جدول `roles` — [مرجعي (Reference)]
- **الوحدة:** 1. المستخدمون والصلاحيات والجلسات | **الغرض:** الأدوار الوظيفية في النظام (مثل admin) التي تحدد مستوى الصلاحيات.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `name` | `varchar(100)` | نعم (NULL) | — | — | الاسم الرسمي للكيان. |
| 3 | `description` | `varchar(500)` | نعم (NULL) | — | — | الوصف التفصيلي. |

### 2.39 جدول `room_availabilities` — [مرجعي تشغيلي (Reference/Operational)]
- **الوحدة:** 3. الجداول الدراسية والقاعات والحجوزات | **الغرض:** الفترات الزمنية لتوفر القاعات أو انشغالها/صيانتها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `room_id` | `uuid` | نعم (NULL) | — | FK -> rooms(id) | مرجع إلى جدول rooms. |
| 3 | `starts_at` | `timestamptz` | نعم (NULL) | — | — | تاريخ ووقت البداية. |
| 4 | `ends_at` | `timestamptz` | نعم (NULL) | — | — | تاريخ ووقت النهاية. |
| 5 | `availability_status` | `room_availability_status` | نعم (NULL) | — | — | حقل `availability_status` في جدول `room_availabilities`. |

### 2.40 جدول `room_booking_revisions` — [سجلات تدقيق (Audit/Log)]
- **الوحدة:** 3. الجداول الدراسية والقاعات والحجوزات | **الغرض:** سجل التعديلات التي تطرأ على حجوزات القاعات ومن قام بها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `booking_id` | `uuid` | نعم (NULL) | — | FK -> room_bookings(id) | مرجع إلى جدول room_bookings. |
| 3 | `old_values` | `jsonb` | نعم (NULL) | — | — | القيم السابقة بصيغة JSONB. |
| 4 | `new_values` | `jsonb` | نعم (NULL) | — | — | القيم الجديدة بصيغة JSONB. |
| 5 | `changed_by` | `uuid` | نعم (NULL) | — | FK -> users(id) | المستخدم الذي أجرى التعديل (users.id). |

### 2.41 جدول `room_bookings` — [سجلات معاملات (Transactional)]
- **الوحدة:** 3. الجداول الدراسية والقاعات والحجوزات | **الغرض:** حجوزات القاعات للمحاضرات أو الأنشطة مع قيد GiST لمنع التداخل الزمني.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `room_id` | `uuid` | نعم (NULL) | — | FK -> rooms(id) | EXCLUDE (GiST) | مرجع إلى جدول rooms. |
| 3 | `lecture_id` | `uuid` | نعم (NULL) | — | FK -> lectures(id) | مرجع إلى جدول lectures. |
| 4 | `starts_at` | `timestamptz` | نعم (NULL) | — | EXCLUDE (GiST) | تاريخ ووقت البداية. |
| 5 | `ends_at` | `timestamptz` | نعم (NULL) | — | EXCLUDE (GiST) | تاريخ ووقت النهاية. |
| 6 | `status` | `room_booking_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |
| 7 | `created_by` | `uuid` | نعم (NULL) | — | FK -> users(id) | المستخدم الذي أنشأ السجل (users.id). |

### 2.42 جدول `rooms` — [مرجعي (Reference)]
- **الوحدة:** 3. الجداول الدراسية والقاعات والحجوزات | **الغرض:** القاعات الدراسية والمعامل التابعة للأقسام وسعتها الاستيعابية ونوعها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `department_id` | `uuid` | نعم (NULL) | — | FK -> academic_departments(id) | مرجع إلى جدول academic_departments. |
| 3 | `code` | `varchar(50)` | نعم (NULL) | — | — | الرمز التعريفي المختصر. |
| 4 | `name` | `varchar(100)` | نعم (NULL) | — | — | الاسم الرسمي للكيان. |
| 5 | `capacity` | `int4` | نعم (NULL) | — | CHECK (capacity >= 0) | السعة الاستيعابية (>= 0). |
| 6 | `room_type` | `varchar(50)` | نعم (NULL) | — | — | حقل `room_type` في جدول `rooms`. |
| 7 | `status` | `room_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |

### 2.43 جدول `schedule_approvals` — [سجلات معاملات (Transactional)]
- **الوحدة:** 6. التصويت واعتماد الجداول | **الغرض:** اعتماد الجدول النهائي بعد انتهاء الاستطلاع وتوثيق الجهة المعتمدة.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `poll_id` | `uuid` | نعم (NULL) | — | FK -> schedule_polls(id) | مرجع إلى جدول schedule_polls. |
| 3 | `approved_by` | `uuid` | نعم (NULL) | — | FK -> users(id) | المستخدم الذي اعتمد القرار (users.id). |
| 4 | `approved_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني للحظة الاعتماد. |
| 5 | `final_schedule_id` | `varchar(255)` | نعم (NULL) | — | — | حقل `final_schedule_id` في جدول `schedule_approvals`. |

### 2.44 جدول `schedule_polls` — [سجلات معاملات (Transactional)]
- **الوحدة:** 6. التصويت واعتماد الجداول | **الغرض:** استطلاعات الرأي حول مقترحات الجداول الدراسية للأقسام والفصول.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `department_id` | `uuid` | نعم (NULL) | — | FK -> academic_departments(id) | مرجع إلى جدول academic_departments. |
| 3 | `term_id` | `uuid` | نعم (NULL) | — | FK -> academic_terms(id) | مرجع إلى جدول academic_terms. |
| 4 | `opens_at` | `timestamptz` | نعم (NULL) | — | — | حقل `opens_at` في جدول `schedule_polls`. |
| 5 | `closes_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لإغلاق الاستطلاع. |
| 6 | `status` | `schedule_poll_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |

### 2.45 جدول `student_enrollments` — [سجلات معاملات (Transactional)]
- **الوحدة:** 2. البنية الأكاديمية والمقررات والكادر | **الغرض:** تسجيل الطلاب في الشعب الدراسية وحالة القيد في كل شعبة.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `student_id` | `uuid` | نعم (NULL) | — | FK -> students(id) | UNIQUE | مرجع إلى جدول students. |
| 3 | `section_id` | `uuid` | نعم (NULL) | — | FK -> course_sections(id) | UNIQUE | مرجع إلى جدول course_sections. |
| 4 | `status` | `enrollment_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |
| 5 | `enrolled_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لتسجيل الطالب في الشعبة. |

### 2.46 جدول `students` — [مرجعي أساسي (Master/Reference)]
- **الوحدة:** 2. البنية الأكاديمية والمقررات والكادر | **الغرض:** الملف الأكاديمي للطلاب المرتبط بحساباتهم في جدول users ورقمهم الجامعي.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `user_id` | `uuid` | نعم (NULL) | — | FK -> users(id) | مرجع إلى جدول users. |
| 3 | `student_number` | `varchar(50)` | نعم (NULL) | — | — | حقل `student_number` في جدول `students`. |
| 4 | `academic_status` | `student_academic_status` | نعم (NULL) | — | — | حقل `academic_status` في جدول `students`. |

### 2.47 جدول `sync_checkpoints` — [سجلات تشغيلية (Operational/Log)]
- **الوحدة:** 8. المزامنة والتدقيق والإعدادات والنسخ | **الغرض:** نقاط التحقق ومؤشرات آخر مزامنة ناجحة لكل عميل.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `client_id` | `uuid` | نعم (NULL) | — | — | حقل `client_id` في جدول `sync_checkpoints`. |
| 3 | `last_successful_sync_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لآخر مزامنة ناجحة. |
| 4 | `cursor` | `text` | نعم (NULL) | — | — | حقل `cursor` في جدول `sync_checkpoints`. |

### 2.48 جدول `sync_conflicts` — [سجلات معاملات (Transactional)]
- **الوحدة:** 8. المزامنة والتدقيق والإعدادات والنسخ | **الغرض:** تعارضات البيانات المكتشفة أثناء المزامنة وحالة معالجتها.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `operation_id` | `uuid` | نعم (NULL) | — | FK -> sync_operations(id) | مرجع إلى جدول sync_operations. |
| 3 | `entity_type` | `varchar(50)` | نعم (NULL) | — | — | نوع الكيان المستهدف. |
| 4 | `entity_id` | `uuid` | نعم (NULL) | — | — | معرّف الكيان المستهدف. |
| 5 | `conflict_type` | `varchar(50)` | نعم (NULL) | — | — | حقل `conflict_type` في جدول `sync_conflicts`. |
| 6 | `status` | `sync_conflict_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |

### 2.49 جدول `sync_operations` — [سجلات معاملات (Transactional)]
- **الوحدة:** 8. المزامنة والتدقيق والإعدادات والنسخ | **الغرض:** عمليات المزامنة الواردة من التطبيقات الطرفية (Offline Sync) لمنع التكرار.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `client_operation_id` | `varchar(255)` | نعم (NULL) | — | UNIQUE | حقل `client_operation_id` في جدول `sync_operations`. |
| 3 | `user_id` | `uuid` | نعم (NULL) | — | FK -> users(id) | مرجع إلى جدول users. |
| 4 | `operation_type` | `varchar(50)` | نعم (NULL) | — | — | حقل `operation_type` في جدول `sync_operations`. |
| 5 | `status` | `sync_operation_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |
| 6 | `created_at` | `timestamptz` | نعم (NULL) | `now()` | — | طابع زمني لتاريخ ووقت إنشاء السجل. |

### 2.50 جدول `system_settings` — [مرجعي (Reference)]
- **الوحدة:** 8. المزامنة والتدقيق والإعدادات والنسخ | **الغرض:** الإعدادات العامة وإعدادات النطاق (Global/Department) بصيغة JSONB.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `scope_type` | `varchar(30)` | نعم (NULL) | — | — | نوع النطاق (global / department). |
| 3 | `scope_id` | `uuid` | نعم (NULL) | — | — | معرّف النطاق (القسم). |
| 4 | `setting_key` | `varchar(150)` | نعم (NULL) | — | — | حقل `setting_key` في جدول `system_settings`. |
| 5 | `setting_value` | `jsonb` | نعم (NULL) | — | — | حقل `setting_value` في جدول `system_settings`. |

### 2.51 جدول `user_departments` — [مرجعي رابط (Reference Junction)]
- **الوحدة:** 1. المستخدمون والصلاحيات والجلسات | **الغرض:** ربط المستخدمين بالأقسام الأكاديمية وتحديد حالة العضوية لعزل البيانات.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `user_id` | `uuid` | لا (NOT NULL) | — | FK -> users(id) | PK | مرجع إلى جدول users. |
| 2 | `department_id` | `uuid` | لا (NOT NULL) | — | FK -> academic_departments(id) | PK | مرجع إلى جدول academic_departments. |
| 3 | `membership_status` | `department_membership_status` | نعم (NULL) | — | — | حقل `membership_status` في جدول `user_departments`. |

### 2.52 جدول `user_roles` — [مرجعي رابط (Reference Junction)]
- **الوحدة:** 1. المستخدمون والصلاحيات والجلسات | **الغرض:** إسناد الأدوار للمستخدمين مع إمكانية تحديد نطاق القسم (scope_id).

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `user_id` | `uuid` | لا (NOT NULL) | — | FK -> users(id) | مرجع إلى جدول users. |
| 2 | `role_id` | `uuid` | لا (NOT NULL) | — | FK -> roles(id) | مرجع إلى جدول roles. |
| 3 | `scope_id` | `uuid` | نعم (NULL) | — | — | معرّف النطاق (القسم). |

### 2.53 جدول `user_sessions` — [سجلات تشغيلية (Transactional/Log)]
- **الوحدة:** 1. المستخدمون والصلاحيات والجلسات | **الغرض:** تتبع جلسات تسجيل الدخول النشطة والمنتهية والملغاة لكل مستخدم.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `user_id` | `uuid` | نعم (NULL) | — | FK -> users(id) | مرجع إلى جدول users. |
| 3 | `issued_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لإصدار الجلسة. |
| 4 | `expires_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني لانتهاء الصلاحية. |
| 5 | `revoked_at` | `timestamptz` | نعم (NULL) | — | — | طابع زمني للإلغاء (تعطيل منطقي). |

### 2.54 جدول `users` — [مرجعي أساسي (Master/Reference)]
- **الوحدة:** 1. المستخدمون والصلاحيات والجلسات | **الغرض:** الحسابات الأساسية لجميع مستخدمي النظام (المدير، الكادر الأكاديمي، الطلاب) مع بيانات الاعتماد وحالة الحساب.

| # | اسم الحقل | نوع البيانات | يقبل الخلو | القيمة الافتراضية | المفاتيح والقيود | الوصف |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `id` | `uuid` | لا (NOT NULL) | `gen_random_uuid()` | PK | المعرّف الفريد للسجل (UUID Primary Key). |
| 2 | `full_name` | `varchar(200)` | نعم (NULL) | — | — | حقل `full_name` في جدول `users`. |
| 3 | `email` | `varchar(254)` | نعم (NULL) | — | UNIQUE | حقل `email` في جدول `users`. |
| 4 | `phone` | `varchar(32)` | نعم (NULL) | — | — | حقل `phone` في جدول `users`. |
| 5 | `status` | `user_account_status` | نعم (NULL) | — | — | الحالة التشغيلية أو الإجرائية للسجل (ENUM). |
| 6 | `created_at` | `timestamptz` | نعم (NULL) | `now()` | — | طابع زمني لتاريخ ووقت إنشاء السجل. |
| 7 | `password_hash` | `text` | نعم (NULL) | — | — | حقل `password_hash` في جدول `users`. |

---


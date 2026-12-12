# UniAxis — Task 04 — قائمة القيود الفعلية المستخرجة من قاعدة البيانات

- **المصدر:** استعلام الاستخراج `10_extract_constraints.sql` (pg_catalog) — التشغيل الحي 9 ديسمبر 2026 بعد إصلاح قيد الاستبعاد.
- **المجموع:** 11 قيدًا (`TOTAL_UQ_EX = 11`).

| constraint_name                                  | table_name           | constraint_type | definition                                                                 |
| ------------------------------------------------ | -------------------- | --------------- | -------------------------------------------------------------------------- |
| uq_academic_departments_code                     | academic_departments | UNIQUE          | UNIQUE (code)                                                              |
| uq_attendance_records_session_id_student_id      | attendance_records   | UNIQUE          | UNIQUE (session_id, student_id)                                            |
| uq_attendance_session_student                    | attendance_records   | UNIQUE          | UNIQUE (session_id, student_id)                                            |
| uq_external_identities_provider_external_subject | external_identities  | UNIQUE          | UNIQUE (provider, external_subject)                                        |
| uq_external_identities_provider_subject          | external_identities  | UNIQUE          | UNIQUE (provider, external_subject)                                        |
| uq_poll_votes_poll_id_student_id                 | poll_votes           | UNIQUE          | UNIQUE (poll_id, student_id)                                               |
| uq_poll_votes_poll_student                       | poll_votes           | UNIQUE          | UNIQUE (poll_id, student_id)                                               |
| ex_room_bookings_no_overlap                      | room_bookings        | EXCLUDE         | EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, ends_at) WITH &&) |
| uq_student_enrollments_student_section           | student_enrollments  | UNIQUE          | UNIQUE (student_id, section_id)                                            |
| uq_sync_operations_client_operation_id           | sync_operations      | UNIQUE          | UNIQUE (client_operation_id)                                               |
| uq_users_email                                   | users                | UNIQUE          | UNIQUE (email)                                                             |

**ملاحظة:** القيود الستة من النطاق المحسوم لهذه المهمة هي: `uq_academic_departments_code`، و`uq_attendance_records_session_id_student_id`، و`uq_external_identities_provider_external_subject`، و`uq_poll_votes_poll_id_student_id`، و`uq_sync_operations_client_operation_id`، و`ex_room_bookings_no_overlap`. أما الخمسة الباقية ففرضها الزميل في عمله على المهمة المشتركة (3 مكررات لنفس الأعمدة بأسماء أقصر + التسجيل والبريد بانتظار الاعتماد) — موثَّقة في `CONSTRAINTS_TABLE.md` لا كجزء من النطاق المحسوم.

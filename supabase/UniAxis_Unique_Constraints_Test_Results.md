# UniAxis — Task 04 — سجل نتائج الفحص الأولي والاختبار والاستخراج (نتائج حية)

- **قاعدة البيانات:** Supabase — مشروع UniAxis (منظمة zeref-team).
- **التاريخ:** 9 ديسمبر 2026.
- **السكربتات:** `00_precheck.sql`، `00_all.sql`، `09_tests_results.sql`، `10_extract_constraints.sql`، `03_fix_exclude.sql` (الإصلاح).

## 1. الفحص الأولي للتكرارات قبل الفرض (`00_precheck.sql`)

- التشغيل: 9 ديسمبر 2026 — النتيجة: 7 صفوف.
- الفحوص 1–6: كلها `duplicates = 0`.
- `TOTAL = 0`.
- الاستنتاج: لا توجد تكرارات حاجبة قبل فرض القيود.

## 2. فرض القيود (`00_all.sql`)

- التشغيل: 9 ديسمبر 2026 — النتيجة: «Success. No rows returned».
- امتداد btree_gist مثبّت (استعلام التحقق `SELECT extname FROM pg_extension WHERE extname = 'btree_gist'` أعاد صفًا واحدًا).

## 3. اختبار الرفض والقبول — التشغيل الأول (`09_tests_results.sql`)

- النتيجة: **15 PASS / 1 FAIL + 6 صفوف NOTE**.
- الفشل الوحيد: T6 — «overlapping booking accepted» (الحجز المتداخل قُبل بدل رفضه).
- السبب (ثبت لاحقًا): قيد الاستبعاد الحي كان نسخة جزئية بفلتر `WHERE (status = 'confirmed' ...)` فرضها الزميل في عمله على المهمة المشتركة؛ وصفوف اختبار T6 بلا قيمة status فخرجت من نطاق القيد. وسكربت الفرض `00_all.sql` تخطى إنشاء قيدنا بصمت لأن الاسم موجود أصلًا (IF NOT EXISTS).

## 4. الإصلاح وإعادة الاختبار

- الإصلاح (`03_fix_exclude.sql`): حذف القيد الجزئي وإعادة إنشاء قيد الاستبعاد بالتعريف الصحيح بلا فلتر (`EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, ends_at) WITH &&)`).
- إعادة تشغيل الاختبار الكامل بعد الإصلاح: **16 PASS / 0 FAIL + 6 صفوف NOTE**.

### الفحوص الـ16 المسجَّلة (كلها PASS)

| الاختبار                                              | القيد                                            | النتيجة |
| ----------------------------------------------------- | ------------------------------------------------ | ------- |
| T1 — رفض الهوية الخارجية المكررة                      | uq_external_identities_provider_external_subject | PASS    |
| T1 — قبول نفس المزوّد بموضوع مختلف                     | uq_external_identities_provider_external_subject | PASS    |
| T1 — قبول نفس الموضوع بمزوّد مختلف                     | uq_external_identities_provider_external_subject | PASS    |
| T2 — رفض التصويت المكرر                               | uq_poll_votes_poll_id_student_id                 | PASS    |
| T2 — قبول نفس التصويت بطالب مختلف                     | uq_poll_votes_poll_id_student_id                 | PASS    |
| T2 — قبول نفس الطالب بتصويت مختلف                     | uq_poll_votes_poll_id_student_id                 | PASS    |
| T3 — رفض معرّف عملية المزامنة المكرر                   | uq_sync_operations_client_operation_id           | PASS    |
| T3 — قبول معرّف عملية مختلف                            | uq_sync_operations_client_operation_id           | PASS    |
| T4 — رفض رمز القسم المكرر                             | uq_academic_departments_code                     | PASS    |
| T4 — قبول رمز قسم مختلف                               | uq_academic_departments_code                     | PASS    |
| T5 — رفض سجل الحضور المكرر                            | uq_attendance_records_session_id_student_id      | PASS    |
| T5 — قبول نفس الجلسة بطالب مختلف                      | uq_attendance_records_session_id_student_id      | PASS    |
| T5 — قبول نفس الطالب بجلسة مختلفة                     | uq_attendance_records_session_id_student_id      | PASS    |
| T6 — رفض الحجز المتداخل                               | ex_room_bookings_no_overlap                      | PASS    |
| T6 — قبول الحجز الملاصق (11:00–12:00 بعد 10:00–11:00) | ex_room_bookings_no_overlap                      | PASS    |
| T6 — قبول نفس الوقت بقاعة مختلفة                      | ex_room_bookings_no_overlap                      | PASS    |

### صفوف NOTE الستة (سلوك NULL موثَّق — ليست فشلاً)

- صفا NULL external_subject قُبلا (external_identities).
- صفا NULL poll_id قُبلا (poll_votes).
- صفا NULL client_operation_id قُبلا (sync_operations).
- صفا NULL code قُبلا (academic_departments).
- صفا NULL session_id قُبلا (attendance_records).
- صفا NULL time-range قُبلا (room_bookings).
- ملاحظة: لم تُضف NOT NULL في هذه المهمة (قرار المدير)؛ وUNIQUE في PostgreSQL يسمح بتكرار NULL.

## 5. استخراج القيود الفعلية (`10_extract_constraints.sql`)

- النتيجة: **11 قيدًا** (`TOTAL_UQ_EX = 11`).
- قيودنا الستة بتعريفات صحيحة (انظر القائمة الكاملة في `UniAxis-UQ-Actual-Constraints.md`).
- إضافة إلى 5 قيود فرضها الزميل في عمله على المهمة المشتركة (3 مكررات لنفس الأعمدة بأسماء أقصر + التسجيل والبريد غير المعتمدين) — موثَّقة في `CONSTRAINTS_TABLE.md` لا كجزء من النطاق المحسوم.

# سجل تنفيذ واختبار قواعد الحذف والتعديل (`ON DELETE` / `ON UPDATE`) — UniAxis

- **قاعدة البيانات المنفَّذ عليها:** مشروع `UniAxis` (`zvlmbemqkfpqrrutoqdh`) على Supabase (PostgreSQL).
- **المرجع المعتمد:** `supabase/UniAxis_FK_Delete_Update_Rules.md` (68 قيد مفتاح خارجي).
- **سكربت التطبيق المنفَّذ:** `supabase/05_fk_delete_update_rules.sql`.
- **سكربت الاختبار المنفَّذ:** `supabase/05_fk_delete_update_test.sql` (داخل معاملة معزولة `BEGIN ... ROLLBACK`).

---

## 1. ملخص مطابقة القيود الفعلية في كتالوج `pg_constraint` (68 / 68 قيداً)

بعد تنفيذ `supabase/05_fk_delete_update_rules.sql` في `Supabase SQL Editor`، طابقت نتيجة استعلام التحقق من `pg_constraint` جميع القيود الـ **68** قيداً بقيد دون أي استثناء:

| القاعدة المفروضة         | عدد القيود  | النسبة | التفاصيل                                                                                                                                                                                                                                                                                            |
| :----------------------- | :---------: | :----: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`ON UPDATE RESTRICT`** | **68 / 68** |  100%  | مفروضة على جميع العلاقات الـ 68 لمنع تعديل المفاتيح الأساسية المرجعية (`UUID`).                                                                                                                                                                                                                     |
| **`ON DELETE RESTRICT`** | **54 / 68** | 79.4%  | تحمي جميع الكيانات الأكاديمية وجداول السجلات التاريخية (`students`, `instructors`, `courses`, `attendance_records`, `exam_student_assignments`, `poll_votes`, `audit_logs`).                                                                                                                        |
| **`ON DELETE CASCADE`**  | **11 / 68** | 16.2%  | محصورة بالكيانات التقنية العابرة ومسودات التصويت قبل بدء التصويت (`role_permissions`, `user_sessions`, `external_identities`, `attendance_tokens`, `room_availabilities`, `poll_options`, `poll_results`, `notification_deliveries`, `export_artifacts`, `sync_conflicts`, `device_registrations`). |
| **`ON DELETE SET NULL`** | **3 / 68**  |  4.4%  | مطبّقة فعلياً على القيود `#22` و`#39` و`#48` لكون أعمدتها تقبل `NULL`.                                                                                                                                                                                                                                |

### حالة القيود الثلاثة ذات قاعدة التصفير (`#22` و`#39` و`#48`) في القاعدة الفعلية:

لم يتحوّل أيٌّ منها إلى `RESTRICT` لأن أعمدة المفاتيح الخارجية في الجداول الثلاثة تقبل `NULL` (`is_nullable = 'YES'`) في المخطط الفعلي:

1. **القيد `#22` (`fk_lectures_rooms` — `lectures.room_id -> rooms.id`):** القاعدة الفعلية **`ON UPDATE RESTRICT` / `ON DELETE SET NULL`**.
2. **القيد `#39` (`fk_room_bookings_lectures` — `room_bookings.lecture_id -> lectures.id`):** القاعدة الفعلية **`ON UPDATE RESTRICT` / `ON DELETE SET NULL`**.
3. **القيد `#48` (`fk_exam_student_assignments_rooms` — `exam_student_assignments.room_id -> rooms.id`):** القاعدة الفعلية **`ON UPDATE RESTRICT` / `ON DELETE SET NULL`**.

---

## 2. سجل نتائج الاختبار الفعلي للأنماط الأربعة (`BEGIN ... ROLLBACK`)

تم تنفيذ `supabase/05_fk_delete_update_test.sql` في `Supabase SQL Editor` على بيانات اختبار معزولة (`99000000-...`)، واجتازت جميع الحالات الـ **9** التحقق بنجاح (`PASS`) قبل التراجع الكامل عبر `ROLLBACK`:

|  #  | نمط السلوك المختبَر       | القيد المختبَر                                                    | العملية المنفَّذة                                               | النتيجة الفعلية المسجَّلة في Supabase                                                 |   الحالة   |
| :-: | :----------------------- | :--------------------------------------------------------------- | :------------------------------------------------------------ | :---------------------------------------------------------------------------------- | :--------: |
|  1  | **`ON DELETE RESTRICT`** | `fk_attendance_records_students` (`#26`)                         | `DELETE FROM students` (طالب له سجل حضور)                     | مُنع الحذف بنجاح (`SQLSTATE 23503: foreign_key_violation`) وبقي سجل الطالب والحضور.  |  **PASS**  |
|  2  | **`ON DELETE RESTRICT`** | `fk_poll_votes_schedule_polls` (`#54`)                           | `DELETE FROM schedule_polls` (تصويت نشط له صوت مدلى به)       | مُنع الحذف بنجاح (`SQLSTATE 23503: foreign_key_violation`) وحُميت الأصوات المدلى بها. |  **PASS**  |
|  3  | **`ON UPDATE RESTRICT`** | `fk_students_users` (`#9`) + بقية القيود                         | `UPDATE users SET id = <new_uuid>`                            | مُنع تعديل المفتاح الأساسي بنجاح (`SQLSTATE 23503: foreign_key_violation`).          |  **PASS**  |
|  4  | **`ON DELETE CASCADE`**  | `fk_poll_options_schedule_polls` (`#53`)                         | `DELETE FROM schedule_polls` (تصويت بلا أصوات مع خيارين)      | حُذفت المسودة وخياراها تلقائياً (`0` خيارات متبقية) دون مساس بالتصويت النشط.          |  **PASS**  |
|  5  | **`ON DELETE CASCADE`**  | `fk_role_permissions_roles` (`#3`)                               | `DELETE FROM roles` (دور تجريبي مرتبط بصلاحية)                | حُذفت روابط الصلاحيات التابعة للدور تلقائياً (`0` روابط متبقية).                      |  **PASS**  |
|  6  | **`ON DELETE SET NULL`** | `fk_lectures_rooms` (`#22`)                                      | `DELETE FROM rooms` (قاعة مرتبطة بمحاضرة)                     | بقي صف المحاضرة وصُفِّرت قيمة `lectures.room_id` إلى `NULL`.                           |  **PASS**  |
|  7  | **`ON DELETE SET NULL`** | `fk_room_bookings_lectures` (`#39`)                              | `DELETE FROM lectures` (محاضرة مرتبطة بحجز قاعة)              | بقي صف حجز القاعة وصُفِّرت قيمة `room_bookings.lecture_id` إلى `NULL`.                 |  **PASS**  |
|  8  | **`ON DELETE SET NULL`** | `fk_exam_student_assignments_rooms` (`#48`)                      | `DELETE FROM rooms` (قاعة اختبار مخصصة لطالب)                 | بقي سجل جلوس الطالب وصُفِّرت قيمة `exam_student_assignments.room_id` إلى `NULL`.       |  **PASS**  |
|  9  | **`INTEGRITY CHECK`**    | `attendance_records` / `exam_student_assignments` / `poll_votes` | فحص بقاء السجلات التاريخية بعد اختبارات `CASCADE` و`SET NULL` | بقيت جميع السجلات التاريخية سليمة بالكامل (`حضور = 1                                | اختبار = 1 | صوت مدلى به = 1`). | **PASS** |

# تقرير اختبار الاستعلامات التشغيلية — UniAxis

- **المهمة:** «اختبار الاستعلامات» (اختبار قاعدة البيانات) — التحقق أن الاستعلامات التشغيلية الشائعة تعيد نتائج صحيحة وفي زمن مقبول على بيانات اختبار ممثلة.
- **مشروع Supabase المستخدم:** UniAxis (منظمة zeref-team، منطقة eu-central-1) — قاعدة البيانات الحية للفريق.
- **التاريخ:** 20 ديسمبر 2026.
- **الإعداد:** عبدالرحمن الفقيه (بناء البذرة والاستعلامات والتقرير) — **المراجعة:** عبدالسلام ناصر.
- **الملفات:** `supabase/10_query_tests.sql` (البذرة + الاستعلامات) وهذا التقرير `docs/Query-Tests-Report-2026-12-20.md`.
- **الحسم المرجعي:** قرارات المدير في نقاش المهمة (20 ديسمبر 2026، 13:28) على الأسئلة التسعة.

## المنهج

1. **الوحدات:** 13 وحدة نظام من SRS (FR-001–FR-155)، استعلام أو اثنان لكل وحدة — **19 استعلامًا** (Q01–Q19)، وعمود «عائلة TST» في جدول الملخص يربط كل استعلام بمنطقة الاختبار المقابلة في SRS.
2. **بيانات الاختبار:** بذرة حتمية بمعرّفات ثابتة (**212 صفًا في 38 جدولًا** — التفصيل في «جرد البذرة») تُدخَل داخل معاملة تنتهي بـ`ROLLBACK`، فلا تُمس قاعدة الفريق والملف قابل لإعادة التشغيل كما هو. القسمان IT/IS قائمان في القاعدة ويُشار إليهما بالرمز.
3. **النتيجة المتوقعة:** محسوبة يدويًا من البذرة قبل أي تشغيل، ومكتوبة فوق كل استعلام في ملف SQL وفي هذا التقرير.
4. **المقارنة:** صفًا وعددًا بين المتوقع والفعلي؛ الحكم «مطابق» أو «اختلاف» موثق.
5. **قياس الزمن:** تشغيلة إحماء ثم 3 تشغيلات مقيسة لكل استعلام، ويُسجَّل **الوسيط** (بالمللي ثانية) خطَّ أساس. ملاحظة منهجية: محرر Supabase يعرض نتيجة العبارة الأخيرة فقط من السكربت، ويرفض كتلة `DO` الجامعة للأزمنة (خطأ صياغة عند `DECLARE`)، فقُيست الأزمنة بزمن التنفيذ عبر `clock_timestamp()` حول كل استعلام داخل CTEs مادية في عبارة SELECT واحدة (زمن تنفيذ فقط بلا تخطيط)، وهي الطريقة نفسها في البروتوكول (إحماء + 3 تشغيلات + الوسيط) بأداة قياس بديلة؛ والملف يحوي `EXPLAIN ANALYZE` واحدًا لكل استعلام لإعادة القياس به. تحقق متقاطع: `EXPLAIN ANALYZE` لـ Q19 أعطى Execution Time ‏0.073 ms مقابل وسيط 0.081 ms بالطريقة البديلة. لا عتبة زمنية للحكم (قرار المدير 6)؛ الحكم على صحة النتيجة.
6. **أمثلة المهمة الخمسة:** جدول محاضرات شعبة لأسبوع (Q02)، سجل حضور طالب في مقرر (Q03)، طلاب شعبة معينة (Q19)، و«نتائج اختبار» و«توزيع الدرجات» غير قابلين للتنفيذ كدرجات (ملاحظة G-11) ونُفّذ بديلاهما القابلان (Q09 وQ04).
7. **قيم الحالات** تستخدم تسميات أنواع enum الحية في القاعدة كما هي مربوطة بكل عمود (تحقق منها من الكتالوج لكل عمود قبل التشغيل: مثل `present/late/absent` لسجلات الحضور، و`under_review` للعذر و`submitted` للاعتراض، و`closed` لجلسات الحضور، و`withdrawn` للتسجيل المنسحب).
8. **نطاقات حتمية أمام البيانات الحية:** الاستعلامات مقيدة بمعرّفات البذرة (الفصل/الشعب/المستخدمون) فلا تتأثر بصفوف حية أخرى؛ واستثناءان موثقان: Q07 مقيد بقاعتي البذرة A101/A102 لأن في القاعدة 3 قاعات حية لقسم IT (TEST-RM-2/4/6)، وسياسة الحضور في البذرة سارية من 2026-12-20 بعد السياسة الحية (2026-12-17) فيعيد Q18 سياسة البذرة بوصفها الأحدث.

## ملخص النتائج

| الاستعلام | الوحدة                           | عائلة TST  | المتوقع (صفوف) | الفعلي (صفوف) | الحكم | وسيط الزمن (ms) |
| --------- | -------------------------------- | ---------- | -------------- | ------------- | ----- | --------------- |
| Q01       | إدارة المستخدمين والصلاحيات      | TST-USER   | 8              | 8             | مطابق | 0.304           |
| Q02       | المحاضرات والحضور                | TST-ATT    | 4              | 4             | مطابق | 0.466           |
| Q03       | المحاضرات والحضور                | TST-ATT    | 2              | 2             | مطابق | 0.08            |
| Q04       | المحاضرات والحضور                | TST-ATT    | 2              | 2             | مطابق | 0.08            |
| Q05       | الأعذار والطلبات                 | TST-ATT    | 2              | 2             | مطابق | 0.217           |
| Q06       | ملف الدكتور والمقررات والتكليفات | TST-USER   | 2              | 2             | مطابق | 0.079           |
| Q07       | القاعات والحجوزات                | TST-ROOM   | 1              | 1             | مطابق | 0.058           |
| Q08       | الاختبارات                       | TST-EXAM   | 2              | 2             | مطابق | 0.077           |
| Q09       | الاختبارات                       | TST-EXAM   | 2              | 2             | مطابق | 0.058           |
| Q10       | التصويت على الجداول              | TST-POLL   | 3              | 3             | مطابق | 0.067           |
| Q11       | اللوحات                          | TST-REPORT | 1              | 1             | مطابق | 0.469           |
| Q12       | الإشعارات                        | —          | 1              | 1             | مطابق | 0.023           |
| Q13       | الإشعارات                        | —          | 1              | 1             | مطابق | 0.056           |
| Q14       | التقارير والتصدير                | TST-REPORT | 6              | 6             | مطابق | 0.108           |
| Q15       | العمل دون اتصال والمزامنة        | TST-SYNC   | 3              | 3             | مطابق | 0.033           |
| Q16       | الإعدادات والسياسات              | —          | 2              | 2             | مطابق | 0.036           |
| Q17       | النسخ الاحتياطي والاستعادة       | —          | 3              | 3             | مطابق | 0.019           |
| Q18       | الإعدادات والسياسات              | TST-ATT    | 1              | 1             | مطابق | 0.035           |
| Q19       | المحاضرات والحضور                | TST-USER   | 3              | 3             | مطابق | 0.081           |

**الحصيلة: 19 مطابقًا من 19 استعلامًا** — كل النتائج مطابقة للمتوقع المحسوب يدويًا.

عمود «عائلة TST» يربط كل استعلام بمنطقة الاختبار المقابلة في جدول TST بـSRS (سبع عائلات: TST-USER/ATT/ROOM/EXAM/POLL/REPORT/SYNC). الاستعلامات الأربعة بلا عائلة (Q12 وQ13: الإشعارات وتسليماتها؛ Q16: الإعدادات؛ Q17: النسخ الاحتياطي) وحداتها لا منطقة مقابلة لها في جدول TST السبع، وتمثيلها وقبولها على جرد الوحدات الـ13 وفق الحسم 1.

الأزمنة خط أساس على حجم بيانات الاختبار الحالي (212 صف بذرة)؛ لا تُقارن بأحجام إنتاجية، ولا تحسين أو إعادة فهرسة داخل هذه المهمة.

## تفصيل الاستعلامات

### Q01 — طلاب ودكاترة قسم تقنية المعلومات في الفصل الحالي مع أدوارهم

- **الوحدة:** إدارة المستخدمين والصلاحيات (FR-001–FR-010)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.304 ms (التشغيلات الثلاث بعد الإحماء: 0.304, 0.37, 0.277 ms)

```sql
SELECT DISTINCT r.name AS role_name, u.full_name AS full_name
FROM public.users u
JOIN public.user_roles ur ON ur.user_id = u.id
JOIN public.roles r ON r.id = ur.role_id
WHERE u.id IN (
  SELECT s.user_id FROM public.students s
  JOIN public.student_enrollments e ON e.student_id = s.id
  JOIN public.course_sections cs ON cs.id = e.section_id
  JOIN public.courses c ON c.id = cs.course_id
  WHERE cs.term_id = '10000000-0000-4000-8000-000000000011' AND e.status = 'enrolled' AND c.department_id = (SELECT id FROM public.academic_departments WHERE code = 'IT')
  UNION
  SELECT i.user_id FROM public.instructors i
  JOIN public.instructor_assignments ia ON ia.instructor_id = i.id
  JOIN public.course_sections cs ON cs.id = ia.section_id
  JOIN public.courses c ON c.id = cs.course_id
  WHERE cs.term_id = '10000000-0000-4000-8000-000000000011' AND c.department_id = (SELECT id FROM public.academic_departments WHERE code = 'IT')
)
ORDER BY role_name, full_name;
```

**المتوقع** (8 صف/صفوف):

| الدور   | الاسم    |
| ------- | -------- |
| doctor  | دكتور 01 |
| doctor  | دكتور 02 |
| student | طالب 01  |
| student | طالب 02  |
| student | طالب 03  |
| student | طالب 04  |
| student | طالب 05  |
| student | طالب 06  |

**الفعلي** (8 صف/صفوف):

| الدور   | الاسم    |
| ------- | -------- |
| doctor  | دكتور 01 |
| doctor  | دكتور 02 |
| student | طالب 01  |
| student | طالب 02  |
| student | طالب 03  |
| student | طالب 04  |
| student | طالب 05  |
| student | طالب 06  |

### Q02 — جدول محاضرات شعبة برمجة 1 لأسبوع (مثال المهمة 1)

- **الوحدة:** المحاضرات والحضور (FR-011–FR-017)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.466 ms (التشغيلات الثلاث بعد الإحماء: 0.133, 7.405, 0.466 ms)

```sql
SELECT to_char(l.starts_at AT TIME ZONE 'Asia/Aden', 'YYYY-MM-DD HH24:MI') AS starts,
       to_char(l.ends_at AT TIME ZONE 'Asia/Aden', 'HH24:MI') AS ends,
       l.status AS status, c.title AS course, u.full_name AS instructor, r.code AS room
FROM public.lectures l
JOIN public.course_sections cs ON cs.id = l.section_id
JOIN public.courses c ON c.id = cs.course_id
JOIN public.instructors i ON i.id = l.instructor_id
JOIN public.users u ON u.id = i.user_id
JOIN public.rooms r ON r.id = l.room_id
WHERE l.section_id = '10000000-0000-4000-8000-000000000041'
  AND l.starts_at >= '2026-12-20 00:00+03' AND l.starts_at < '2026-12-27 00:00+03'
ORDER BY l.starts_at;
```

**المتوقع** (4 صف/صفوف):

| البدء            | الانتهاء | الحالة    | المقرر  | الدكتور  | القاعة |
| ---------------- | -------- | --------- | ------- | -------- | ------ |
| 2026-12-20 08:00 | 10:00    | completed | برمجة 1 | دكتور 01 | A101   |
| 2026-12-22 08:00 | 10:00    | completed | برمجة 1 | دكتور 01 | A101   |
| 2026-12-23 08:00 | 10:00    | cancelled | برمجة 1 | دكتور 01 | A101   |
| 2026-12-24 08:00 | 10:00    | scheduled | برمجة 1 | دكتور 01 | A101   |

**الفعلي** (4 صف/صفوف):

| البدء            | الانتهاء | الحالة    | المقرر  | الدكتور  | القاعة |
| ---------------- | -------- | --------- | ------- | -------- | ------ |
| 2026-12-20 08:00 | 10:00    | completed | برمجة 1 | دكتور 01 | A101   |
| 2026-12-22 08:00 | 10:00    | completed | برمجة 1 | دكتور 01 | A101   |
| 2026-12-23 08:00 | 10:00    | cancelled | برمجة 1 | دكتور 01 | A101   |
| 2026-12-24 08:00 | 10:00    | scheduled | برمجة 1 | دكتور 01 | A101   |

### Q03 — سجل حضور طالب في مقرر (مثال المهمة 2): طالب 07 في نظم معلومات إدارية

- **الوحدة:** المحاضرات والحضور (FR-027–FR-036)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.08 ms (التشغيلات الثلاث بعد الإحماء: 0.08, 0.139, 0.077 ms)

```sql
SELECT to_char(l.starts_at AT TIME ZONE 'Asia/Aden', 'YYYY-MM-DD') AS lecture_date, ar.status AS status
FROM public.attendance_records ar
JOIN public.attendance_sessions s ON s.id = ar.session_id
JOIN public.lectures l ON l.id = s.lecture_id
JOIN public.course_sections cs ON cs.id = l.section_id
WHERE ar.student_id = '10000000-0000-4000-8000-000000000207' AND cs.course_id = '10000000-0000-4000-8000-000000000033'
ORDER BY l.starts_at;
```

**المتوقع** (2 صف/صفوف):

| تاريخ المحاضرة | الحالة  |
| -------------- | ------- |
| 2026-12-20     | present |
| 2026-12-21     | absent  |

**الفعلي** (2 صف/صفوف):

| تاريخ المحاضرة | الحالة  |
| -------------- | ------- |
| 2026-12-20     | present |
| 2026-12-21     | absent  |

### Q04 — توزيع نسب الحضور لمقرر برمجة 1 (بديل «توزيع الدرجات» — انظر ملاحظة G-11)

- **الوحدة:** المحاضرات والحضور (FR-038)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.08 ms (التشغيلات الثلاث بعد الإحماء: 0.08, 0.103, 0.075 ms)

```sql
WITH per_student AS (
  SELECT ar.student_id,
         ROUND(100.0 * COUNT(*) FILTER (WHERE ar.status IN ('present', 'late')) / COUNT(*), 1) AS attendance_pct
  FROM public.attendance_records ar
  JOIN public.attendance_sessions s ON s.id = ar.session_id
  JOIN public.lectures l ON l.id = s.lecture_id
  WHERE l.section_id = '10000000-0000-4000-8000-000000000041'
  GROUP BY ar.student_id
)
SELECT attendance_pct, COUNT(*) AS students
FROM per_student
GROUP BY attendance_pct
ORDER BY attendance_pct DESC;
```

**المتوقع** (2 صف/صفوف):

| نسبة الحضور % | عدد الطلاب |
| ------------- | ---------- |
| 100.0         | 3          |
| 50.0          | 3          |

**الفعلي** (2 صف/صفوف):

| نسبة الحضور % | عدد الطلاب |
| ------------- | ---------- |
| 100.0         | 3          |
| 50.0          | 3          |

### Q05 — الأعذار والاعتراضات بانتظار المعالجة في الفصل الحالي

- **الوحدة:** الأعذار والطلبات (FR-044–FR-050)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.217 ms (التشغيلات الثلاث بعد الإحماء: 0.217, 0.332, 0.207 ms)

```sql
SELECT 'excuse' AS kind, st.student_number AS student_number, ae.status::text AS status
FROM public.absence_excuses ae
JOIN public.attendance_records ar ON ar.id = ae.attendance_record_id
JOIN public.students st ON st.id = ar.student_id
JOIN public.attendance_sessions s ON s.id = ar.session_id
JOIN public.lectures l ON l.id = s.lecture_id
JOIN public.course_sections cs ON cs.id = l.section_id
WHERE cs.term_id = '10000000-0000-4000-8000-000000000011' AND ae.status = 'under_review'
UNION ALL
SELECT 'appeal', st.student_number, aa.status::text
FROM public.attendance_appeals aa
JOIN public.attendance_records ar ON ar.id = aa.attendance_record_id
JOIN public.students st ON st.id = ar.student_id
JOIN public.attendance_sessions s ON s.id = ar.session_id
JOIN public.lectures l ON l.id = s.lecture_id
JOIN public.course_sections cs ON cs.id = l.section_id
WHERE cs.term_id = '10000000-0000-4000-8000-000000000011' AND aa.status = 'submitted'
ORDER BY kind;
```

**المتوقع** (2 صف/صفوف):

| النوع  | رقم الطالب  | الحالة       |
| ------ | ----------- | ------------ |
| appeal | QT-2026-006 | submitted    |
| excuse | QT-2026-003 | under_review |

**الفعلي** (2 صف/صفوف):

| النوع  | رقم الطالب  | الحالة       |
| ------ | ----------- | ------------ |
| appeal | QT-2026-006 | submitted    |
| excuse | QT-2026-003 | under_review |

### Q06 — شعب دكتور 02 في الفصل الحالي

- **الوحدة:** ملف الدكتور والمقررات والتكليفات (FR-051–FR-062)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.079 ms (التشغيلات الثلاث بعد الإحماء: 0.076, 0.083, 0.079 ms)

```sql
SELECT c.course_code AS course_code, c.title AS course, cs.section_code AS section_code
FROM public.instructor_assignments ia
JOIN public.course_sections cs ON cs.id = ia.section_id
JOIN public.courses c ON c.id = cs.course_id
WHERE ia.instructor_id = '10000000-0000-4000-8000-000000000222' AND cs.term_id = '10000000-0000-4000-8000-000000000011'
ORDER BY course_code;
```

**المتوقع** (2 صف/صفوف):

| رمز المقرر | المقرر             | الشعبة |
| ---------- | ------------------ | ------ |
| CS201      | قواعد بيانات       | 1      |
| IS101      | نظم معلومات إدارية | 1      |

**الفعلي** (2 صف/صفوف):

| رمز المقرر | المقرر             | الشعبة |
| ---------- | ------------------ | ------ |
| CS201      | قواعد بيانات       | 1      |
| IS101      | نظم معلومات إدارية | 1      |

### Q07 — توفر قاعتي قسم تقنية المعلومات A101 وA102 الثلاثاء 22 ديسمبر 08:00–10:00 (بلا حجز متداخل)

- **الوحدة:** القاعات والحجوزات (FR-063–FR-073)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.058 ms (التشغيلات الثلاث بعد الإحماء: 0.083, 0.058, 0.054 ms)

```sql
SELECT r.code AS code, r.name AS name, r.capacity AS capacity
FROM public.rooms r
WHERE r.department_id = (SELECT id FROM public.academic_departments WHERE code = 'IT')
  AND r.status = 'active'
  AND r.code IN ('A101', 'A102')
  AND NOT EXISTS (
    SELECT 1 FROM public.room_bookings b
    WHERE b.room_id = r.id
      AND b.starts_at < '2026-12-22 10:00+03'
      AND b.ends_at > '2026-12-22 08:00+03'
  )
ORDER BY code;
```

**المتوقع** (1 صف/صفوف):

| الرمز | القاعة   | السعة |
| ----- | -------- | ----- |
| A102  | قاعة 102 | 30    |

**الفعلي** (1 صف/صفوف):

| الرمز | القاعة   | السعة |
| ----- | -------- | ----- |
| A102  | قاعة 102 | 30    |

### Q08 — جدول اختبارات الفصل الحالي

- **الوحدة:** الاختبارات (FR-074–FR-083)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.077 ms (التشغيلات الثلاث بعد الإحماء: 0.071, 0.081, 0.077 ms)

```sql
SELECT e.exam_type AS exam_type, c.title AS course,
       to_char(e.starts_at AT TIME ZONE 'Asia/Aden', 'YYYY-MM-DD HH24:MI') AS starts
FROM public.exams e
JOIN public.course_sections cs ON cs.id = e.section_id
JOIN public.courses c ON c.id = cs.course_id
WHERE cs.term_id = '10000000-0000-4000-8000-000000000011'
ORDER BY e.starts_at;
```

**المتوقع** (2 صف/صفوف):

| نوع الاختبار | المقرر             | البدء            |
| ------------ | ------------------ | ---------------- |
| final        | برمجة 1            | 2026-12-27 09:00 |
| midterm      | نظم معلومات إدارية | 2026-12-28 09:00 |

**الفعلي** (2 صف/صفوف):

| نوع الاختبار | المقرر             | البدء            |
| ------------ | ------------------ | ---------------- |
| final        | برمجة 1            | 2026-12-27 09:00 |
| midterm      | نظم معلومات إدارية | 2026-12-28 09:00 |

### Q09 — توزيع مقاعد اختبار برمجة 1 النهائي على القاعات (بديل «نتائج اختبار» — انظر ملاحظة G-11)

- **الوحدة:** الاختبارات (FR-074–FR-083)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.058 ms (التشغيلات الثلاث بعد الإحماء: 0.041, 0.058, 0.059 ms)

```sql
SELECT r.code AS room, COUNT(*) AS students, MIN(esa.seat_number) AS first_seat, MAX(esa.seat_number) AS last_seat
FROM public.exam_student_assignments esa
JOIN public.rooms r ON r.id = esa.room_id
WHERE esa.exam_id = '10000000-0000-4000-8000-000000000801'
GROUP BY r.code
ORDER BY room;
```

**المتوقع** (2 صف/صفوف):

| القاعة | الطلاب | أول مقعد | آخر مقعد |
| ------ | ------ | -------- | -------- |
| A101   | 4      | 1        | 4        |
| B201   | 2      | 1        | 2        |

**الفعلي** (2 صف/صفوف):

| القاعة | الطلاب | أول مقعد | آخر مقعد |
| ------ | ------ | -------- | -------- |
| A101   | 4      | 1        | 4        |
| B201   | 2      | 1        | 2        |

### Q10 — نتائج التصويت على الجدول: أصوات كل خيار ونسبتها

- **الوحدة:** التصويت على الجداول (FR-084–FR-095)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.067 ms (التشغيلات الثلاث بعد الإحماء: 0.066, 0.105, 0.067 ms)

```sql
SELECT po.schedule_reference AS option_name, COUNT(pv.id) AS votes,
       ROUND(100.0 * COUNT(pv.id) / SUM(COUNT(pv.id)) OVER (), 1) AS pct
FROM public.poll_options po
LEFT JOIN public.poll_votes pv ON pv.option_id = po.id
WHERE po.poll_id = '10000000-0000-4000-8000-000000000901'
GROUP BY po.id, po.schedule_reference, po.display_order
ORDER BY po.display_order;
```

**المتوقع** (3 صف/صفوف):

| الخيار   | الأصوات | النسبة % |
| -------- | ------- | -------- |
| الجدول أ | 4       | 50.0     |
| الجدول ب | 3       | 37.5     |
| الجدول ج | 1       | 12.5     |

**الفعلي** (3 صف/صفوف):

| الخيار   | الأصوات | النسبة % |
| -------- | ------- | -------- |
| الجدول أ | 4       | 50.0     |
| الجدول ب | 3       | 37.5     |
| الجدول ج | 1       | 12.5     |

### Q11 — مؤشرات لوحة قسم تقنية المعلومات (تسجيلات نشطة، شعب، محاضرات الأسبوع، طلبات معلّقة)

- **الوحدة:** اللوحات (FR-096–FR-103)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.469 ms (التشغيلات الثلاث بعد الإحماء: 0.469, 0.507, 0.431 ms)

```sql
SELECT
  (SELECT COUNT(*) FROM public.student_enrollments e
   JOIN public.course_sections cs ON cs.id = e.section_id
   JOIN public.courses c ON c.id = cs.course_id
   WHERE cs.term_id = '10000000-0000-4000-8000-000000000011' AND e.status = 'enrolled' AND c.department_id = (SELECT id FROM public.academic_departments WHERE code = 'IT')) AS active_enrollments,
  (SELECT COUNT(*) FROM public.course_sections cs
   JOIN public.courses c ON c.id = cs.course_id
   WHERE cs.term_id = '10000000-0000-4000-8000-000000000011' AND c.department_id = (SELECT id FROM public.academic_departments WHERE code = 'IT')) AS sections,
  (SELECT COUNT(*) FROM public.lectures l
   JOIN public.course_sections cs ON cs.id = l.section_id
   JOIN public.courses c ON c.id = cs.course_id
   WHERE cs.term_id = '10000000-0000-4000-8000-000000000011' AND c.department_id = (SELECT id FROM public.academic_departments WHERE code = 'IT')
     AND l.starts_at >= '2026-12-20 00:00+03' AND l.starts_at < '2026-12-27 00:00+03') AS lectures_this_week,
  (SELECT COUNT(*) FROM public.absence_excuses ae
   JOIN public.attendance_records ar ON ar.id = ae.attendance_record_id
   JOIN public.attendance_sessions s ON s.id = ar.session_id
   JOIN public.lectures l ON l.id = s.lecture_id
   JOIN public.course_sections cs ON cs.id = l.section_id
   JOIN public.courses c ON c.id = cs.course_id
   WHERE cs.term_id = '10000000-0000-4000-8000-000000000011' AND ae.status = 'under_review' AND c.department_id = (SELECT id FROM public.academic_departments WHERE code = 'IT'))
  +
  (SELECT COUNT(*) FROM public.attendance_appeals aa
   JOIN public.attendance_records ar ON ar.id = aa.attendance_record_id
   JOIN public.attendance_sessions s ON s.id = ar.session_id
   JOIN public.lectures l ON l.id = s.lecture_id
   JOIN public.course_sections cs ON cs.id = l.section_id
   JOIN public.courses c ON c.id = cs.course_id
   WHERE cs.term_id = '10000000-0000-4000-8000-000000000011' AND aa.status = 'submitted' AND c.department_id = (SELECT id FROM public.academic_departments WHERE code = 'IT')) AS pending_requests;
```

**المتوقع** (1 صف/صفوف):

| تسجيلات نشطة | شعب | محاضرات الأسبوع | طلبات معلّقة |
| ------------ | --- | --------------- | ----------- |
| 10           | 2   | 7               | 2           |

**الفعلي** (1 صف/صفوف):

| تسجيلات نشطة | شعب | محاضرات الأسبوع | طلبات معلّقة |
| ------------ | --- | --------------- | ----------- |
| 10           | 2   | 7               | 2           |

### Q12 — إشعارات طالب 01 غير المقروءة

- **الوحدة:** الإشعارات (FR-104–FR-114)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.023 ms (التشغيلات الثلاث بعد الإحماء: 0.021, 0.024, 0.023 ms)

```sql
SELECT n.type AS type, n.title AS title
FROM public.notifications n
WHERE n.recipient_id = '10000000-0000-4000-8000-000000000101' AND n.read_at IS NULL
ORDER BY n.created_at;
```

**المتوقع** (1 صف/صفوف):

| النوع         | العنوان                  |
| ------------- | ------------------------ |
| exam_schedule | جدول الاختبارات النهائية |

**الفعلي** (1 صف/صفوف):

| النوع         | العنوان                  |
| ------------- | ------------------------ |
| exam_schedule | جدول الاختبارات النهائية |

### Q13 — تسليمات الإشعارات الفاشلة

- **الوحدة:** الإشعارات (FR-104–FR-114)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.056 ms (التشغيلات الثلاث بعد الإحماء: 0.056, 0.057, 0.053 ms)

```sql
SELECT n.type AS type, d.channel AS channel, d.status AS status
FROM public.notification_deliveries d
JOIN public.notifications n ON n.id = d.notification_id
WHERE d.status = 'failed' AND n.recipient_id IN ('10000000-0000-4000-8000-000000000101', '10000000-0000-4000-8000-000000000102', '10000000-0000-4000-8000-000000000113')
ORDER BY n.created_at;
```

**المتوقع** (1 صف/صفوف):

| نوع الإشعار | القناة | الحالة |
| ----------- | ------ | ------ |
| poll_result | email  | failed |

**الفعلي** (1 صف/صفوف):

| نوع الإشعار | القناة | الحالة |
| ----------- | ------ | ------ |
| poll_result | email  | failed |

### Q14 — تقرير حضور شعبة برمجة 1 (حاضر/متأخر/غائب ونسبة الغياب لكل طالب)

- **الوحدة:** التقارير والتصدير (FR-115–FR-125)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.108 ms (التشغيلات الثلاث بعد الإحماء: 0.111, 0.106, 0.108 ms)

```sql
SELECT st.student_number AS student_number,
       COUNT(*) FILTER (WHERE ar.status = 'present') AS present,
       COUNT(*) FILTER (WHERE ar.status = 'late') AS late,
       COUNT(*) FILTER (WHERE ar.status = 'absent') AS absent,
       ROUND(100.0 * COUNT(*) FILTER (WHERE ar.status = 'absent') / COUNT(*), 1) AS absence_pct
FROM public.attendance_records ar
JOIN public.students st ON st.id = ar.student_id
JOIN public.attendance_sessions s ON s.id = ar.session_id
JOIN public.lectures l ON l.id = s.lecture_id
WHERE l.section_id = '10000000-0000-4000-8000-000000000041'
GROUP BY st.student_number
ORDER BY student_number;
```

**المتوقع** (6 صف/صفوف):

| رقم الطالب  | حاضر | متأخر | غائب | نسبة الغياب % |
| ----------- | ---- | ----- | ---- | ------------- |
| QT-2026-001 | 2    | 0     | 0    | 0.0           |
| QT-2026-002 | 1    | 0     | 1    | 50.0          |
| QT-2026-003 | 1    | 0     | 1    | 50.0          |
| QT-2026-004 | 1    | 1     | 0    | 0.0           |
| QT-2026-005 | 1    | 1     | 0    | 0.0           |
| QT-2026-006 | 1    | 0     | 1    | 50.0          |

**الفعلي** (6 صف/صفوف):

| رقم الطالب  | حاضر | متأخر | غائب | نسبة الغياب % |
| ----------- | ---- | ----- | ---- | ------------- |
| QT-2026-001 | 2    | 0     | 0    | 0.0           |
| QT-2026-002 | 1    | 0     | 1    | 50.0          |
| QT-2026-003 | 1    | 0     | 1    | 50.0          |
| QT-2026-004 | 1    | 1     | 0    | 0.0           |
| QT-2026-005 | 1    | 1     | 0    | 0.0           |
| QT-2026-006 | 1    | 0     | 1    | 50.0          |

### Q15 — عمليات المزامنة بحسب الحالة

- **الوحدة:** العمل دون اتصال والمزامنة (FR-126–FR-140)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.033 ms (التشغيلات الثلاث بعد الإحماء: 0.033, 0.064, 0.028 ms)

```sql
SELECT status AS status, COUNT(*) AS operations
FROM public.sync_operations
WHERE user_id IN ('10000000-0000-4000-8000-000000000101', '10000000-0000-4000-8000-000000000102', '10000000-0000-4000-8000-000000000103', '10000000-0000-4000-8000-000000000114')
GROUP BY status
ORDER BY status::text;
```

**المتوقع** (3 صف/صفوف):

| الحالة    | العمليات |
| --------- | -------- |
| completed | 3        |
| failed    | 1        |
| pending   | 1        |

**الفعلي** (3 صف/صفوف):

| الحالة    | العمليات |
| --------- | -------- |
| completed | 3        |
| failed    | 1        |
| pending   | 1        |

### Q16 — إعدادات قسم تقنية المعلومات على نطاق القسم

- **الوحدة:** الإعدادات والسياسات (FR-141–FR-148)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.036 ms (التشغيلات الثلاث بعد الإحماء: 0.037, 0.036, 0.035 ms)

```sql
SELECT setting_key, setting_value
FROM public.system_settings
WHERE scope_type = 'department' AND scope_id = (SELECT id FROM public.academic_departments WHERE code = 'IT')
ORDER BY setting_key;
```

**المتوقع** (2 صف/صفوف):

| المفتاح                    | القيمة |
| -------------------------- | ------ |
| qt.attendance_code_minutes | 10     |
| qt.poll_open_days          | 14     |

**الفعلي** (2 صف/صفوف):

| المفتاح                    | القيمة |
| -------------------------- | ------ |
| qt.attendance_code_minutes | 10     |
| qt.poll_open_days          | 14     |

### Q17 — أحدث ثلاث مهام نسخ احتياطي

- **الوحدة:** النسخ الاحتياطي والاستعادة (FR-149–FR-155)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.019 ms (التشغيلات الثلاث بعد الإحماء: 0.019, 0.023, 0.019 ms)

```sql
SELECT storage_reference, status
FROM public.backup_jobs
WHERE started_at >= '2026-12-19 00:00+03'
ORDER BY started_at DESC LIMIT 3;
```

**المتوقع** (3 صف/صفوف):

| مرجع النسخة                | الحالة    |
| -------------------------- | --------- |
| qt-backup-2026-12-20-retry | failed    |
| qt-backup-2026-12-20       | completed |
| qt-backup-2026-12-19       | completed |

**الفعلي** (3 صف/صفوف):

| مرجع النسخة                | الحالة    |
| -------------------------- | --------- |
| qt-backup-2026-12-20-retry | failed    |
| qt-backup-2026-12-20       | completed |
| qt-backup-2026-12-19       | completed |

### Q18 — سياسة الحضور السارية لقسم تقنية المعلومات (حد التأخر وحد الغياب)

- **الوحدة:** الإعدادات والسياسات (FR-141–FR-148)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.035 ms (التشغيلات الثلاث بعد الإحماء: 0.035, 0.036, 0.029 ms)

```sql
SELECT late_threshold, absence_limit
FROM public.attendance_policies
WHERE department_id = (SELECT id FROM public.academic_departments WHERE code = 'IT')
ORDER BY effective_from DESC LIMIT 1;
```

**المتوقع** (1 صف/صفوف):

| حد التأخر (دقيقة) | حد الغياب (محاضرات) |
| ----------------- | ------------------- |
| 15                | 6                   |

**الفعلي** (1 صف/صفوف):

| حد التأخر (دقيقة) | حد الغياب (محاضرات) |
| ----------------- | ------------------- |
| 15                | 6                   |

### Q19 — طلاب شعبة تحليل نظم المسجلون فعليًا (مثال المهمة 4)

- **الوحدة:** المحاضرات والحضور (FR-011–FR-043)
- **الحكم:** مطابق — الفعلي يساوي المتوقع صفًا وعددًا
- **وسيط زمن التنفيذ:** 0.081 ms (التشغيلات الثلاث بعد الإحماء: 0.074, 0.123, 0.081 ms)

```sql
SELECT st.student_number AS student_number, u.full_name AS full_name
FROM public.student_enrollments e
JOIN public.students st ON st.id = e.student_id
JOIN public.users u ON u.id = st.user_id
WHERE e.section_id = '10000000-0000-4000-8000-000000000044' AND e.status = 'enrolled'
ORDER BY student_number;
```

**المتوقع** (3 صف/صفوف):

| رقم الطالب  | الاسم   |
| ----------- | ------- |
| QT-2026-007 | طالب 07 |
| QT-2026-008 | طالب 08 |
| QT-2026-009 | طالب 09 |

**الفعلي** (3 صف/صفوف):

| رقم الطالب  | الاسم   |
| ----------- | ------- |
| QT-2026-007 | طالب 07 |
| QT-2026-008 | طالب 08 |
| QT-2026-009 | طالب 09 |

## ملاحظة فجوة بنيوية G-11 — مثالا المهمة غير القابلين للتنفيذ كدرجات

- **«توزيع الدرجات لمقرر»:** لا يوجد أي عمود درجة/علامة/نتيجة رقمية في الجداول الـ54 (بحث `score|grade|mark|degree` في بنية Task01 = صفر؛ بند G-11 في جرد مهمة سلامة البيانات، وظهر **STRUCTURAL** في تشغيل المدير الحي 17 ديسمبر 2026). البديل المنفَّذ: **Q04** (توزيع نسب الحضور لمقرر — FR-038 يحسب نسب الحضور والغياب من سجلات الحضور).
- **«نتائج اختبار لشعبة»:** جداول الاختبارات تحمل توزيع القاعات والمقاعد فقط (`exam_room_assignments` / `exam_student_assignments` — `seat_number` عدد صحيح) بلا أي عمود نتيجة. البديل المنفَّذ: **Q09** (توزيع مقاعد الاختبار على القاعات).
- **التوصية المرفوعة:** حسم نموذج الدرجات (جدول/أعمدة ودرجة عظمى) في مهمة مخطط مستقلة قبل بناء أي واجهة تعرض درجات؛ لا يُعالج ذلك داخل هذه المهمة (حدودها: صحة الاستعلامات وخط الأساس فقط).

## جرد البذرة

بذرة حتمية بمعرّفات ثابتة داخل معاملة `ROLLBACK` (القسم IT/IS قائمان ويُشار إليهما بالرمز):

| الجدول | صفوف البذرة |
| ------ | ----------- |

| `academic_years` | 1 |
| `academic_terms` | 1 |
| `academic_programs` | 2 |
| `courses` | 4 |
| `course_sections` | 4 |
| `roles` | 2 |
| `users` | 15 |
| `user_roles` | 15 |
| `user_departments` | 15 |
| `students` | 12 |
| `instructors` | 3 |
| `student_enrollments` | 20 |
| `instructor_assignments` | 4 |
| `rooms` | 4 |
| `room_availabilities` | 2 |
| `lectures` | 13 |
| `room_bookings` | 7 |
| `attendance_sessions` | 6 |
| `attendance_records` | 31 |
| `absence_excuses` | 1 |
| `attendance_appeals` | 1 |
| `instructor_attendances` | 3 |
| `exams` | 2 |
| `exam_room_assignments` | 2 |
| `exam_student_assignments` | 6 |
| `exam_invigilators` | 2 |
| `schedule_polls` | 1 |
| `poll_options` | 3 |
| `poll_votes` | 8 |
| `notifications` | 4 |
| `notification_deliveries` | 4 |
| `sync_operations` | 5 |
| `sync_conflicts` | 1 |
| `backup_jobs` | 3 |
| `report_jobs` | 1 |
| `export_artifacts` | 1 |
| `system_settings` | 2 |
| `attendance_policies` | 1 |
| **المجموع** | **212 صفًا في 38 جدولًا** |

أبرز ملامح البذرة: أسبوع محاضرات 20–24 ديسمبر 2026 (13 محاضرة: 6 مكتملة بجلسات حضور، 1 ملغاة، 6 مجدولة)، 31 سجل حضور بمزيج معروف (حاضر/غائب/متأخر) يجعل النسب قابلة للحساب اليدوي الدقيق، تسجيل منسحب واحد لاختبار تصفية الحالات، اختبار نهائي بتوزيع مقاعد 4+2، تصويت بأصوات 4/3/1، إشعار غير مقروء وتسليم فاشل، عمليات مزامنة 3/1/1، وثلاث مهام نسخ احتياطي. بعد `ROLLBACK` لا يبقى أي صف من البذرة (تحقق ختامي في ملف SQL: عدد محاضرات الاختبار بعد التراجع = 0).

## خط الأساس الزمني

وسائط زمن التنفيذ المسجلة أعلاه هي خط الأساس الموثق على حجم بيانات الاختبار الحالي. أي بطء غير متوقع يُوثَّق ويُرفع في مهمة مستقلة؛ لا تحسين أداء أو إعادة فهرسة داخل هذه المهمة.

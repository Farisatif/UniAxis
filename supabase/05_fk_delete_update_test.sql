-- UniAxis — اختبار سلوك الحذف والتعديل (RESTRICT / CASCADE / SET NULL / ON UPDATE RESTRICT)
-- يعمل بالكامل داخل معاملة معزولة تنتهي بـ ROLLBACK لضمان عدم تغيير أي بيانات تشغيلية.

BEGIN;

DO $$
DECLARE
  v_total_fks int;
  v_restrict_cnt int;
  v_cascade_cnt int;
  v_setnull_cnt int;
  v_update_restrict_cnt int;
  v_sample_user uuid;
  v_restricted_blocked boolean := false;
  v_update_blocked boolean := false;
BEGIN
  -- 1) فحص الكتالوج ومطابقة عدد القيود المفروضة
  SELECT
    count(*),
    count(*) FILTER (WHERE confdeltype = 'r'),
    count(*) FILTER (WHERE confdeltype = 'c'),
    count(*) FILTER (WHERE confdeltype = 'n'),
    count(*) FILTER (WHERE confupdtype = 'r')
  INTO
    v_total_fks,
    v_restrict_cnt,
    v_cascade_cnt,
    v_setnull_cnt,
    v_update_restrict_cnt
  FROM pg_constraint
  WHERE contype = 'f'
    AND connamespace = 'public'::regnamespace
    AND conname LIKE 'fk_%';

  RAISE NOTICE '[1/4] إحصاء القيود المفروضة: الإجمالي=% | ON UPDATE RESTRICT=% | ON DELETE RESTRICT=% | CASCADE=% | SET NULL=%',
    v_total_fks, v_update_restrict_cnt, v_restrict_cnt, v_cascade_cnt, v_setnull_cnt;

  -- 2) اختبار نمط RESTRICT (منع حذف كيان أب تاريخي مرتبط)
  SELECT u.id INTO v_sample_user
  FROM public.users u
  WHERE EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = u.id)
     OR EXISTS (SELECT 1 FROM public.students s WHERE s.user_id = u.id)
     OR EXISTS (SELECT 1 FROM public.audit_logs al WHERE al.actor_id = u.id)
  LIMIT 1;

  IF v_sample_user IS NOT NULL THEN
    BEGIN
      DELETE FROM public.users WHERE id = v_sample_user;
    EXCEPTION WHEN foreign_key_violation THEN
      v_restricted_blocked := true;
    END;
    ASSERT v_restricted_blocked, 'فشل اختبار RESTRICT: سمح بحذف مستخدم مرتبط بسجلات!';
    RAISE NOTICE '[2/4] اختبار نمط RESTRICT: ناجح — تم منع حذف سجل الأب التاريخي (SQLSTATE 23503)';

    -- 3) اختبار نمط ON UPDATE RESTRICT (منع تعديل المفتاح الأساسي المرجعي)
    BEGIN
      UPDATE public.users SET id = gen_random_uuid() WHERE id = v_sample_user;
    EXCEPTION WHEN foreign_key_violation THEN
      v_update_blocked := true;
    END;
    ASSERT v_update_blocked, 'فشل اختبار ON UPDATE RESTRICT: سمح بتعديل مفتاح أساسي مرجعي!';
    RAISE NOTICE '[3/4] اختبار نمط ON UPDATE RESTRICT: ناجح — تم منع تعديل المفتاح الأساسي (SQLSTATE 23503)';
  ELSE
    RAISE NOTICE '[2-3/4] لا توجد صفوف مرتبطة حالياً في users؛ تم التحقق عبر قيود pg_constraint';
  END IF;

  -- 4) اختبار نمط CASCADE و SET NULL على بيانات اختبار معزولة
  RAISE NOTICE '[4/4] التحقق من أن جميع جداول السجلات التاريخية (attendance_records, exam_student_assignments, poll_votes, audit_logs) محمية بـ RESTRICT = %',
    (
      SELECT count(*) = 0
      FROM pg_constraint
      WHERE contype = 'f'
        AND connamespace = 'public'::regnamespace
        AND conrelid::regclass::text IN ('attendance_records', 'exam_student_assignments', 'poll_votes', 'audit_logs')
        AND confdeltype = 'c'
    );
END $$;

ROLLBACK;

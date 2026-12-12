import { beforeEach, describe, expect, it } from 'vitest';
import {
  amendPendingOperationPayload,
  clearQueueAlerts,
  enqueueDeferredOperation,
  getPendingOperationsCount,
  getQueueAlerts,
  listPendingOperations,
  removePendingOperation,
  toSafeOperationSummary,
} from '../deferredQueue';
import { MAX_DEFERRED_QUEUE_ITEMS } from '../deferredOperations.types';
import {
  installMockIndexedDb,
  resetMockIndexedDb,
  setForceNextWriteError,
} from './mockIndexedDb';

describe('حفظ العمليات المؤجلة — Deferred Offline Operations Queue (§3.1 - §3.4)', () => {
  beforeEach(() => {
    installMockIndexedDb();
    resetMockIndexedDb();
    clearQueueAlerts();
  });

  it('1) يقبل العمليات المسموحة لكل دور ويحفظها كاملة بمعرّف فريد ووقت إنشاء ثابت', async () => {
    const att = await enqueueDeferredOperation({
      type: 'attendance.record',
      actorId: 'inst-101',
      actorRole: 'instructor',
      targetLabel: 'محاضرة CS-401 — الشعبة 1',
      payload: {
        lectureId: 'lec-1',
        sessionDate: '2026-12-12',
        records: [{ studentId: 'stu-1', status: 'present' }],
        token: 'SHOULD_BE_STRIPPED',
      },
    });

    const req = await enqueueDeferredOperation({
      type: 'request.submit',
      actorId: 'stu-202',
      actorRole: 'student',
      targetLabel: 'طلب عذر غياب — CS-405',
      payload: { requestKind: 'absence_excuse', reason: 'تقرير طبي' },
    });

    const note = await enqueueDeferredOperation({
      type: 'note.upsert',
      actorId: 'stu-202',
      actorRole: 'student',
      targetLabel: 'ملاحظة محاضرة CS-408',
      payload: { entityId: 'lec-8', noteText: 'مراجعة الفصل الرابع' },
    });

    expect(att.deduplicated).toBe(false);
    expect(att.operation.clientOperationId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(att.operation.createdAt).toBeTruthy();
    expect(att.operation.payload.token).toBeUndefined();
    expect(req.operation.status).toBe('pending');
    expect(note.operation.createdSeq).toBe(3);
    expect(await getPendingOperationsCount()).toBe(3);

    const safeSummary = toSafeOperationSummary(att.operation);
    expect('payload' in safeSummary).toBe(false);
    expect(safeSummary.targetLabel).toBe('محاضرة CS-401 — الشعبة 1');
  });

  it('2) يرفض العمليات الحساسة والمالية والاعتمادات النهائية والأدوار غير المخوّلة برسالة واضحة ويطلق تنبيهاً', async () => {
    await expect(
      enqueueDeferredOperation({
        type: 'grade.publish',
        actorId: 'inst-101',
        actorRole: 'instructor',
        targetLabel: 'نشر درجات CS-401',
        payload: { courseId: 'CS-401' },
      })
    ).rejects.toThrow(/الدرجات الرسمية/);

    await expect(
      enqueueDeferredOperation({
        type: 'financial.transaction',
        actorId: 'stu-202',
        actorRole: 'student',
        targetLabel: 'سداد رسوم دراسية',
        payload: { amount: 500 },
      })
    ).rejects.toThrow(/العمليات المالية/);

    await expect(
      enqueueDeferredOperation({
        type: 'schedule.final_approve',
        actorId: 'admin-1',
        actorRole: 'admin',
        targetLabel: 'اعتماد نهائي لجدول الفصل',
        payload: { termId: '2026-1' },
      })
    ).rejects.toThrow(/الاعتماد النهائي/);

    await expect(
      enqueueDeferredOperation({
        type: 'attendance.record',
        actorId: 'stu-202',
        actorRole: 'student',
        targetLabel: 'محاولة رصد حضور من طالب',
        payload: {
          lectureId: 'lec-1',
          sessionDate: '2026-12-12',
          records: [{ studentId: 'stu-202', status: 'present' }],
        },
      })
    ).rejects.toThrow(/غير مخوّل/);

    expect(await getPendingOperationsCount()).toBe(0);
    expect(getQueueAlerts().length).toBe(4);
  });

  it('3) يحافظ على بقاء العمليات وترتيب إنشائها بعد إغلاق التطبيق/المتصفح وإعادة فتحه', async () => {
    const first = await enqueueDeferredOperation({
      type: 'note.upsert',
      actorId: 'stu-1',
      actorRole: 'student',
      targetLabel: 'ملاحظة 1',
      payload: { entityId: 'e-1', noteText: 'أول ملاحظة' },
    });
    const second = await enqueueDeferredOperation({
      type: 'request.submit',
      actorId: 'stu-1',
      actorRole: 'student',
      targetLabel: 'طلب 2',
      payload: { requestKind: 'appeal', reason: 'مراجعة حضور' },
    });

    const persisted = await listPendingOperations('stu-1');
    expect(persisted).toHaveLength(2);
    expect(persisted[0].clientOperationId).toBe(first.operation.clientOperationId);
    expect(persisted[0].createdAt).toBe(first.operation.createdAt);
    expect(persisted[1].clientOperationId).toBe(second.operation.clientOperationId);
  });

  it('4) يمنع حفظ العملية مرتين عند اهتزاز الاتصال أو النقر المزدوج (Idempotency / Deduplication)', async () => {
    const input = {
      type: 'attendance.record',
      actorId: 'inst-55',
      actorRole: 'instructor',
      targetLabel: 'محاضرة CS-408',
      payload: {
        lectureId: 'lec-408',
        sessionDate: '2026-12-12',
        records: [{ studentId: 'stu-9', status: 'present' }],
      },
    };

    const firstAttempt = await enqueueDeferredOperation(input);
    const flickerRetry = await enqueueDeferredOperation(input);

    expect(firstAttempt.deduplicated).toBe(false);
    expect(flickerRetry.deduplicated).toBe(true);
    expect(flickerRetry.operation.clientOperationId).toBe(
      firstAttempt.operation.clientOperationId
    );
    expect(await getPendingOperationsCount('inst-55')).toBe(1);
  });

  it('5) يمنع تعديل الحقول الثابتة أو حذف العملية من غير صاحبها أو دون تأكيد صريح', async () => {
    const { operation } = await enqueueDeferredOperation({
      type: 'note.upsert',
      actorId: 'stu-owner',
      actorRole: 'student',
      targetLabel: 'ملاحظة خاصة',
      payload: { entityId: 'e-99', noteText: 'نص أولي' },
    });

    await expect(
      amendPendingOperationPayload(operation.clientOperationId, 'stu-owner', {
        createdAt: '2020-01-01T00:00:00.000Z',
      })
    ).rejects.toThrow(/وقت إنشائها الأصلي/);

    await expect(
      removePendingOperation(operation.clientOperationId, {
        requesterId: 'stu-owner',
        confirmed: false,
      })
    ).rejects.toThrow(/تأكيداً صريحاً/);

    await expect(
      removePendingOperation(operation.clientOperationId, {
        requesterId: 'other-user',
        confirmed: true,
      })
    ).rejects.toThrow(/مستخدماً آخر/);

    const amended = await amendPendingOperationPayload(
      operation.clientOperationId,
      'stu-owner',
      { noteText: 'نص محدّث قبل الإرسال' }
    );
    expect(amended.payload.noteText).toBe('نص محدّث قبل الإرسال');
    expect(amended.createdAt).toBe(operation.createdAt);

    await removePendingOperation(operation.clientOperationId, {
      requesterId: 'stu-owner',
      confirmed: true,
    });
    expect(await getPendingOperationsCount('stu-owner')).toBe(0);
  });

  it('6) يختبر امتلاء الطابور (500 عملية) ويرفض الزيادة أو فشل التخزين بتنبيه صريح دون فقدان أي عملية سابقة', async () => {
    for (let i = 1; i <= MAX_DEFERRED_QUEUE_ITEMS; i++) {
      await enqueueDeferredOperation({
        type: 'note.upsert',
        actorId: 'stress-user',
        actorRole: 'student',
        targetLabel: `ملاحظة ضغط #${i}`,
        payload: { entityId: `ent-${i}`, noteText: `محتوى ${i}` },
      });
    }

    expect(await getPendingOperationsCount('stress-user')).toBe(MAX_DEFERRED_QUEUE_ITEMS);

    await expect(
      enqueueDeferredOperation({
        type: 'note.upsert',
        actorId: 'stress-user',
        actorRole: 'student',
        targetLabel: 'عملية زائدة 501',
        payload: { entityId: 'ent-501', noteText: 'فائض' },
      })
    ).rejects.toThrow(/امتلأ طابور العمليات المؤجلة/);

    expect(await getPendingOperationsCount('stress-user')).toBe(MAX_DEFERRED_QUEUE_ITEMS);

    resetMockIndexedDb();
    clearQueueAlerts();
    setForceNextWriteError(new Error('Simulated Disk Full'));
    await expect(
      enqueueDeferredOperation({
        type: 'request.submit',
        actorId: 'user-fail',
        actorRole: 'student',
        targetLabel: 'طلب أثناء عطل التخزين',
        payload: { requestKind: 'excuse', reason: 'اختبار فشل' },
      })
    ).rejects.toThrow(/فشل حفظ العملية محلياً/);

    expect(getQueueAlerts()[0]?.code).toBe('STORAGE_WRITE_FAILED');
  }, 20000);
});

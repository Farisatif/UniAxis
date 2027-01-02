/**
 * خدمة الحضور/الاحتساب — المسار الوحيد الذي يغيّر حالة سجلات
 * الحضور أثرًا لقرار (ومنها اعتماد عذر).
 *
 * لا توجد في المستودع خدمة حضور/احتساب قائمة قبل هذا الملف
 * (النسبة كانت محسوبة داخل خدمة الأعذار، والتقارير تحسبها
 * داخليًا من attendance_records)؛ فهذا الملف هو خدمة الحضور
 * التي تمر عبرها خدمة الأعذار، بدل تعديل الجدول مباشرة.
 * كل تغيير حالة يُسجَّل في attendance_revisions (الاحتفاظ
 * بتاريخ التعديلات الحساسة — SRS ‏5.3.2) بالقديم والجديد
 * والمغيِّر والسبب.
 */

export interface AttendanceAbsence {
  id: string;
  studentId: string;
  status: string;
  occurredAt: string;
  termClosed: boolean;
}

export interface AttendanceEffectRepository {
  listAbsences(studentId: string): Promise<AttendanceAbsence[]>;
  updateAbsenceStatus(id: string, status: string): Promise<void>;
  recordAttendanceRevision(entry: {
    attendanceRecordId: string;
    oldValue: string;
    newValue: string;
    changedBy: string;
    reason: string;
  }): Promise<void>;
}

export function createAttendanceService(repo: AttendanceEffectRepository) {
  /** نسبة غياب الطالب بعد أثر الأعذار المعتمدة (SRS ‏FR-042: إعادة الحساب عند الاعتماد). */
  async function absenceRate(studentId: string): Promise<number> {
    const absences = await repo.listAbsences(studentId);
    if (absences.length === 0) return 0;
    const unexcused = absences.filter((a) => a.status === "absent").length;
    return Math.round((unexcused / absences.length) * 10000) / 100;
  }

  /**
   * أثر اعتماد عذر: غيابات الفترة غير المعذورة أصلًا وفي فصل
   * غير مغلق تتحول إلى «بعذر»، مع تسجيل كل تغيير في سجل
   * المراجعات، ثم إعادة حساب النسبة قبل/بعد.
   */
  async function applyExcusedAbsences(input: {
    studentId: string;
    periodStart: string;
    periodEnd: string;
    actorId: string;
    excuseId: string;
  }): Promise<{ convertedIds: string[]; rateBefore: number; rateAfter: number }> {
    const rateBefore = await absenceRate(input.studentId);
    const absences = (await repo.listAbsences(input.studentId)).filter(
      (a) =>
        a.status === "absent" &&
        !a.termClosed &&
        a.occurredAt >= input.periodStart &&
        a.occurredAt <= input.periodEnd,
    );
    for (const absence of absences) {
      await repo.updateAbsenceStatus(absence.id, "excused");
      await repo.recordAttendanceRevision({
        attendanceRecordId: absence.id,
        oldValue: "absent",
        newValue: "excused",
        changedBy: input.actorId,
        reason: `اعتماد عذر ${input.excuseId}`,
      });
    }
    const rateAfter = await absenceRate(input.studentId);
    return { convertedIds: absences.map((a) => a.id), rateBefore, rateAfter };
  }

  return { absenceRate, applyExcusedAbsences };
}

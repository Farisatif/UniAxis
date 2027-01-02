/**
 * خدمة سجلات الحضور — الخدمة المالكة لجدول attendance_records.
 *
 * تصحيح سجل حضور واحد (حالة جديدة) مع إعادة احتساب نسبة
 * غياب الطالب قبل التصحيح وبعده، وتسجيل كل تغيير حالة في
 * attendance_revisions مرتبطًا بسبب التصحيح ومعرّف الاعتراض
 * الذي طلبه. لا تعديل مباشر على السجل من أي خدمة أخرى؛
 * خدمة الاعتراضات تستدعي correctRecord هنا فقط.
 *
 * حالات السجل الحية (attendance_records.status):‏
 * present وabsent وlate وexcused.
 */
import crypto from "crypto";
import { conflict, notFound, validationError } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export type AttendanceRecordStatus = "present" | "absent" | "late" | "excused";

export const ATTENDANCE_RECORD_STATUSES: AttendanceRecordStatus[] = [
  "present",
  "absent",
  "late",
  "excused",
];

export interface AttendanceRecord {
  id: string;
  sessionId: string | null;
  studentId: string;
  status: AttendanceRecordStatus;
  recordedAt: string | null;
}

export interface AttendanceRecordRepository {
  getRecord(id: string): Promise<AttendanceRecord | null>;
  listStudentRecords(studentId: string): Promise<AttendanceRecord[]>;
  updateRecordStatus(id: string, status: AttendanceRecordStatus): Promise<void>;
  insertRevision(entry: {
    attendanceRecordId: string;
    oldValue: string;
    newValue: string;
    changedBy: string;
    reason: string;
  }): Promise<void>;
}

export interface AbsenceRate {
  rate: number;
  absent: number;
  total: number;
}

export function createAttendanceRecordService(repo: AttendanceRecordRepository) {
  async function absenceRate(studentId: string): Promise<AbsenceRate> {
    const records = await repo.listStudentRecords(studentId);
    const total = records.length;
    const absent = records.filter((r) => r.status === "absent").length;
    return { rate: total === 0 ? 0 : absent / total, absent, total };
  }

  async function correctRecord(input: {
    recordId: string;
    newStatus: AttendanceRecordStatus;
    actorId: string;
    reason: string;
    appealId?: string | null;
  }): Promise<{
    record: AttendanceRecord;
    oldStatus: AttendanceRecordStatus;
    newStatus: AttendanceRecordStatus;
    rateBefore: AbsenceRate;
    rateAfter: AbsenceRate;
  }> {
    if (!ATTENDANCE_RECORD_STATUSES.includes(input.newStatus)) {
      throw validationError(
        [
          {
            field: "newStatus",
            code: "invalid",
            message: "حالة السجل الجديدة غير مدعومة",
          },
        ],
        "حالة سجل غير مدعومة",
      );
    }
    if (!input.reason?.trim()) {
      throw validationError(
        [{ field: "reason", code: "required", message: "سبب التصحيح مطلوب" }],
        "سبب التصحيح مطلوب",
      );
    }
    const record = await repo.getRecord(input.recordId);
    if (!record) throw notFound("سجل الحضور غير موجود");
    if (record.status === input.newStatus) {
      throw conflict("السجل في الحالة المطلوبة أصلًا");
    }
    const oldStatus = record.status;
    const rateBefore = await absenceRate(record.studentId);
    await repo.updateRecordStatus(record.id, input.newStatus);
    await repo.insertRevision({
      attendanceRecordId: record.id,
      oldValue: oldStatus,
      newValue: input.newStatus,
      changedBy: input.actorId,
      reason: input.appealId
        ? `اعتراض ${input.appealId}: ${input.reason.trim()}`
        : input.reason.trim(),
    });
    const rateAfter = await absenceRate(record.studentId);
    return {
      record: { ...record, status: input.newStatus },
      oldStatus,
      newStatus: input.newStatus,
      rateBefore,
      rateAfter,
    };
  }

  return { absenceRate, correctRecord };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function createSupabaseAttendanceRecordRepository(): AttendanceRecordRepository {
  const db = getAdminClient();
  if (!db) throw new Error("عميل قاعدة البيانات غير متاح");
  const mapRecord = (r: Row): AttendanceRecord => ({
    id: String(r.id),
    sessionId: str(r.session_id),
    studentId: String(r.student_id),
    status: (str(r.status) ?? "present") as AttendanceRecordStatus,
    recordedAt: str(r.recorded_at),
  });
  return {
    async getRecord(id) {
      const { data, error } = await db
        .from("attendance_records")
        .select("id,session_id,student_id,status,recorded_at")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      const row = data as Row | null;
      return row ? mapRecord(row) : null;
    },
    async listStudentRecords(studentId) {
      const { data, error } = await db
        .from("attendance_records")
        .select("id,session_id,student_id,status,recorded_at")
        .eq("student_id", studentId);
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map(mapRecord);
    },
    async updateRecordStatus(id, status) {
      const { error } = await db.from("attendance_records").update({ status }).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async insertRevision(entry) {
      const { error } = await db.from("attendance_revisions").insert({
        id: crypto.randomUUID(),
        attendance_record_id: entry.attendanceRecordId,
        old_value: entry.oldValue,
        new_value: entry.newValue,
        changed_by: entry.changedBy,
        reason: entry.reason,
      });
      if (error) throw new Error(error.message);
    },
  };
}

export const attendanceRecordService = () =>
  createAttendanceRecordService(createSupabaseAttendanceRecordRepository());

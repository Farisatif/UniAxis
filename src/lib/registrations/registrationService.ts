/**
 * خدمة إدارة التسجيل الأكاديمي — قضية GitHub #32.
 *
 * تسجيل الطالب في مقرراته عبر الشعب: إنشاء التسجيل وتحديثه
 * والبحث عنه وحذفه فوق جدول student_enrollments القائم أصلًا
 * (student_id ← students، section_id ← course_sections، status من
 * نوع enrollment_status، enrolled_at) — لا جدول جديد ولا تغيير
 * على مخطط قاعدة البيانات ولا إعادة تصميم للنظام الأكاديمي.
 *
 * القواعد:
 * - الحالات الأربع المعرفة في المخطط فقط: مسجّل (enrolled)،
 *   منسحب (withdrawn)، مكتمل (completed)، ملغي (cancelled).
 * - الطالب والشعبة مرجعان موجودان فعلًا؛ مرجع مفقود يُرفض
 *   برسالة عربية قبل الكتابة (لا اعتماد على خطأ FK وحده).
 * - لا تسجيل مفعّل مكرر: طالب مسجّل أصلًا في الشعبة نفسها
 *   بحالة enrolled لا يُسجَّل ثانية (409)؛ إعادة التسجيل بعد
 *   الانسحاب أو الإلغاء مسموحة لأن السجل القديم يبقى للتاريخ.
 * - تاريخ التسجيل enrolled_at يُضبط لحظة الإنشاء إن لم يُرسل.
 * - كل إنشاء/تعديل/حذف يُسجل تدقيقيًا بمنفّذه (نمط خدمة
 *   المقررات)، والواجهة البرمجية /api/registrations تحكمها بوابة
 *   المصادقة والصلاحيات وعزل الأقسام القائمة.
 */

import crypto from "crypto";
import {
  conflict,
  internalError,
  notFound,
  validationError,
  type ValidationDetail,
} from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  REGISTRATION_STATUSES,
  REGISTRATION_STATUS_LABELS,
  type RegistrationStatus,
} from "./registrationStatus";

export {
  REGISTRATION_STATUSES,
  REGISTRATION_STATUS_LABELS,
  type RegistrationStatus,
} from "./registrationStatus";

export interface Registration {
  id: string;
  studentId: string;
  sectionId: string;
  status: RegistrationStatus;
  enrolledAt: string | null;
}

export interface RegistrationSearchParams {
  query?: string;
  studentId?: string;
  sectionId?: string;
  status?: RegistrationStatus;
  page?: number;
  pageSize?: number;
}

export interface RegistrationSearchResult {
  items: Registration[];
  total: number;
  page: number;
  pageSize: number;
}

// ---------------------------------------------------------------------------
// واجهة مستودع البيانات (قابلة للحقن: Supabase في الإنتاج وذاكرة في الاختبارات)
// ---------------------------------------------------------------------------

export interface RegistrationRow {
  id: string;
  studentId: string;
  sectionId: string;
  status: string;
  enrolledAt: string | null;
}

export interface RegistrationAuditChange {
  fieldName: string;
  oldValue: string | null;
  newValue: string | null;
}

export interface RegistrationAuditInput {
  actorId: string | null;
  action: string;
  entityId: string;
  changes: RegistrationAuditChange[];
}

export interface RegistrationRepository {
  studentExists(id: string): Promise<boolean>;
  sectionExists(id: string): Promise<boolean>;
  getRegistration(id: string): Promise<RegistrationRow | null>;
  listRegistrations(): Promise<RegistrationRow[]>;
  insertRegistration(row: Omit<RegistrationRow, "id">): Promise<string>;
  updateRegistration(id: string, patch: Partial<RegistrationRow>): Promise<void>;
  deleteRegistration(id: string): Promise<void>;
  writeAudit(input: RegistrationAuditInput): Promise<void>;
}

// ---------------------------------------------------------------------------
// منطق الخدمة
// ---------------------------------------------------------------------------

function toRegistration(row: RegistrationRow): Registration {
  return {
    id: row.id,
    studentId: row.studentId,
    sectionId: row.sectionId,
    status: (REGISTRATION_STATUSES as string[]).includes(row.status)
      ? (row.status as RegistrationStatus)
      : "enrolled",
    enrolledAt: row.enrolledAt,
  };
}

function validateStatus(status: unknown): void {
  if (typeof status !== "string" || !(REGISTRATION_STATUSES as string[]).includes(status)) {
    throw validationError([
      {
        field: "status",
        code: "INVALID",
        message: "حالة التسجيل مسجّل أو منسحب أو مكتمل أو ملغي",
      },
    ]);
  }
}

function validateEnrolledAt(enrolledAt: unknown): void {
  if (
    enrolledAt !== undefined &&
    enrolledAt !== null &&
    (typeof enrolledAt !== "string" || Number.isNaN(Date.parse(enrolledAt)))
  ) {
    throw validationError([
      { field: "enrolledAt", code: "INVALID", message: "تاريخ التسجيل غير صحيح الصيغة" },
    ]);
  }
}

export function createRegistrationService(repo: RegistrationRepository) {
  async function mustGetRegistration(id: string): Promise<RegistrationRow> {
    const registration = await repo.getRegistration(id);
    if (!registration) {
      throw notFound("التسجيل المطلوب غير موجود.");
    }
    return registration;
  }

  async function assertReferences(studentId: string, sectionId: string): Promise<void> {
    const details: ValidationDetail[] = [];
    if (!(await repo.studentExists(studentId))) {
      details.push({
        field: "studentId",
        code: "REFERENCE_NOT_FOUND",
        message: "الطالب المرسل غير موجود.",
      });
    }
    if (!(await repo.sectionExists(sectionId))) {
      details.push({
        field: "sectionId",
        code: "REFERENCE_NOT_FOUND",
        message: "الشعبة المرسلة غير موجودة.",
      });
    }
    if (details.length > 0) {
      throw validationError(details);
    }
  }

  /** رفض تسجيل مفعّل مكرر للطالب نفسه في الشعبة نفسها. */
  async function assertNoActiveDuplicate(
    studentId: string,
    sectionId: string,
    exceptId?: string,
  ): Promise<void> {
    const rows = await repo.listRegistrations();
    const duplicate = rows.some(
      (r) =>
        r.id !== exceptId &&
        r.studentId === studentId &&
        r.sectionId === sectionId &&
        r.status === "enrolled",
    );
    if (duplicate) {
      throw conflict("الطالب مسجّل أصلًا في هذه الشعبة — لا تسجيل مكرر");
    }
  }

  return {
    /** تسجيل طالب في شعبة: مراجع موجودة، بلا تكرار مفعّل، بحالة مسجّل افتراضيًا. */
    async createRegistration(input: {
      studentId: string;
      sectionId: string;
      status?: RegistrationStatus;
      enrolledAt?: string | null;
      actorId: string;
    }): Promise<Registration> {
      const details: ValidationDetail[] = [];
      if (typeof input.studentId !== "string" || input.studentId.trim().length === 0) {
        details.push({ field: "studentId", code: "REQUIRED", message: "الطالب مطلوب" });
      }
      if (typeof input.sectionId !== "string" || input.sectionId.trim().length === 0) {
        details.push({ field: "sectionId", code: "REQUIRED", message: "الشعبة مطلوبة" });
      }
      if (details.length > 0) {
        throw validationError(details);
      }
      const status = input.status ?? "enrolled";
      validateStatus(status);
      validateEnrolledAt(input.enrolledAt);
      await assertReferences(input.studentId, input.sectionId);
      if (status === "enrolled") {
        await assertNoActiveDuplicate(input.studentId, input.sectionId);
      }
      const enrolledAt = input.enrolledAt ?? new Date().toISOString();
      const id = await repo.insertRegistration({
        studentId: input.studentId,
        sectionId: input.sectionId,
        status,
        enrolledAt,
      });
      await repo.writeAudit({
        actorId: input.actorId,
        action: "registration.created",
        entityId: id,
        changes: [
          { fieldName: "student_id", oldValue: null, newValue: input.studentId },
          { fieldName: "section_id", oldValue: null, newValue: input.sectionId },
          { fieldName: "status", oldValue: null, newValue: status },
          { fieldName: "enrolled_at", oldValue: null, newValue: enrolledAt },
        ],
      });
      return toRegistration((await repo.getRegistration(id))!);
    },

    /**
     * تعديل تسجيل قائم (الطالب/الشعبة/الحالة/تاريخ التسجيل) مع
     * تسجيل التعديلات ومنفّذها؛ تحديث الحالة جزء من التعديل.
     */
    async updateRegistration(
      registrationId: string,
      patch: {
        studentId?: string;
        sectionId?: string;
        status?: RegistrationStatus;
        enrolledAt?: string | null;
      },
      actorId: string,
    ): Promise<Registration> {
      const current = await mustGetRegistration(registrationId);
      if (patch.status !== undefined) validateStatus(patch.status);
      validateEnrolledAt(patch.enrolledAt);

      const nextStudentId = patch.studentId ?? current.studentId;
      const nextSectionId = patch.sectionId ?? current.sectionId;
      const nextStatus = patch.status ?? toRegistration(current).status;
      if (patch.studentId !== undefined || patch.sectionId !== undefined) {
        await assertReferences(nextStudentId, nextSectionId);
      }
      if (nextStatus === "enrolled") {
        await assertNoActiveDuplicate(nextStudentId, nextSectionId, registrationId);
      }

      const changes: RegistrationAuditChange[] = [];
      const next: Partial<RegistrationRow> = {};
      if (patch.studentId !== undefined && patch.studentId !== current.studentId) {
        next.studentId = patch.studentId;
        changes.push({
          fieldName: "student_id",
          oldValue: current.studentId,
          newValue: patch.studentId,
        });
      }
      if (patch.sectionId !== undefined && patch.sectionId !== current.sectionId) {
        next.sectionId = patch.sectionId;
        changes.push({
          fieldName: "section_id",
          oldValue: current.sectionId,
          newValue: patch.sectionId,
        });
      }
      if (patch.status !== undefined && patch.status !== current.status) {
        next.status = patch.status;
        changes.push({ fieldName: "status", oldValue: current.status, newValue: patch.status });
      }
      if (patch.enrolledAt !== undefined && patch.enrolledAt !== current.enrolledAt) {
        next.enrolledAt = patch.enrolledAt;
        changes.push({
          fieldName: "enrolled_at",
          oldValue: current.enrolledAt,
          newValue: patch.enrolledAt,
        });
      }

      if (Object.keys(next).length > 0) {
        await repo.updateRegistration(registrationId, next);
        await repo.writeAudit({
          actorId,
          action: "registration.updated",
          entityId: registrationId,
          changes,
        });
      }
      return toRegistration((await repo.getRegistration(registrationId))!);
    },

    /** تحديث حالة التسجيل وحدها (مسجّل/منسحب/مكتمل/ملغي). */
    async setRegistrationStatus(
      registrationId: string,
      status: RegistrationStatus,
      actorId: string,
    ): Promise<Registration> {
      return this.updateRegistration(registrationId, { status }, actorId);
    },

    /** حذف تسجيل نهائيًا مع تسجيل الحذف ومنفّذه. */
    async deleteRegistration(registrationId: string, actorId: string): Promise<void> {
      const current = await mustGetRegistration(registrationId);
      await repo.deleteRegistration(registrationId);
      await repo.writeAudit({
        actorId,
        action: "registration.deleted",
        entityId: registrationId,
        changes: [
          { fieldName: "student_id", oldValue: current.studentId, newValue: null },
          { fieldName: "section_id", oldValue: current.sectionId, newValue: null },
          { fieldName: "status", oldValue: current.status, newValue: null },
        ],
      });
    },

    /** تسجيل واحد بمعرفه؛ غير الموجود 404. */
    async getRegistrationById(registrationId: string): Promise<Registration> {
      return toRegistration(await mustGetRegistration(registrationId));
    },

    /**
     * سجل التسجيلات مع بحث وتصفية بالطالب والشعبة والحالة
     * وترقيم صفحات، مرتبًا بالأحدث تسجيلًا.
     */
    async searchRegistrations(
      params: RegistrationSearchParams = {},
    ): Promise<RegistrationSearchResult> {
      const page = Math.max(1, params.page ?? 1);
      const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 50));
      const needle = params.query?.trim().toLowerCase();
      let rows = (await repo.listRegistrations()).map(toRegistration);
      if (needle) {
        rows = rows.filter(
          (r) =>
            r.id.toLowerCase().includes(needle) ||
            r.studentId.toLowerCase().includes(needle) ||
            r.sectionId.toLowerCase().includes(needle) ||
            REGISTRATION_STATUS_LABELS[r.status].includes(needle),
        );
      }
      if (params.studentId) rows = rows.filter((r) => r.studentId === params.studentId);
      if (params.sectionId) rows = rows.filter((r) => r.sectionId === params.sectionId);
      if (params.status) rows = rows.filter((r) => r.status === params.status);
      rows.sort((a, b) => (b.enrolledAt ?? "").localeCompare(a.enrolledAt ?? ""));
      const total = rows.length;
      const items = rows.slice((page - 1) * pageSize, page * pageSize);
      return { items, total, page, pageSize };
    },
  };
}

export type RegistrationService = ReturnType<typeof createRegistrationService>;

// ---------------------------------------------------------------------------
// مستودع Supabase
// ---------------------------------------------------------------------------

function fail(error: unknown): never {
  throw internalError(undefined, error);
}

const REGISTRATION_COLUMNS = "id, student_id, section_id, status, enrolled_at";

function mapRegistrationRow(data: Record<string, unknown>): RegistrationRow {
  return {
    id: String(data.id),
    studentId: String(data.student_id),
    sectionId: String(data.section_id),
    status: String(data.status ?? "enrolled"),
    enrolledAt: (data.enrolled_at as string | null) ?? null,
  };
}

export const supabaseRegistrationRepository: RegistrationRepository = {
  async studentExists(id) {
    const { data, error } = await getAdminClient()
      .from("students")
      .select("id")
      .eq("id", id)
      .maybeSingle();
    if (error) fail(error);
    return data !== null;
  },
  async sectionExists(id) {
    const { data, error } = await getAdminClient()
      .from("course_sections")
      .select("id")
      .eq("id", id)
      .maybeSingle();
    if (error) fail(error);
    return data !== null;
  },
  async getRegistration(id) {
    const { data, error } = await getAdminClient()
      .from("student_enrollments")
      .select(REGISTRATION_COLUMNS)
      .eq("id", id)
      .maybeSingle();
    if (error) fail(error);
    return data ? mapRegistrationRow(data as Record<string, unknown>) : null;
  },
  async listRegistrations() {
    const { data, error } = await getAdminClient()
      .from("student_enrollments")
      .select(REGISTRATION_COLUMNS);
    if (error) fail(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map(mapRegistrationRow);
  },
  async insertRegistration(row) {
    const { data, error } = await getAdminClient()
      .from("student_enrollments")
      .insert({
        student_id: row.studentId,
        section_id: row.sectionId,
        status: row.status,
        enrolled_at: row.enrolledAt,
      })
      .select("id")
      .single();
    if (error) fail(error);
    return (data as { id: string }).id;
  },
  async updateRegistration(id, patch) {
    const mapped: Record<string, unknown> = {};
    if (patch.studentId !== undefined) mapped.student_id = patch.studentId;
    if (patch.sectionId !== undefined) mapped.section_id = patch.sectionId;
    if (patch.status !== undefined) mapped.status = patch.status;
    if (patch.enrolledAt !== undefined) mapped.enrolled_at = patch.enrolledAt;
    const { error } = await getAdminClient()
      .from("student_enrollments")
      .update(mapped)
      .eq("id", id);
    if (error) fail(error);
  },
  async deleteRegistration(id) {
    const { error } = await getAdminClient().from("student_enrollments").delete().eq("id", id);
    if (error) fail(error);
  },
  async writeAudit(input) {
    const supabase = getAdminClient();
    const auditId = crypto.randomUUID();
    const { error } = await supabase.from("audit_logs").insert({
      id: auditId,
      actor_id: input.actorId,
      action: input.action,
      entity_type: "student_enrollment",
      entity_id: input.entityId,
      occurred_at: new Date().toISOString(),
      result: "SUCCESS",
    });
    if (error) fail(error);
    if (input.changes.length > 0) {
      const { error: changesError } = await supabase.from("audit_changes").insert(
        input.changes.map((c) => ({
          id: crypto.randomUUID(),
          audit_log_id: auditId,
          field_name: c.fieldName,
          old_value: c.oldValue,
          new_value: c.newValue,
        })),
      );
      if (changesError) fail(changesError);
    }
  },
};

/** خدمة التسجيل الأكاديمي الجاهزة للخدمات المستهلكة (مستودع Supabase). */
export const registrationService: RegistrationService = createRegistrationService(
  supabaseRegistrationRepository,
);

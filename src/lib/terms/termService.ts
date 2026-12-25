/**
 * خدمات الفصول الدراسية — طبقة خدمة الفصول الأكاديمية في UniAxis.
 *
 * إنشاء الفصل بتواريخه، وتفعيله كفصل حالٍ وحيد، وضبط فترات
 * التسجيل، وإغلاقه وأرشفته، بحيث تُربط به الشعب والتسجيلات
 * والجداول والاختبارات ضمن حدود زمنية واضحة.
 *
 * القواعد:
 * - لا يتداخل فصلان لنفس العام الجامعي في التواريخ، ولا فصلان
 *   بنفس الاسم في نفس العام.
 * - فصل حالٍ واحد فقط؛ تفعيل فصل جديد يغلق السابق تلقائيًا
 *   ويُسجل في سجل الأنشطة بمنفّذه ووقته.
 * - العمليات خارج تواريخ الفصل أو خارج فترة التسجيل مرفوضة.
 * - الفصل المغلق/المؤرشف لا يقبل أي تعديل وتبقى بياناته مقروءة.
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

export type TermStatus = "planned" | "active" | "closed" | "archived";
export type TermType = "first" | "second" | "summer";

export const TERM_STATUSES: TermStatus[] = ["planned", "active", "closed", "archived"];
export const TERM_TYPES: TermType[] = ["first", "second", "summer"];

export interface AcademicTerm {
  id: string;
  academicYearId: string;
  name: string;
  termType: TermType;
  status: TermStatus;
  startDate: string;
  endDate: string;
  registrationStart: string | null;
  registrationEnd: string | null;
}

export interface TermRepository {
  listTerms(): Promise<AcademicTerm[]>;
  getTermById(id: string): Promise<AcademicTerm | null>;
  insertTerm(term: AcademicTerm): Promise<void>;
  updateTerm(id: string, patch: Partial<AcademicTerm>): Promise<void>;
  countOpenAttendanceSessions(termId: string): Promise<number>;
  writeAudit(entry: {
    actorId: string;
    action: string;
    entityId: string;
    changes: Array<{ field: string; oldValue: string | null; newValue: string | null }>;
    reason: string | null;
  }): Promise<void>;
}

function detail(field: string, message: string): ValidationDetail {
  return { field, code: "invalid", message };
}

function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export function createTermService(repo: TermRepository) {
  async function createTerm(input: {
    academicYearId: string;
    name: string;
    termType: TermType;
    startDate: string;
    endDate: string;
    registrationStart?: string;
    registrationEnd?: string;
    actorId: string;
  }): Promise<AcademicTerm> {
    const details: ValidationDetail[] = [];
    if (!input.academicYearId?.trim())
      details.push(detail("academicYearId", "العام الجامعي مطلوب"));
    if (!input.name?.trim()) details.push(detail("name", "اسم الفصل مطلوب"));
    if (!TERM_TYPES.includes(input.termType)) details.push(detail("termType", "نوع فصل غير معتمد"));
    if (!input.startDate || !input.endDate || input.startDate > input.endDate) {
      details.push(detail("startDate", "تواريخ الفصل غير صالحة"));
    }
    if (Boolean(input.registrationStart) !== Boolean(input.registrationEnd)) {
      details.push(detail("registrationStart", "فترة التسجيل تحتاج تاريخي البدء والانتهاء معًا"));
    }
    if (input.registrationStart && input.registrationEnd) {
      if (input.registrationStart > input.registrationEnd) {
        details.push(detail("registrationStart", "بداية فترة التسجيل يجب أن تكون قبل نهايتها"));
      }
      if (input.registrationStart < input.startDate || input.registrationEnd > input.endDate) {
        details.push(detail("registrationStart", "فترة التسجيل يجب أن تكون داخل تواريخ الفصل"));
      }
    }
    if (details.length) throw validationError(details, "بيانات الفصل غير صالحة");

    const terms = await repo.listTerms();
    const sameYear = terms.filter((t) => t.academicYearId === input.academicYearId);
    if (sameYear.some((t) => t.name === input.name.trim())) {
      throw conflict("يوجد فصل بنفس الاسم في هذا العام الجامعي");
    }
    if (sameYear.some((t) => overlaps(input.startDate, input.endDate, t.startDate, t.endDate))) {
      throw conflict("تواريخ الفصل تتداخل مع فصل قائم لنفس العام الجامعي");
    }

    const term: AcademicTerm = {
      id: crypto.randomUUID(),
      academicYearId: input.academicYearId,
      name: input.name.trim(),
      termType: input.termType,
      status: "planned",
      startDate: input.startDate,
      endDate: input.endDate,
      registrationStart: input.registrationStart ?? null,
      registrationEnd: input.registrationEnd ?? null,
    };
    await repo.insertTerm(term);
    await repo.writeAudit({
      actorId: input.actorId,
      action: "term.created",
      entityId: term.id,
      changes: [{ field: "status", oldValue: null, newValue: "planned" }],
      reason: null,
    });
    return term;
  }

  async function activateTerm(id: string, actorId: string): Promise<AcademicTerm> {
    const term = await repo.getTermById(id);
    if (!term) throw notFound("الفصل غير موجود");
    if (term.status === "closed" || term.status === "archived") {
      throw conflict("لا يمكن تفعيل فصل مغلق أو مؤرشف");
    }
    const terms = await repo.listTerms();
    for (const other of terms) {
      if (other.id !== id && other.status === "active") {
        await repo.updateTerm(other.id, { status: "closed" });
        await repo.writeAudit({
          actorId,
          action: "term.closed",
          entityId: other.id,
          changes: [{ field: "status", oldValue: "active", newValue: "closed" }],
          reason: "إغلاق تلقائي عند تفعيل فصل جديد",
        });
      }
    }
    await repo.updateTerm(id, { status: "active" });
    await repo.writeAudit({
      actorId,
      action: "term.activated",
      entityId: id,
      changes: [{ field: "status", oldValue: term.status, newValue: "active" }],
      reason: null,
    });
    return { ...term, status: "active" };
  }

  async function getCurrentTerm(): Promise<AcademicTerm | null> {
    const terms = await repo.listTerms();
    return terms.find((t) => t.status === "active") ?? null;
  }

  async function updateTermDates(
    id: string,
    patch: {
      startDate?: string;
      endDate?: string;
      registrationStart?: string;
      registrationEnd?: string;
    },
    actorId: string,
    approvalRef?: string,
  ): Promise<AcademicTerm> {
    const term = await repo.getTermById(id);
    if (!term) throw notFound("الفصل غير موجود");
    if (term.status === "closed" || term.status === "archived") {
      throw conflict("الفصل المغلق أو المؤرشف لا يقبل أي تعديل");
    }
    if (term.status === "active" && !approvalRef?.trim()) {
      throw conflict("تعديل تواريخ فصل جارٍ يتطلب مرجع اعتماد موثقًا");
    }
    const next = { ...term, ...patch };
    if (next.startDate > next.endDate) {
      throw validationError([detail("startDate", "تواريخ الفصل غير صالحة")], "تواريخ غير صالحة");
    }
    if (Boolean(next.registrationStart) !== Boolean(next.registrationEnd)) {
      throw validationError(
        [detail("registrationStart", "فترة التسجيل تحتاج تاريخي البدء والانتهاء معًا")],
        "فترة تسجيل غير صالحة",
      );
    }
    if (next.registrationStart && next.registrationEnd) {
      if (next.registrationStart > next.registrationEnd) {
        throw validationError(
          [detail("registrationStart", "بداية فترة التسجيل يجب أن تكون قبل نهايتها")],
          "فترة تسجيل غير صالحة",
        );
      }
      if (next.registrationStart < next.startDate || next.registrationEnd > next.endDate) {
        throw validationError(
          [detail("registrationStart", "فترة التسجيل يجب أن تكون داخل تواريخ الفصل")],
          "فترة تسجيل غير صالحة",
        );
      }
    }
    const terms = await repo.listTerms();
    const clash = terms.some(
      (t) =>
        t.id !== id &&
        t.academicYearId === term.academicYearId &&
        overlaps(next.startDate, next.endDate, t.startDate, t.endDate),
    );
    if (clash) throw conflict("التواريخ الجديدة تتداخل مع فصل قائم لنفس العام");
    await repo.updateTerm(id, patch);
    await repo.writeAudit({
      actorId,
      action: "term.dates_updated",
      entityId: id,
      changes: [
        { field: "start_date", oldValue: term.startDate, newValue: next.startDate },
        { field: "end_date", oldValue: term.endDate, newValue: next.endDate },
      ],
      reason: approvalRef?.trim() || null,
    });
    return next;
  }

  async function assertWithinTerm(
    id: string,
    date: string,
    kind: "operation" | "registration" = "operation",
  ) {
    const term = await repo.getTermById(id);
    if (!term) throw notFound("الفصل غير موجود");
    if (term.status === "closed" || term.status === "archived") {
      throw conflict("الفصل مغلق ولا يقبل عمليات جديدة");
    }
    if (date < term.startDate || date > term.endDate) {
      throw conflict("العملية خارج تواريخ الفصل الدراسي");
    }
    if (
      kind === "registration" &&
      term.registrationStart &&
      term.registrationEnd &&
      (date < term.registrationStart || date > term.registrationEnd)
    ) {
      throw conflict("التسجيل خارج فترة التسجيل المعتمدة لهذا الفصل");
    }
    return term;
  }

  async function closeTerm(
    id: string,
    actorId: string,
  ): Promise<{ term: AcademicTerm; openAttendanceSessions: number }> {
    const term = await repo.getTermById(id);
    if (!term) throw notFound("الفصل غير موجود");
    if (term.status === "archived") throw conflict("الفصل مؤرشف بالفعل");
    const openAttendanceSessions = await repo.countOpenAttendanceSessions(id);
    await repo.updateTerm(id, { status: "closed" });
    await repo.writeAudit({
      actorId,
      action: "term.closed",
      entityId: id,
      changes: [{ field: "status", oldValue: term.status, newValue: "closed" }],
      reason:
        openAttendanceSessions > 0
          ? `استثناء موثق: ${openAttendanceSessions} جلسة حضور غير مغلقة عند الإغلاق`
          : null,
    });
    return { term: { ...term, status: "closed" }, openAttendanceSessions };
  }

  async function archiveTerm(id: string, actorId: string): Promise<AcademicTerm> {
    const term = await repo.getTermById(id);
    if (!term) throw notFound("الفصل غير موجود");
    if (term.status !== "closed") throw conflict("لا يُؤرشف إلا فصل مغلق");
    await repo.updateTerm(id, { status: "archived" });
    await repo.writeAudit({
      actorId,
      action: "term.archived",
      entityId: id,
      changes: [{ field: "status", oldValue: "closed", newValue: "archived" }],
      reason: null,
    });
    return { ...term, status: "archived" };
  }

  async function listTerms(academicYearId?: string): Promise<AcademicTerm[]> {
    const terms = await repo.listTerms();
    return terms
      .filter((t) => !academicYearId || t.academicYearId === academicYearId)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  }

  return {
    createTerm,
    activateTerm,
    getCurrentTerm,
    updateTermDates,
    assertWithinTerm,
    closeTerm,
    archiveTerm,
    listTerms,
  };
}

// ---------------------------------------------------------------------------
// مستودع Supabase الافتراضي
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

function toTerm(row: Row): AcademicTerm {
  return {
    id: String(row.id),
    academicYearId: String(row.academic_year_id),
    name: String(row.name),
    termType: (row.term_type as TermType) ?? "first",
    status: (row.status as TermStatus) ?? "planned",
    startDate: String(row.start_date),
    endDate: String(row.end_date),
    registrationStart: row.registration_start ? String(row.registration_start) : null,
    registrationEnd: row.registration_end ? String(row.registration_end) : null,
  };
}

export function createSupabaseTermRepository(): TermRepository {
  const db = getAdminClient();
  if (!db) throw internalError("عميل قاعدة البيانات غير متاح");

  return {
    async listTerms() {
      const { data, error } = await db.from("academic_terms").select("*");
      if (error) throw internalError(error.message);
      return ((data as Row[]) ?? []).map(toTerm);
    },
    async getTermById(id) {
      const { data, error } = await db
        .from("academic_terms")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw internalError(error.message);
      return data ? toTerm(data as Row) : null;
    },
    async insertTerm(term) {
      const { error } = await db.from("academic_terms").insert({
        id: term.id,
        academic_year_id: term.academicYearId,
        name: term.name,
        term_type: term.termType,
        status: term.status,
        start_date: term.startDate,
        end_date: term.endDate,
        registration_start: term.registrationStart,
        registration_end: term.registrationEnd,
      });
      if (error) throw internalError(error.message);
    },
    async updateTerm(id, patch) {
      const row: Row = {};
      if (patch.status !== undefined) row.status = patch.status;
      if (patch.startDate !== undefined) row.start_date = patch.startDate;
      if (patch.endDate !== undefined) row.end_date = patch.endDate;
      if (patch.registrationStart !== undefined) row.registration_start = patch.registrationStart;
      if (patch.registrationEnd !== undefined) row.registration_end = patch.registrationEnd;
      const { error } = await db.from("academic_terms").update(row).eq("id", id);
      if (error) throw internalError(error.message);
    },
    async countOpenAttendanceSessions(termId) {
      const { data: sections, error } = await db
        .from("course_sections")
        .select("id")
        .eq("term_id", termId);
      if (error) throw internalError(error.message);
      const ids = ((sections as Row[]) ?? []).map((r) => String(r.id));
      if (!ids.length) return 0;
      const { count, error: countError } = await db
        .from("attendance_sessions")
        .select("id", { count: "exact", head: true })
        .in("section_id", ids)
        .in("status", ["scheduled", "open"]);
      if (countError) throw internalError(countError.message);
      return count ?? 0;
    },
    async writeAudit(entry) {
      const logId = crypto.randomUUID();
      const { error } = await db.from("audit_logs").insert({
        id: logId,
        actor_id: entry.actorId,
        action: entry.action,
        entity_type: "academic_term",
        entity_id: entry.entityId,
        occurred_at: new Date().toISOString(),
        result: "success",
      });
      if (error) throw internalError(error.message);
      const changes = entry.reason
        ? [...entry.changes, { field: "reason", oldValue: null, newValue: entry.reason }]
        : entry.changes;
      if (changes.length) {
        const { error: changeError } = await db.from("audit_changes").insert(
          changes.map((change) => ({
            id: crypto.randomUUID(),
            audit_log_id: logId,
            field_name: change.field,
            old_value: change.oldValue,
            new_value: change.newValue,
          })),
        );
        if (changeError) throw internalError(changeError.message);
      }
    },
  };
}

export const termService = () => createTermService(createSupabaseTermRepository());

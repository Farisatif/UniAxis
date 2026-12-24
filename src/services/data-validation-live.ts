/**
 * الطبقة الحية للتحقق من البيانات (UniAxis):
 * تربط محرك التحقق الموحد (data-validation.service.ts) بقاعدة بيانات الفريق (Supabase)
 * لجلب المراجع الحقيقية (الأقسام، التخصصات، المستويات) قبل أي عملية معاينة أو حفظ.
 *
 * في وضع COMMIT: تتحقق أولاً، ثم تحفظ السجلات السليمة فقط في قاعدة البيانات
 * وترفض جميع السجلات الخاطئة بحيث لا يصل أي سجل خاطئ إلى القاعدة.
 *
 * ملاحظة: لا يوجد مسار استيراد دكاترة حي مستقل في src/app/api/admin/ حالياً.
 */

import crypto from "crypto";
import { internalError } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  previewImportValidation,
  validateImportCsv,
  type DataValidationReport,
  type ImportEntityType,
  type ValidatedRecord,
  type ValidationReferenceData,
} from "./data-validation.service";

interface DbLookupRow {
  id?: string | number;
  code?: string | null;
  name?: string | null;
  name_ar?: string | null;
  level_number?: number | null;
  number?: number | null;
}

export interface LiveValidationReferenceBundle {
  ref: ValidationReferenceData;
  departmentIdByCode: Record<string, string>;
  majorIdByCode: Record<string, string>;
  levelIdByNumber: Record<number, string>;
}

/**
 * جلب المراجع الحية (الأقسام، التخصصات، المستويات) من قاعدة بيانات الفريق.
 * لا يبتلع أي خطأ من Supabase؛ في حال فشل أي استعلام يرمي خطأً واضحاً.
 */
export async function fetchValidationReferenceBundleFromDb(): Promise<LiveValidationReferenceBundle> {
  const admin = getAdminClient();

  const [departmentsRes, majorsRes, levelsRes] = await Promise.all([
    admin.from("departments").select("id, code, name, name_ar"),
    admin.from("majors").select("id, code, name, name_ar"),
    admin.from("levels").select("id, level_number, name, name_ar"),
  ]);

  if (departmentsRes.error) {
    throw internalError(`فشل جلب الأقسام من قاعدة البيانات: ${departmentsRes.error.message}`);
  }
  if (majorsRes.error) {
    throw internalError(`فشل جلب التخصصات من قاعدة البيانات: ${majorsRes.error.message}`);
  }
  if (levelsRes.error) {
    throw internalError(`فشل جلب المستويات من قاعدة البيانات: ${levelsRes.error.message}`);
  }

  const departments: Record<string, string> = {};
  const departmentIdByCode: Record<string, string> = {};
  for (const row of (departmentsRes.data ?? []) as DbLookupRow[]) {
    const canonical = String(row.code ?? row.name ?? row.id ?? "").trim();
    if (!canonical) continue;
    departments[canonical] = canonical;
    departments[canonical.toUpperCase()] = canonical;
    if (row.name) departments[row.name.trim()] = canonical;
    if (row.name_ar) departments[row.name_ar.trim()] = canonical;
    if (row.code) departments[row.code.trim().toUpperCase()] = canonical;
    if (row.id !== undefined) departmentIdByCode[canonical] = String(row.id);
  }

  const majors: Record<string, string> = {};
  const majorIdByCode: Record<string, string> = {};
  for (const row of (majorsRes.data ?? []) as DbLookupRow[]) {
    const canonical = String(row.code ?? row.name ?? row.id ?? "").trim();
    if (!canonical) continue;
    majors[canonical] = canonical;
    majors[canonical.toUpperCase()] = canonical;
    if (row.name) majors[row.name.trim()] = canonical;
    if (row.name_ar) majors[row.name_ar.trim()] = canonical;
    if (row.code) majors[row.code.trim().toUpperCase()] = canonical;
    if (row.id !== undefined) majorIdByCode[canonical] = String(row.id);
  }

  const levels: number[] = [];
  const levelIdByNumber: Record<number, string> = {};
  for (const row of (levelsRes.data ?? []) as DbLookupRow[]) {
    const num = Number(row.level_number ?? row.number ?? row.name);
    if (Number.isInteger(num) && !levels.includes(num)) {
      levels.push(num);
      if (row.id !== undefined) levelIdByNumber[num] = String(row.id);
    }
  }
  levels.sort((a, b) => a - b);

  return {
    ref: { departments, majors, levels },
    departmentIdByCode,
    majorIdByCode,
    levelIdByNumber,
  };
}

export async function fetchValidationReferenceDataFromDb(): Promise<ValidationReferenceData> {
  const bundle = await fetchValidationReferenceBundleFromDb();
  return bundle.ref;
}

/**
 * معاينة حية ضد مراجع قاعدة بيانات الفريق دون حفظ أي سجل (persistedCount = 0).
 */
export async function previewImportValidationLive(
  rawCsv: string,
  entityType: ImportEntityType = "student",
  injectedRef?: ValidationReferenceData,
): Promise<DataValidationReport> {
  const ref = injectedRef ?? (await fetchValidationReferenceDataFromDb());
  return previewImportValidation(rawCsv, entityType, ref);
}

/**
 * التحقق الحي + الحفظ الفعلي عند COMMIT:
 * - PREVIEW: يفحص الملف كاملاً ضد مراجع القاعدة ولا يحفظ أي سجل.
 * - COMMIT: يفحص الملف أولاً، يرفض كل السجلات الخاطئة تماماً، ثم يحفظ
 *   السجلات السليمة فقط في جدول students مع تسجيل audit_logs.
 */
export async function validateBeforeImportLive(
  rawCsv: string,
  entityType: ImportEntityType = "student",
  mode: "PREVIEW" | "COMMIT" = "PREVIEW",
  actorId?: string,
  injectedRef?: ValidationReferenceData,
): Promise<DataValidationReport> {
  const bundle = injectedRef ? null : await fetchValidationReferenceBundleFromDb();
  const ref = injectedRef ?? bundle!.ref;
  const report = validateImportCsv(rawCsv, entityType, ref, mode);

  if (mode === "PREVIEW" || report.validRecords.length === 0) {
    return {
      ...report,
      persistedCount: 0,
    };
  }

  // لا يوجد مسار استيراد دكاترة حي؛ في حال طُلب الحفظ للطلاب فقط نحفظ السجلات السليمة فعلياً
  if (entityType !== "student" || !bundle) {
    return {
      ...report,
      persistedCount: 0,
    };
  }

  const admin = getAdminClient();
  let persistedCount = 0;

  for (const record of report.validRecords as ValidatedRecord[]) {
    const studentId = crypto.randomUUID();
    const departmentId = bundle.departmentIdByCode[record.departmentCode] ?? null;
    const majorId = record.majorCode ? (bundle.majorIdByCode[record.majorCode] ?? null) : null;
    const levelId =
      record.level !== undefined ? (bundle.levelIdByNumber[record.level] ?? null) : null;

    const { error: insertError } = await admin.from("students").insert({
      id: studentId,
      student_number: record.identifier,
      full_name: record.fullName,
      department_id: departmentId,
      major_id: majorId,
      level_id: levelId,
      email: record.email ?? null,
      phone: record.phone ?? null,
      enrollment_status: record.enrollmentStatus ?? "active",
      enrollment_date: record.dateValue ?? null,
    });

    if (insertError) {
      throw internalError(
        `فشل حفظ الطالب الصحيح (${record.identifier}) في قاعدة البيانات: ${insertError.message}`,
      );
    }

    persistedCount += 1;

    if (actorId) {
      await admin.from("audit_logs").insert({
        id: crypto.randomUUID(),
        actor_id: actorId,
        action: "student.imported",
        entity_type: "student",
        entity_id: studentId,
        occurred_at: new Date().toISOString(),
        result: "success",
      });
    }
  }

  return {
    ...report,
    persistedCount,
  };
}

/**
 * الطبقة الحية للتحقق من البيانات (UniAxis):
 * تربط محرك التحقق الموحد (data-validation.service.ts) بقاعدة بيانات الفريق (Supabase)
 * لجلب المراجع الحقيقية (الأقسام، التخصصات، المستويات) قبل أي عملية معاينة أو حفظ.
 *
 * ملاحظة: مسار استيراد الطلاب الحي متاح ومرتبط، بينما لا يوجد مسار استيراد دكاترة حي
 * مستقل في src/app/api/admin/ حالياً.
 */

import { getAdminClient } from "@/lib/supabase/admin";
import {
  DEFAULT_ALLOWED_LEVELS,
  previewImportValidation,
  validateImportCsv,
  type DataValidationReport,
  type ImportEntityType,
  type ValidationReferenceData,
} from "./data-validation.service";

interface DbLookupRow {
  id?: string | number;
  code?: string | null;
  name?: string | null;
  name_ar?: string | null;
  level_number?: number | null;
}

export async function fetchValidationReferenceDataFromDb(): Promise<ValidationReferenceData> {
  const admin = getAdminClient();

  const [departmentsRes, majorsRes] = await Promise.all([
    admin.from("departments").select("id, code, name"),
    admin.from("majors").select("id, code, name"),
  ]);

  const departments: Record<string, string> = {};
  for (const row of (departmentsRes.data ?? []) as DbLookupRow[]) {
    const canonical = String(row.code ?? row.name ?? row.id ?? "").trim();
    if (!canonical) continue;
    departments[canonical] = canonical;
    departments[canonical.toUpperCase()] = canonical;
    if (row.name) {
      departments[row.name.trim()] = canonical;
    }
    if (row.name_ar) {
      departments[row.name_ar.trim()] = canonical;
    }
    if (row.code) {
      departments[row.code.trim().toUpperCase()] = canonical;
    }
  }

  const majors: Record<string, string> = {};
  for (const row of (majorsRes.data ?? []) as DbLookupRow[]) {
    const canonical = String(row.code ?? row.name ?? row.id ?? "").trim();
    if (!canonical) continue;
    majors[canonical] = canonical;
    majors[canonical.toUpperCase()] = canonical;
    if (row.name) {
      majors[row.name.trim()] = canonical;
    }
    if (row.name_ar) {
      majors[row.name_ar.trim()] = canonical;
    }
    if (row.code) {
      majors[row.code.trim().toUpperCase()] = canonical;
    }
  }

  return {
    departments,
    majors,
    levels: DEFAULT_ALLOWED_LEVELS,
  };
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
 * التحقق الحي قبل الحفظ:
 * - في وضع PREVIEW: لا يحفظ أي سجل ويعيد تقرير التحقق الكامل.
 * - في وضع COMMIT: يطبق نفس القواعد ضد قاعدة الفريق أولاً، ولا يمرّر أي سجل خاطئ للحفظ.
 */
export async function validateBeforeImportLive(
  rawCsv: string,
  entityType: ImportEntityType = "student",
  mode: "PREVIEW" | "COMMIT" = "PREVIEW",
  injectedRef?: ValidationReferenceData,
): Promise<DataValidationReport> {
  const ref = injectedRef ?? (await fetchValidationReferenceDataFromDb());
  const report = validateImportCsv(rawCsv, entityType, ref, mode);

  if (mode === "PREVIEW" || report.validRecords.length === 0) {
    return {
      ...report,
      persistedCount: 0,
    };
  }

  // جميع السجلات الخاطئة تم عزلها بالفعل في report.issues ولن تصل إلى قاعدة البيانات أبداً.
  // يعيد هذا التقرير السجلات السليمة فقط الجاهزة للحفظ (validRecords) مع نفس الأرقام تماماً.
  return report;
}

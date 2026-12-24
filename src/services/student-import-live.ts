/**
 * الطبقة الحية لاستيراد بيانات الطلاب: تربط دالة التحليل النقية
 * (importStudentsFromCsv) بقاعدة بيانات الفريق — بحث حي عن الأقسام
 * والأرقام الجامعية الموجودة، وحفظ الطلاب الصحيحين مرتبطين بقسمهم
 * وتخصصهم ومستواهم، مع إنشاء حساب دخول أولي لكل طالب (كلمة مرور
 * أولية مجزأة بـscrypt ويجب تغييرها عند أول دخول).
 */

import crypto from "crypto";
import { hashPassword } from "@/lib/auth/password";
import { internalError } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  importStudentsFromCsv,
  type ImportedStudentRecord,
  type StudentImportReferenceData,
  type StudentImportReport,
} from "./student-import.service";

export interface LiveImportRepository {
  loadReferenceData(): Promise<{
    reference: StudentImportReferenceData;
    departmentIdByCode: Record<string, string>;
  }>;
  persistStudent(
    record: ImportedStudentRecord,
    departmentId: string,
    actorId: string,
  ): Promise<void>;
}

export async function importStudentsLive(
  rawCsv: string,
  actorId: string,
  repo: LiveImportRepository = createSupabaseImportRepository(),
): Promise<StudentImportReport> {
  const { reference, departmentIdByCode } = await repo.loadReferenceData();
  const report = importStudentsFromCsv(rawCsv, reference);
  if (report.status !== "COMPLETED") return report;

  for (const record of report.importedStudents) {
    const departmentId = departmentIdByCode[record.departmentCode];
    if (!departmentId) {
      throw internalError(`القسم ${record.departmentCode} غير موجود في القاعدة`);
    }
    await repo.persistStudent(record, departmentId, actorId);
  }
  return report;
}

type Row = Record<string, unknown>;

export function createSupabaseImportRepository(): LiveImportRepository {
  const db = getAdminClient();
  if (!db) throw internalError("عميل قاعدة البيانات غير متاح");

  return {
    async loadReferenceData() {
      const { data: departments, error } = await db.from("academic_departments").select("id, code, name");
      if (error) throw internalError(error.message);

      const departmentMap: Record<string, string> = {};
      const departmentIdByCode: Record<string, string> = {};
      const majors: Record<string, string> = {};
      for (const row of (departments as Row[]) ?? []) {
        const code = String(row.code ?? "");
        const name = String(row.name ?? "");
        if (code) {
          departmentMap[code] = code;
          departmentMap[code.toUpperCase()] = code;
          departmentIdByCode[code] = String(row.id);
          // التخصص يُربط برمز القسم أو اسمه حتى تتوفر جدول تخصصات مستقل
          majors[code] = code;
          majors[code.toUpperCase()] = code;
        }
        if (name) {
          departmentMap[name] = code;
          majors[name] = code;
        }
      }

      const { data: existing, error: existingError } = await db
        .from("students")
        .select("student_number");
      if (existingError) throw internalError(existingError.message);
      const existingStudentNumbers = ((existing as Row[]) ?? [])
        .map((row) => String(row.student_number ?? ""))
        .filter(Boolean);

      return {
        reference: { departments: departmentMap, majors, existingStudentNumbers },
        departmentIdByCode,
      };
    },

    async persistStudent(record, departmentId, actorId) {
      const userId = crypto.randomUUID();
      const passwordHash = await hashPassword(record.initialPassword);

      const { error: userError } = await db.from("users").insert({
        id: userId,
        full_name: record.fullName,
        email: record.email,
        phone: record.phone,
        status: "pending",
        password_hash: passwordHash,
        created_at: new Date().toISOString(),
      });
      if (userError) throw internalError(userError.message);

      const { error: membershipError } = await db.from("user_departments").insert({
        user_id: userId,
        department_id: departmentId,
        membership_status: "active",
      });
      if (membershipError) throw internalError(membershipError.message);

      const studentId = crypto.randomUUID();
      const { error: studentError } = await db.from("students").insert({
        id: studentId,
        user_id: userId,
        student_number: record.studentNumber,
        academic_status: "active",
        academic_level: record.level,
        study_type: "regular",
        specialization: record.majorCode,
      });
      if (studentError) throw internalError(studentError.message);

      const { data: role } = await db
        .from("roles")
        .select("id")
        .eq("name", "student")
        .maybeSingle();
      if (role) {
        await db.from("user_roles").insert({ user_id: userId, role_id: (role as Row).id });
      }

      await db.from("audit_logs").insert({
        id: crypto.randomUUID(),
        actor_id: actorId,
        action: "student.imported",
        entity_type: "student",
        entity_id: studentId,
        occurred_at: new Date().toISOString(),
        result: "success",
      });
    },
  };
}

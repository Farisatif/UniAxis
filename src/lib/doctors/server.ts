/**
 * طبقة خادم شاشة «الدكاترة»: مصادقة Bearer وبوابة دور ونطاق قسم بنفس
 * نمط مسار السكرتارية، وقراءة قائمة مجمّعة، وتحويل AppError إلى
 * استجابة بأخطاء حقول.
 *
 * لماذا قراءة القائمة مجمّعة هنا لا عبر searchInstructors؟ بحث الخدمة
 * مصمم لاستعلامات المستهلكين: يقصّ عند 50 نتيجة ويبني كل ملف بثلاثة
 * استعلامات (مستخدم + أقسام + قسم). شاشة القائمة تحتاج كل الدكاترة
 * ضمن النطاق للبحث/التصفية/الفرز، فتُقرأ بأربعة استعلامات مجمّعة
 * (instructors/users/user_departments/academic_departments) وتُركَّب
 * بنفس شكل InstructorProfile. الكتابة كلها (إنشاء/تعديل/نقل/حالة)
 * والملف المصغر تمرّ بخدمة الدكاترة المعتمدة نفسها.
 */

import { NextRequest, NextResponse } from "next/server";
import { isTokenRevoked, verifyAuthToken } from "@/lib/auth/sessionStore";
import { AppError } from "@/lib/errors/app-error";
import type {
  DepartmentRef,
  InstructorProfile,
  InstructorStatus,
} from "@/lib/instructors/instructorService";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  conflictFieldDetails,
  isAdminRole,
  resolveScope,
  roleMayAccessDoctors,
  type DepartmentScope,
} from "./screen";

export type AdminClient = ReturnType<typeof getAdminClient>;
type Row = Record<string, unknown>;

export interface DoctorsActor {
  userId: string;
  roleNames: string[];
  isAdmin: boolean;
  scope: DepartmentScope;
  supabase: AdminClient;
}

export type ActorResult = { ok: true; actor: DoctorsActor } | { ok: false; response: NextResponse };

function errorJson(status: number, message: string, details?: unknown): NextResponse {
  return NextResponse.json(
    { success: false, message, ...(details ? { details } : {}) },
    { status },
  );
}

/** AppError → استجابته المعتمدة؛ غير المتوقع 500 بلا تسريب داخلي. */
export function appErrorResponse(error: unknown): NextResponse {
  if (error instanceof AppError) {
    const details =
      error.details && error.details.length > 0
        ? error.details
        : error.code === "CONFLICT"
          ? conflictFieldDetails(error.message)
          : [];
    return errorJson(error.httpStatus, error.message, details.length > 0 ? details : undefined);
  }
  return errorJson(500, "حدث خطأ داخلي. أعد المحاولة لاحقًا.");
}

export function validationResponse(
  details: Array<{ field: string; code: string; message: string }>,
): NextResponse {
  return errorJson(422, "تحقق من الحقول المحددة ثم أعد المحاولة.", details);
}

export function forbiddenResponse(message: string): NextResponse {
  return errorJson(403, message);
}

export function notFoundResponse(): NextResponse {
  return errorJson(404, "الدكتور غير موجود.");
}

function extractBearerToken(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

/**
 * مصادقة + بوابة دور + نطاق قسم، والرفض مغلق في كل خطوة: رمز غائب أو
 * غير صالح أو ملغي 401؛ تعذّر التحقق من الدور/النطاق أو دور غير
 * مخوّل 403 قبل أي بيانات.
 */
export async function authenticateDoctorsActor(request: NextRequest): Promise<ActorResult> {
  const token = extractBearerToken(request);
  if (!token) {
    return { ok: false, response: errorJson(401, "غير مصرح بالوصول") };
  }
  const verified = verifyAuthToken(token);
  if (!verified.valid || !verified.payload || isTokenRevoked(token)) {
    return { ok: false, response: errorJson(401, "غير مصرح بالوصول") };
  }
  const userId = verified.payload.sub;

  let supabase: AdminClient;
  try {
    supabase = getAdminClient();
  } catch {
    return {
      ok: false,
      response: errorJson(403, "تعذّر التحقق من الدور — قاعدة البيانات غير متاحة"),
    };
  }

  let roleNames: string[] = [];
  let departmentIds: string[] = [];
  try {
    const links = await supabase.from("user_roles").select("*").eq("user_id", userId);
    if (links.error) throw links.error;
    const roleIds = ((links.data ?? []) as Row[])
      .map((row) => row.role_id)
      .filter((value): value is string => typeof value === "string");
    if (roleIds.length > 0) {
      const roles = await supabase.from("roles").select("*").in("id", roleIds);
      if (roles.error) throw roles.error;
      roleNames = ((roles.data ?? []) as Row[])
        .map((row) => row.name)
        .filter((value): value is string => typeof value === "string");
    }
    const memberships = await supabase
      .from("user_departments")
      .select("department_id")
      .eq("user_id", userId);
    if (memberships.error) throw memberships.error;
    departmentIds = ((memberships.data ?? []) as Row[])
      .map((row) => row.department_id)
      .filter((value): value is string => typeof value === "string");
  } catch {
    return { ok: false, response: errorJson(403, "تعذّر التحقق من الدور") };
  }

  if (!roleMayAccessDoctors(roleNames)) {
    return {
      ok: false,
      response: errorJson(403, "شاشة الدكاترة لمدير النظام ورئيس القسم والمشرف فقط"),
    };
  }

  return {
    ok: true,
    actor: {
      userId,
      roleNames,
      isAdmin: isAdminRole(roleNames),
      scope: resolveScope(roleNames, departmentIds),
      supabase,
    },
  };
}

const KNOWN_STATUSES: InstructorStatus[] = ["active", "leave", "seconded", "suspended", "inactive"];

function toStatus(raw: unknown): InstructorStatus {
  return KNOWN_STATUSES.includes(raw as InstructorStatus) ? (raw as InstructorStatus) : "suspended";
}

async function fetchAll(supabase: AdminClient, table: string, columns: string): Promise<Row[]> {
  const { data, error } = await supabase.from(table).select(columns);
  if (error) throw error;
  return (data ?? []) as unknown as Row[];
}

/** كل الأقسام مرتبة بالاسم؛ التقييد بالنطاق عند العرض في المسار. */
export async function listDepartments(supabase: AdminClient): Promise<DepartmentRef[]> {
  const rows = await fetchAll(supabase, "academic_departments", "id, code, name");
  return rows
    .map((row) => ({
      id: String(row.id),
      code: typeof row.code === "string" ? row.code : null,
      name: String(row.name ?? ""),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

/**
 * قائمة الدكاترة كاملة بشكل InstructorProfile بأربعة استعلامات مجمّعة.
 * صف بلا مستخدم مرتبط يُتخطى (لا اسم/بريد لعرضه) بدل اختلاق بيانات.
 */
export async function listAllDoctors(supabase: AdminClient): Promise<InstructorProfile[]> {
  const [instructors, users, memberships, departments] = await Promise.all([
    fetchAll(
      supabase,
      "instructors",
      "id, user_id, employee_number, specialization, academic_degree, academic_status",
    ),
    fetchAll(supabase, "users", "id, full_name, email, status"),
    fetchAll(supabase, "user_departments", "user_id, department_id"),
    listDepartments(supabase),
  ]);
  const userById = new Map(users.map((row) => [String(row.id), row]));
  const departmentById = new Map(departments.map((dept) => [dept.id, dept]));
  const departmentIdByUser = new Map<string, string>();
  for (const row of memberships) {
    const userId = String(row.user_id);
    if (!departmentIdByUser.has(userId)) {
      departmentIdByUser.set(userId, String(row.department_id));
    }
  }

  const profiles: InstructorProfile[] = [];
  for (const row of instructors) {
    const user = userById.get(String(row.user_id));
    if (!user) continue;
    const departmentId = departmentIdByUser.get(String(row.user_id));
    profiles.push({
      id: String(row.id),
      userId: String(row.user_id),
      fullName: String(user.full_name ?? ""),
      email: String(user.email ?? ""),
      employeeNumber: String(row.employee_number ?? ""),
      specialization: typeof row.specialization === "string" ? row.specialization : null,
      academicDegree: typeof row.academic_degree === "string" ? row.academic_degree : null,
      status: toStatus(row.academic_status),
      department: departmentId ? (departmentById.get(departmentId) ?? null) : null,
    });
  }
  return profiles;
}

/** حالة حساب الدخول من users.status — بلا أي بيانات اعتماد. */
export async function loginStatusOf(supabase: AdminClient, userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("users")
    .select("status")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return typeof data?.status === "string" ? data.status : null;
}

/**
 * تسجيلات شعب محددة لعدّ الطلاب. فشل الاستعلام يعيد null فيعرض
 * الملف المصغر «غير متاح» بدل رقم مختلق.
 */
export async function enrollmentsForSections(
  supabase: AdminClient,
  sectionIds: string[],
): Promise<Array<{ studentId: string; sectionId: string; status: string | null }> | null> {
  if (sectionIds.length === 0) return [];
  try {
    const { data, error } = await supabase
      .from("student_enrollments")
      .select("student_id, section_id, status")
      .in("section_id", sectionIds);
    if (error) return null;
    return ((data ?? []) as Row[]).map((row) => ({
      studentId: String(row.student_id),
      sectionId: String(row.section_id),
      status: typeof row.status === "string" ? row.status : null,
    }));
  } catch {
    return null;
  }
}

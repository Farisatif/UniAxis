import { NextRequest, NextResponse } from "next/server";
import type { SessionFailureCode } from "@/lib/auth/sessionService";
import { getSessionService } from "@/lib/auth/supabaseSessionStore";
import { accountDisabled, forbidden, serviceUnavailable, sessionExpired, unauthenticated } from "@/lib/errors/app-error";
import { withErrorHandler } from "@/lib/errors/error-handler";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  computeSecretaryDashboard,
  roleMayAccessSecretaryDashboard,
  type Row,
} from "@/lib/secretary/dashboard";

/**
 * GET /api/secretary/dashboard — بيانات لوحة السكرتارية الحقيقية
 * (مهمة «لوحة السكرتارية»، تنفيذ إداري 2026-12-17).
 *
 * نفس نمط لوحة الطالب: رمز دخول حقيقي ← هوية ← استعلامات Supabase
 * خادمية (service_role؛ RLS يحمي الوصول المباشر). الفرق: بوابة دور —
 * السكرتارية مدمجة في supervisor وفق بذرة الأدوار المعتمدة
 * (supabase/07_roles_permissions_seed.sql)، فيُتحقق من أدوار المستخدم
 * عبر user_roles ← roles قبل أي بيانات تشغيلية، والرفض مغلق (403)
 * عند غياب الدور أو تعذّر التحقق منه.
 *
 * كل قسم يُستعلم مستقلًا: فشل قسم يعيده null مع حالة مسمّاة في
 * sections، ولا يُسقط اللوحة ولا يُختلق رقم.
 */

function extractBearerToken(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

async function fetchRows(
  supabase: ReturnType<typeof getAdminClient>,
  table: string,
): Promise<Row[] | null> {
  try {
    const { data, error } = await supabase.from(table).select("*");
    if (error) return null;
    return (data ?? []) as Row[];
  } catch {
    return null;
  }
}

function throwForFailure(code: SessionFailureCode): never {
  if (code === "SESSION_EXPIRED") {
    throw sessionExpired();
  }
  if (code === "ACCOUNT_DISABLED") {
    throw accountDisabled();
  }
  throw unauthenticated();
}

async function dashboardHandler(request: NextRequest): Promise<NextResponse> {
  const token = extractBearerToken(request);
  if (!token) {
    throw unauthenticated();
  }
  // التحقق من الجلسة في قاعدة البيانات (قرار المدير 19 ديسمبر 2026):
  // المُبطلة UNAUTHENTICATED، والمنتهية SESSION_EXPIRED، والمعطّل
  // ACCOUNT_DISABLED — وكل طلب مصادق يزلق نافذة الخمول.
  const validation = await getSessionService().validateToken(token);
  if (!validation.ok) {
    throwForFailure(validation.code);
  }
  const userId = validation.userId;

  let supabase: ReturnType<typeof getAdminClient>;
  try {
    supabase = getAdminClient();
  } catch {
    throw serviceUnavailable("تعذّر التحقق من الدور — قاعدة البيانات غير متاحة.");
  }

  // بوابة الدور: user_roles ← roles (نفس طريق مسار الدخول).
  let roleNames: string[] = [];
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
  } catch {
    throw serviceUnavailable("تعذّر التحقق من الدور — قاعدة البيانات غير متاحة.");
  }
  if (!roleMayAccessSecretaryDashboard(roleNames)) {
    throw forbidden("لوحة السكرتارية للمشرف ومدير النظام فقط.");
  }

  const [
    absenceExcuses,
    attendanceAppeals,
    lectures,
    attendanceSessions,
    courseSections,
    courses,
    rooms,
    academicTerms,
    students,
    instructors,
  ] = await Promise.all([
    fetchRows(supabase, "absence_excuses"),
    fetchRows(supabase, "attendance_appeals"),
    fetchRows(supabase, "lectures"),
    fetchRows(supabase, "attendance_sessions"),
    fetchRows(supabase, "course_sections"),
    fetchRows(supabase, "courses"),
    fetchRows(supabase, "rooms"),
    fetchRows(supabase, "academic_terms"),
    fetchRows(supabase, "students"),
    fetchRows(supabase, "instructors"),
  ]);

  const dashboard = computeSecretaryDashboard({
    absenceExcuses,
    attendanceAppeals,
    lectures,
    attendanceSessions,
    courseSections,
    courses,
    rooms,
    academicTerms,
    studentsCount: students === null ? null : students.length,
    instructorsCount: instructors === null ? null : instructors.length,
  });

  return NextResponse.json({ success: true, roles: roleNames, ...dashboard }, { status: 200 });
}

export const GET = withErrorHandler(dashboardHandler);

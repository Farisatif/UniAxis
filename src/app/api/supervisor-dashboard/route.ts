import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/identity";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  computeSupervisorDashboard,
  roleMayAccessSupervisorDashboard,
  type Row,
} from "@/lib/supervisor/dashboard";

/**
 * GET /api/supervisor-dashboard — بيانات لوحة المشرف الحقيقية
 * (مهمة «لوحة المشرف»، 26 ديسمبر 2026).
 *
 * نفس نمط لوحتي السكرتارية والطالب: رمز دخول حقيقي ← هوية مركزية
 * (withAuth) ← استعلامات Supabase خادمية (service_role؛ RLS يحمي
 * الوصول المباشر). بوابة الدور: supervisor وadmin فقط، والرفض مغلق
 * (403) عند غياب الدور. النطاق قسم المشرف من سياق الهوية
 * (user_departments)؛ مدير النظام يرى كل الأقسام، والمشرف بلا قسم
 * مرتبط يرى نطاقًا فارغًا صراحة لا بيانات أقسام أخرى.
 *
 * كل جدول يُستعلم مستقلًا: فشل جدول يعيده null فيخرج قسمه «غير
 * متاح» في اللوحة، ولا يُسقط اللوحة ولا يُختلق رقم. لا بيانات
 * تجريبية إطلاقًا وفق نص المهمة.
 */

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

export const GET = withAuth(async (_request, identity) => {
  const roleNames = identity.roles.map((role) => role.name);
  if (!roleMayAccessSupervisorDashboard(roleNames)) {
    return NextResponse.json(
      { success: false, message: "لوحة المشرف للمشرف ومدير النظام فقط" },
      { status: 403 },
    );
  }

  let supabase: ReturnType<typeof getAdminClient>;
  try {
    supabase = getAdminClient();
  } catch {
    return NextResponse.json(
      { success: false, message: "قاعدة البيانات غير متاحة" },
      { status: 503 },
    );
  }

  const isAdmin = roleNames.includes("admin");
  const scopeDepartmentIds = isAdmin
    ? null
    : identity.departments.map((department) => department.id);

  const [
    departments,
    courses,
    courseSections,
    students,
    userDepartments,
    lectures,
    attendanceSessions,
    attendanceRecords,
    exams,
    rooms,
    roomBookings,
    attendanceAppeals,
    absenceExcuses,
  ] = await Promise.all([
    fetchRows(supabase, "academic_departments"),
    fetchRows(supabase, "courses"),
    fetchRows(supabase, "course_sections"),
    fetchRows(supabase, "students"),
    fetchRows(supabase, "user_departments"),
    fetchRows(supabase, "lectures"),
    fetchRows(supabase, "attendance_sessions"),
    fetchRows(supabase, "attendance_records"),
    fetchRows(supabase, "exams"),
    fetchRows(supabase, "rooms"),
    fetchRows(supabase, "room_bookings"),
    fetchRows(supabase, "attendance_appeals"),
    fetchRows(supabase, "absence_excuses"),
  ]);

  const dashboard = computeSupervisorDashboard({
    scopeDepartmentIds,
    departments,
    courses,
    courseSections,
    students,
    userDepartments,
    lectures,
    attendanceSessions,
    attendanceRecords,
    exams,
    rooms,
    roomBookings,
    attendanceAppeals,
    absenceExcuses,
  });

  return NextResponse.json({ success: true, roles: roleNames, ...dashboard }, { status: 200 });
});

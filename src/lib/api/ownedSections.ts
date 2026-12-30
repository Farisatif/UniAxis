/**
 * شعب الدكتور المسندة إليه — نطاق «own_sections» في roleScope.ts.
 * الاشتقاق خادمي من instructors.user_id ← instructor_assignments،
 * وأي فشل يعيد قائمة فارغة (رفض مغلق: لا شعبة تظهر).
 */
import { getAdminClient } from "@/lib/supabase/admin";

export async function resolveOwnedSectionIds(userId: string): Promise<string[]> {
  try {
    const supabase = getAdminClient();
    const instructor = await supabase
      .from("instructors")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();
    if (instructor.error || !instructor.data) {
      // طالب: شعب تسجيلاته المفعّلة في student_enrollments.
      const student = await supabase
        .from("students")
        .select("id")
        .eq("user_id", userId)
        .maybeSingle();
      if (student.error || !student.data) return [];
      const enrollments = await supabase
        .from("student_enrollments")
        .select("section_id")
        .eq("student_id", (student.data as { id: string }).id)
        .eq("status", "enrolled");
      if (enrollments.error) return [];
      return ((enrollments.data ?? []) as { section_id: unknown }[])
        .map((r) => r.section_id)
        .filter((v): v is string => typeof v === "string");
    }
    // تكليف الدكاترة: شعبه المثبتة هي المعتمدة النشطة فقط؛ المقترح
    // بانتظار اعتماد رئيس القسم لا يمنح نطاقًا. قبل ترحيل 24 لا عمود
    // approval_status فتُقرأ الحالة وحدها (الصفوف القديمة مثبتة).
    const instructorId = (instructor.data as { id: string }).id;
    let assignments: { data: unknown; error: unknown } = await supabase
      .from("instructor_assignments")
      .select("section_id,status,approval_status")
      .eq("instructor_id", instructorId);
    if (assignments.error) {
      assignments = await supabase
        .from("instructor_assignments")
        .select("section_id,status")
        .eq("instructor_id", instructorId);
    }
    if (!assignments.error && assignments.data) {
      return (
        assignments.data as { section_id: unknown; status?: unknown; approval_status?: unknown }[]
      )
        .filter(
          (r) =>
            r.status !== "cancelled" &&
            (r.approval_status == null || r.approval_status === "approved"),
        )
        .map((r) => r.section_id)
        .filter((v): v is string => typeof v === "string");
    }
    return [];
  } catch {
    return [];
  }
}

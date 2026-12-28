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
    if (instructor.error || !instructor.data) return [];
    const assignments = await supabase
      .from("instructor_assignments")
      .select("section_id")
      .eq("instructor_id", (instructor.data as { id: string }).id);
    if (assignments.error) return [];
    return ((assignments.data ?? []) as { section_id: unknown }[])
      .map((r) => r.section_id)
      .filter((v): v is string => typeof v === "string");
  } catch {
    return [];
  }
}

import { createResourceHandlers } from "@/lib/api/resourceHandlers";
import { SupabaseResourceRepository } from "@/lib/api/resourceRepository";
import { specByPath } from "@/lib/api/resources";

/**
 * /api/schedules — الجداول الدراسية فوق lectures القائم (مهمة
 * «الجداول»، 29 ديسمبر 2026). GET قائمة ببحث q وتصفية حقول
 * (section_id/instructor_id/room_id/status)، POST إنشاء — بعزل
 * أقسام وتدقيق كتابات وبوابة مصادقة/أدوار.
 */
const spec = specByPath("schedules");
const handlers = createResourceHandlers(spec, new SupabaseResourceRepository(spec));

export const GET = handlers.collection.GET;
export const POST = handlers.collection.POST;

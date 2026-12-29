import { createResourceHandlers } from "@/lib/api/resourceHandlers";
import { SupabaseResourceRepository } from "@/lib/api/resourceRepository";
import { specByPath } from "@/lib/api/resources";

/**
 * /api/rooms — القاعات والمعامل (مهمة «القاعات والمعامل»،
 * 30 ديسمبر 2026). GET قائمة، POST إنشاء — بالغلاف الموحد وبوابة
 * مصادقة/أدوار (وحدة halls) وعزل قسم القاعة خادميًا، وتدقيق
 * rooms.created في audit_logs أفضل جهد (انظر resourceHandlers.ts).
 */
const spec = specByPath("rooms");
const handlers = createResourceHandlers(spec, new SupabaseResourceRepository(spec));

export const GET = handlers.collection.GET;
export const POST = handlers.collection.POST;

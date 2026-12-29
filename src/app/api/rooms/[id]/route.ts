import { createResourceHandlers } from "@/lib/api/resourceHandlers";
import { SupabaseResourceRepository } from "@/lib/api/resourceRepository";
import { specByPath } from "@/lib/api/resources";

/**
 * /api/rooms/[id] — قاعة واحدة (مهمة «القاعات والمعامل»).
 * GET قراءة، PUT تعديل كامل، PATCH تعديل جزئي، DELETE حذف.
 * المعرف غير الموجود — أو قاعة قسم آخر — يعيد 404 بالغلاف الموحد،
 * والكتابات الناجحة تُدقَّق rooms.updated/deleted أفضل جهد.
 */
const spec = specByPath("rooms");
const handlers = createResourceHandlers(spec, new SupabaseResourceRepository(spec));

export const GET = handlers.item.GET;
export const PUT = handlers.item.PUT;
export const PATCH = handlers.item.PATCH;
export const DELETE = handlers.item.DELETE;

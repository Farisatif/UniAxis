import { createResourceHandlers } from "@/lib/api/resourceHandlers";
import { SupabaseResourceRepository } from "@/lib/api/resourceRepository";
import { specByPath } from "@/lib/api/resources";

/**
 * /api/departments/[id] — عنصر واحد من الأقسام الأكاديمية (مهمة «إنشاء API Endpoints»).
 * GET قراءة، PUT تعديل كامل، PATCH تعديل جزئي، DELETE حذف.
 * المعرف غير الموجود يعيد 404 بالغلاف الموحد.
 */
const spec = specByPath("departments");
const handlers = createResourceHandlers(spec, new SupabaseResourceRepository(spec));

export const GET = handlers.item.GET;
export const PUT = handlers.item.PUT;
export const PATCH = handlers.item.PATCH;
export const DELETE = handlers.item.DELETE;

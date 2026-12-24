import { createResourceHandlers } from "@/lib/api/resourceHandlers";
import { SupabaseResourceRepository } from "@/lib/api/resourceRepository";
import { specByPath } from "@/lib/api/resources";

/**
 * /api/sections/[id] — عنصر واحد من الشعب الدراسية (مهمة «إنشاء API Endpoints»).
 * GET قراءة، PUT تعديل كامل، PATCH تعديل جزئي، DELETE حذف.
 * المعرف غير الموجود يعيد 404 بالغلاف الموحد.
 */
const spec = specByPath("sections");
const handlers = createResourceHandlers(spec, new SupabaseResourceRepository(spec));

export const GET = handlers.item.GET;
export const PUT = handlers.item.PUT;
export const PATCH = handlers.item.PATCH;
export const DELETE = handlers.item.DELETE;

import { createResourceHandlers } from "@/lib/api/resourceHandlers";
import { SupabaseResourceRepository } from "@/lib/api/resourceRepository";
import { specByPath } from "@/lib/api/resources";

/**
 * /api/registrations/[id] — تسجيل أكاديمي واحد (قضية GitHub #32).
 * GET قراءة، PUT تعديل كامل، PATCH تعديل جزئي (منه تحديث حالة
 * التسجيل: مسجّل/منسحب/مكتمل/ملغي)، DELETE حذف.
 * المعرف غير الموجود أو تسجيل قسم آخر يعيد 404 بالغلاف الموحد.
 */
const spec = specByPath("registrations");
const handlers = createResourceHandlers(spec, new SupabaseResourceRepository(spec));

export const GET = handlers.item.GET;
export const PUT = handlers.item.PUT;
export const PATCH = handlers.item.PATCH;
export const DELETE = handlers.item.DELETE;

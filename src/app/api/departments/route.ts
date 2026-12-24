import { createResourceHandlers } from "@/lib/api/resourceHandlers";
import { SupabaseResourceRepository } from "@/lib/api/resourceRepository";
import { specByPath } from "@/lib/api/resources";

/**
 * /api/departments — الأقسام الأكاديمية (مهمة «إنشاء API Endpoints»، 24 ديسمبر 2026).
 * GET قائمة، POST إنشاء — بالغلاف الموحد وبوابة مصادقة/أدوار
 * (انظر src/lib/api/authorize.ts وresourceHandlers.ts).
 */
const spec = specByPath("departments");
const handlers = createResourceHandlers(spec, new SupabaseResourceRepository(spec));

export const GET = handlers.collection.GET;
export const POST = handlers.collection.POST;

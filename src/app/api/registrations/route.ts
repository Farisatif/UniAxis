import { createResourceHandlers } from "@/lib/api/resourceHandlers";
import { SupabaseResourceRepository } from "@/lib/api/resourceRepository";
import { specByPath } from "@/lib/api/resources";

/**
 * /api/registrations — إدارة التسجيل الأكاديمي (قضية GitHub #32).
 * GET قائمة سجل التسجيلات مع بحث/تصفية بمعلمات الاستعلام
 * (q وstatus وstudent_id وsection_id)، POST تسجيل طالب في شعبة —
 * فوق جدول student_enrollments القائم، بالغلاف الموحد وبوابة
 * مصادقة/صلاحيات وعزل أقسام (قسم التسجيل قسم شعبة مقرره).
 */
const spec = specByPath("registrations");
const handlers = createResourceHandlers(spec, new SupabaseResourceRepository(spec));

export const GET = handlers.collection.GET;
export const POST = handlers.collection.POST;

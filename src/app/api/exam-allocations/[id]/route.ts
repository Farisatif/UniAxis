import { createResourceHandlers } from "@/lib/api/resourceHandlers";
import { SupabaseResourceRepository } from "@/lib/api/resourceRepository";
import { specByPath } from "@/lib/api/resources";
import { allocationCapacityGuard } from "@/lib/exams/allocationCapacity";

/** /api/exam-allocations/[id] — جلب وتعديل وحذف توزيع قاعة بعزل أقسام وتدقيق وحارس سعة خادمي. */
const spec = specByPath("exam-allocations");
const handlers = createResourceHandlers(spec, new SupabaseResourceRepository(spec), undefined, {
  beforeWrite: allocationCapacityGuard,
});
export const GET = handlers.item.GET;
export const PUT = handlers.item.PUT;
export const PATCH = handlers.item.PATCH;
export const DELETE = handlers.item.DELETE;

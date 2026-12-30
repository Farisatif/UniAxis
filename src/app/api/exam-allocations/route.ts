import { createResourceHandlers } from "@/lib/api/resourceHandlers";
import { SupabaseResourceRepository } from "@/lib/api/resourceRepository";
import { specByPath } from "@/lib/api/resources";
import { allocationCapacityGuard } from "@/lib/exams/allocationCapacity";

/** /api/exam-allocations — توزيع اختبار على أكثر من قاعة بسعة كل قاعة، وحارس سعة خادمي قبل الكتابة. */
const spec = specByPath("exam-allocations");
const handlers = createResourceHandlers(spec, new SupabaseResourceRepository(spec), undefined, {
  beforeWrite: allocationCapacityGuard,
});
export const GET = handlers.collection.GET;
export const POST = handlers.collection.POST;

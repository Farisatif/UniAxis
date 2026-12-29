import { createResourceHandlers } from "@/lib/api/resourceHandlers";
import { SupabaseResourceRepository } from "@/lib/api/resourceRepository";
import { specByPath } from "@/lib/api/resources";

/** /api/exam-allocations — توزيع اختبار على أكثر من قاعة بسعة كل قاعة. */
const spec = specByPath("exam-allocations");
const handlers = createResourceHandlers(spec, new SupabaseResourceRepository(spec));
export const GET = handlers.collection.GET;
export const POST = handlers.collection.POST;

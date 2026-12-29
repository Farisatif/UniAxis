import { createResourceHandlers } from "@/lib/api/resourceHandlers";
import { SupabaseResourceRepository } from "@/lib/api/resourceRepository";
import { specByPath } from "@/lib/api/resources";
import { notifyExamChange } from "@/lib/exams/examNotifications";

/** /api/exams — الاختبارات فوق جدول exams القائم في Supabase. */
const spec = specByPath("exams");
const handlers = createResourceHandlers(spec, new SupabaseResourceRepository(spec), undefined, {
  afterWrite: notifyExamChange,
});
export const GET = handlers.collection.GET;
export const POST = handlers.collection.POST;

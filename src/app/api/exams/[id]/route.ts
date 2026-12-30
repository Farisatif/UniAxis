import { createResourceHandlers } from "@/lib/api/resourceHandlers";
import { SupabaseResourceRepository } from "@/lib/api/resourceRepository";
import { specByPath } from "@/lib/api/resources";
import { notifyExamChange } from "@/lib/exams/examNotifications";
import { examRoomConflictGuard } from "@/lib/rooms/roomConflictServer";

/** /api/exams/[id] — جلب وتعديل وحذف اختبار بعزل أقسام وتدقيق. */
const spec = specByPath("exams");
const handlers = createResourceHandlers(spec, new SupabaseResourceRepository(spec), undefined, {
  beforeWrite: examRoomConflictGuard,
  afterWrite: notifyExamChange,
});
export const GET = handlers.item.GET;
export const PUT = handlers.item.PUT;
export const PATCH = handlers.item.PATCH;
export const DELETE = handlers.item.DELETE;

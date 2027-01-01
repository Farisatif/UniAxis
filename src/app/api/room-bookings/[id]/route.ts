import { createResourceHandlers } from "@/lib/api/resourceHandlers";
import { SupabaseResourceRepository } from "@/lib/api/resourceRepository";
import { specByPath } from "@/lib/api/resources";
import { bookingRoomConflictGuard } from "@/lib/rooms/roomConflictServer";

/** /api/room-bookings/[id] — جلب وتعديل وحذف حجز بعزل أقسام وتدقيق. */
const spec = specByPath("room-bookings");
const handlers = createResourceHandlers(spec, new SupabaseResourceRepository(spec), undefined, {
  beforeWrite: bookingRoomConflictGuard,
});
export const GET = handlers.item.GET;
export const PUT = handlers.item.PUT;
export const PATCH = handlers.item.PATCH;
export const DELETE = handlers.item.DELETE;

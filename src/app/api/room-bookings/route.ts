import { createResourceHandlers } from "@/lib/api/resourceHandlers";
import { SupabaseResourceRepository } from "@/lib/api/resourceRepository";
import { specByPath } from "@/lib/api/resources";
import { bookingRoomConflictGuard } from "@/lib/rooms/roomConflictServer";

/** /api/room-bookings — حجز قاعة يدوي مع رفض تداخل اختبار/حجز. */
const spec = specByPath("room-bookings");
const handlers = createResourceHandlers(spec, new SupabaseResourceRepository(spec), undefined, {
  beforeWrite: bookingRoomConflictGuard,
});
export const GET = handlers.collection.GET;
export const POST = handlers.collection.POST;

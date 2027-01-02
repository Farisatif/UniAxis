import { createExcuseAttachmentHandler } from "@/lib/excuses/excuseRoutes";

/** GET /api/excuses/[id]/attachment — رابط عرض موقّع لمرفق العذر المخزّن. */
export const GET = createExcuseAttachmentHandler();

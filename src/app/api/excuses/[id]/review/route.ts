import { createExcuseReviewHandler } from "@/lib/excuses/excuseRoutes";

/** POST /api/excuses/[id]/review — قرار مراجع (قبول/رفض) بنطاق قسم الطالب. */
export const POST = createExcuseReviewHandler();

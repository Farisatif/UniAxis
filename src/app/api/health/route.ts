import { NextResponse } from "next/server";
import { getHealth } from "@/controllers/health.controller";
import { withErrorHandler } from "@/lib/errors/error-handler";

/**
 * GET /api/health — طلب تجريبي للتحقق من إقلاع الخادم واستجابته.
 * يمر عبر طبقة المتحكم ثم طبقة الخدمة (راجع src/controllers و src/services).
 * مغلَّف بالمعالج المركزي للأخطاء: أي خطأ يرميه المتحكم أو الخدمة
 * يعود بالغلاف الموحد بدل انهيار الطلب.
 */
export const GET = withErrorHandler(async () => {
  const health = getHealth();
  return NextResponse.json(health);
});

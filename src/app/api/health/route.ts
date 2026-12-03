import { NextResponse } from "next/server";
import { getHealth } from "@/controllers/health.controller";

/**
 * GET /api/health — طلب تجريبي للتحقق من إقلاع الخادم واستجابته.
 * يمر عبر طبقة المتحكم ثم طبقة الخدمة (راجع src/controllers و src/services).
 */
export async function GET() {
  const health = getHealth();
  return NextResponse.json(health);
}

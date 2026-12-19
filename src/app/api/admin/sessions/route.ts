import { NextRequest, NextResponse } from "next/server";
import { requireSystemAdmin } from "@/lib/auth/adminGate";
import { getSessionService } from "@/lib/auth/supabaseSessionStore";
import { validationError } from "@/lib/errors/app-error";
import { successResponse, withErrorHandler } from "@/lib/errors/error-handler";

/**
 * GET /api/admin/sessions?userId= — استعلام جلسات مستخدم النشطة
 * لمدير النظام فقط (قرار المدير 19 ديسمبر 2026، UR-031).
 *
 * يعرض: المعرّف، المستخدم، الإنشاء، آخر نشاط، الانتهاء، الجهاز —
 * دون أي تجزئات رموز. الجلسات المنقضية تُوسم منتهية قبل العرض فلا
 * تظهر نشطة وهي ميتة.
 */

async function listHandler(request: NextRequest): Promise<NextResponse> {
  await requireSystemAdmin(request);
  const userId = request.nextUrl.searchParams.get("userId")?.trim() ?? "";
  if (!userId) {
    throw validationError([
      { field: "userId", code: "REQUIRED", message: "معرّف المستخدم مطلوب." },
    ]);
  }
  const sessions = await getSessionService().listActiveSessions(userId);
  return successResponse({ userId, sessions });
}

export const GET = withErrorHandler(listHandler);

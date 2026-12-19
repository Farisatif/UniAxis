import { NextRequest, NextResponse } from "next/server";
import { requireSystemAdmin } from "@/lib/auth/adminGate";
import { getSessionService } from "@/lib/auth/supabaseSessionStore";
import { validationError } from "@/lib/errors/app-error";
import { successResponse, withErrorHandler } from "@/lib/errors/error-handler";

/**
 * POST /api/admin/sessions/revoke-all — إبطال جميع جلسات مستخدم
 * النشطة عند الحاجة الأمنية، لمدير النظام فقط (المهمة §3.4،
 * قرار المدير 19 ديسمبر 2026). الجسم {userId}. الإبطال فوري الأثر
 * ويُسجَّل حدث SESSION_REVOKE_ALL في audit_logs بفاعله المدير.
 */

async function revokeAllHandler(request: NextRequest): Promise<NextResponse> {
  const actorId = await requireSystemAdmin(request);
  const body: unknown = await request.json();
  const userId =
    typeof body === "object" && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>).userId
      : undefined;
  if (typeof userId !== "string" || !userId.trim()) {
    throw validationError([
      { field: "userId", code: "REQUIRED", message: "معرّف المستخدم مطلوب." },
    ]);
  }
  const { revokedCount } = await getSessionService().revokeAllSessions({
    userId: userId.trim(),
    actorId,
  });
  return successResponse({ userId: userId.trim(), revokedCount });
}

export const POST = withErrorHandler(revokeAllHandler);

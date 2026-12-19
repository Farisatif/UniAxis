import { NextRequest, NextResponse } from "next/server";
import type { SessionFailureCode } from "@/lib/auth/sessionService";
import { getSessionService } from "@/lib/auth/supabaseSessionStore";
import { accountDisabled, sessionExpired, unauthenticated } from "@/lib/errors/app-error";
import { successResponse, withErrorHandler } from "@/lib/errors/error-handler";

/**
 * POST /api/auth/renew — تجديد الجلسة النشطة (قرار المدير 19 ديسمبر 2026).
 *
 * نقطة نهاية مستقلة للتجديد: تدوّر الرمز (جديد يُصدر والسابق يُبطل
 * بتغيير تجزئته المخزنة) وتمدد الانتهاء بنافذة منزلقة بسقف المدة
 * القصوى المطلق. المنتهية تعود SESSION_EXPIRED والمُبطلة
 * UNAUTHENTICATED — وكلاهما يلزم دخولًا جديدًا. تعديل الواجهة
 * الأمامية لحفظ الرمز المُدوَّر خارج نطاق هذه المهمة (قرار 14).
 */

function extractBearerToken(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

function throwForFailure(code: SessionFailureCode): never {
  if (code === "SESSION_EXPIRED") {
    throw sessionExpired();
  }
  if (code === "ACCOUNT_DISABLED") {
    throw accountDisabled();
  }
  throw unauthenticated();
}

async function renewHandler(request: NextRequest): Promise<NextResponse> {
  const token = extractBearerToken(request);
  if (!token) {
    throw unauthenticated();
  }
  const renewal = await getSessionService().renewSession(token);
  if (!renewal.ok) {
    throwForFailure(renewal.code);
  }
  return successResponse({
    token: renewal.token,
    sessionId: renewal.sessionId,
    expiresAt: renewal.expiresAt,
    absoluteExpiresAt: renewal.absoluteExpiresAt,
  });
}

export const POST = withErrorHandler(renewHandler);

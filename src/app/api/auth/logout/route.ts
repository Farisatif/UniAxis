import { NextRequest, NextResponse } from "next/server";
import type { SessionFailureCode } from "@/lib/auth/sessionService";
import { getSessionService } from "@/lib/auth/supabaseSessionStore";
import { accountDisabled, sessionExpired, unauthenticated } from "@/lib/errors/app-error";
import { withErrorHandler } from "@/lib/errors/error-handler";

/**
 * GET/POST /api/auth/logout — التحقق من الجلسة وإنهاؤها.
 *
 * الجلسات في قاعدة البيانات (قرار المدير 19 ديسمبر 2026): الإبطال
 * فوري الأثر على كل طلب لاحق ويبقى بعد إعادة التشغيل. رموز الفشل من
 * جدول 3.4.3 بالغلاف الموحد: المُبطلة وغير الصالحة UNAUTHENTICATED،
 * والمنتهية SESSION_EXPIRED، والحساب المعطّل ACCOUNT_DISABLED.
 * أجسام النجاح بعقدها السابق حرفيًا: GET يعيد
 * {authenticated: true, userId, sessionId} وPOST يعيد
 * {success: true, message: "تم تسجيل الخروج بنجاح"}.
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

async function getHandler(request: NextRequest): Promise<NextResponse> {
  const token = extractBearerToken(request);
  if (!token) {
    throw unauthenticated();
  }
  const validation = await getSessionService().validateToken(token);
  if (!validation.ok) {
    throwForFailure(validation.code);
  }
  return NextResponse.json(
    {
      authenticated: true,
      userId: validation.userId,
      sessionId: validation.sessionId,
    },
    { status: 200 },
  );
}

async function postHandler(request: NextRequest): Promise<NextResponse> {
  const token = extractBearerToken(request);
  if (!token) {
    throw unauthenticated();
  }

  let bodySessionId: string | undefined;
  try {
    const rawBody = await request.text();
    if (rawBody.trim().length > 0) {
      const parsed = JSON.parse(rawBody) as { sessionId?: unknown };
      if (parsed.sessionId !== undefined) {
        if (typeof parsed.sessionId !== "string" || !parsed.sessionId.trim()) {
          throw unauthenticated();
        }
        bodySessionId = parsed.sessionId.trim();
      }
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AppError") {
      throw error;
    }
    throw unauthenticated();
  }

  const revocation = await getSessionService().revokeSession({
    token,
    sessionId: bodySessionId ?? null,
  });
  if (!revocation.ok) {
    throw unauthenticated();
  }

  return NextResponse.json(
    {
      success: true,
      message: "تم تسجيل الخروج بنجاح",
    },
    { status: 200 },
  );
}

export const GET = withErrorHandler(getHandler);
export const POST = withErrorHandler(postHandler);

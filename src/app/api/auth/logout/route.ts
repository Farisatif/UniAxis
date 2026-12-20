import { NextRequest, NextResponse } from "next/server";
import {
  defaultIdentityDeps,
  extractCredential,
  withAuth,
} from "@/lib/auth/identity";
import { revokeCurrentSession } from "@/lib/auth/sessionStore";
import { logLogoutEvent } from "@/lib/audit/activityLogger";

/**
 * تسجيل الخروج عبر طبقة التحقق من الهوية:
 * - GET: فحص الجلسة الحالية (تحقق كامل: توقيع وسريان وجلسة قائمة).
 * - POST: إبطال الجلسة الحالية؛ يقبل رمزًا منتهيًا بتوقيع سليم
 *   (allowExpired) حتى يستطيع صاحبه إبطال جلسته وتنظيفها، وبعد
 *   الإبطال لا تعمل الوسيلة السابقة في أي خدمة.
 */

export const GET = withAuth(async (_request, identity) => {
  return NextResponse.json(
    {
      authenticated: true,
      userId: identity.userId,
      sessionId: identity.sessionId,
    },
    { status: 200 },
  );
});

export const POST = withAuth(
  async (request: NextRequest, identity) => {
    const token = extractCredential(request);
    if (!token) {
      // لا يصل الطلب هنا بلا وسيلة (الطبقة رفضته)، وهذا حارس إضافي.
      return NextResponse.json(
        { success: false, message: "غير مصرح بالوصول" },
        { status: 401 },
      );
    }

    let bodySessionId: string | undefined;
    try {
      const rawBody = await request.text();
      if (rawBody.trim().length > 0) {
        const parsed = JSON.parse(rawBody) as { sessionId?: unknown };
        if (parsed.sessionId !== undefined) {
          if (typeof parsed.sessionId !== "string" || !parsed.sessionId.trim()) {
            return NextResponse.json(
              { success: false, message: "غير مصرح بالوصول" },
              { status: 401 },
            );
          }
          bodySessionId = parsed.sessionId.trim();
        }
      }
    } catch {
      return NextResponse.json(
        { success: false, message: "غير مصرح بالوصول" },
        { status: 401 },
      );
    }

    const targetSessionId = bodySessionId ?? identity.sessionId;
    if (targetSessionId !== identity.sessionId) {
      return NextResponse.json(
        { success: false, message: "غير مصرح بالوصول" },
        { status: 401 },
      );
    }

    const revocation = revokeCurrentSession({
      sessionId: targetSessionId,
      userId: identity.userId,
      token,
    });

    if (!revocation.ok) {
      return NextResponse.json(
        { success: false, message: "غير مصرح بالوصول" },
        { status: 401 },
      );
    }

    if (!revocation.alreadyRevoked) {
      logLogoutEvent({
        userId: identity.userId,
        sessionId: targetSessionId,
        loginEventId: revocation.session?.loginEventId ?? null,
        loginTimestamp: revocation.session?.createdAt ?? null,
      });
    }

    return NextResponse.json(
      {
        success: true,
        message: "تم تسجيل الخروج بنجاح",
      },
      { status: 200 },
    );
  },
  defaultIdentityDeps,
  { allowExpired: true, allowRevoked: true },
);

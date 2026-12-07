import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getRequestId, REQUEST_ID_HEADER } from "@/lib/errors/request-id";
import { logRequest } from "@/middlewares/request-logger";

/**
 * وسيط عام: يولّد معرّف الطلب (أو يقرؤه من ترويسة x-request-id إن وجد)،
 * يضعه في ترويسة x-request-id للاستجابة، ويسجّل الطلب مع معرّفه، ثم يمرّره.
 * لا يعدّل الطلبات ولا يحجبها في مرحلة التأسيس.
 * تنبيه: هذا الوسيط لا يعالج الأخطاء — المعالج المركزي غلاف معالجات
 * المسارات (راجع src/lib/errors/error-handler.ts)، لأن App Router
 * لا توجد فيه سلسلة وسائط بأسلوب Express.
 */
export function middleware(request: NextRequest) {
  const requestId = getRequestId(request);
  const response = NextResponse.next();
  response.headers.set(REQUEST_ID_HEADER, requestId);
  logRequest(request.method, request.nextUrl.pathname, requestId);
  return response;
}

export const config = {
  matcher: ["/api/:path*"],
};

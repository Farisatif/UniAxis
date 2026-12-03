import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { logRequest } from "@/middlewares/request-logger";

/**
 * وسيط عام: يسجّل كل طلب وارد (المسار والزمن) ثم يمرّره.
 * لا يعدّل الطلبات ولا يحجبها في مرحلة التأسيس.
 */
export function middleware(request: NextRequest) {
  logRequest(request.method, request.nextUrl.pathname);
  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};

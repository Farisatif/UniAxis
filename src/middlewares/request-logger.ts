/**
 * وسيط تسجيل الطلبات (مثال مرجعي): يُستدعى من src/middleware.ts.
 * أُبقي منفصلًا هنا لتكون الوسائط مجمّعة في src/middlewares.
 */
export function logRequest(method: string, pathname: string, requestId?: string): void {
  console.log(`[request] ${method} ${pathname}${requestId ? ` ${requestId}` : ""}`);
}

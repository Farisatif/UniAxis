import { NextRequest } from "next/server";
import { authorizeResource } from "@/lib/api/authorize";
import { badRequest } from "@/lib/errors/app-error";
import { createdResponse, successResponse, withErrorHandler } from "@/lib/errors/error-handler";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  createRequest,
  loadRequestsData,
  requestsOverview,
  type SubmitInput,
} from "@/lib/requests/requestServer";

/**
 * /api/requests — واجهة الطلبات (1 يناير 2027).
 * GET: طلباتي + صندوق معالجة المسؤولين بعدّادات وبحث وفلاتر وخط زمني.
 * POST: تقديم طلب أو حفظ مسودة برقم متابعة فريد؛ يصل صندوق المسؤول فورًا.
 */
export const GET = withErrorHandler(async (request: NextRequest) => {
  const scope = await authorizeResource(request, "read");
  const data = await loadRequestsData();
  const params = request.nextUrl.searchParams;
  return successResponse(
    requestsOverview(data, scope, {
      q: params.get("q") ?? undefined,
      status: params.get("status") ?? undefined,
      type: params.get("type") ?? undefined,
    }),
  );
});

export const POST = withErrorHandler(async (request: NextRequest) => {
  const scope = await authorizeResource(request, "read");
  let body: SubmitInput;
  try {
    body = (await request.json()) as SubmitInput;
  } catch {
    throw badRequest("جسم الطلب ليس JSON صالحًا.");
  }
  const created = await createRequest(getAdminClient(), scope, body ?? {});
  return createdResponse(created, {
    message: body?.draft
      ? `حُفظت المسودة برقم متابعة ${created.tracking_number}.`
      : `قُدّم الطلب برقم متابعة ${created.tracking_number} ووصل صندوق المعالجة.`,
  });
});

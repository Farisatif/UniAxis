import { NextRequest } from "next/server";
import { authorizeResource } from "@/lib/api/authorize";
import { badRequest } from "@/lib/errors/app-error";
import { successResponse, withErrorHandler } from "@/lib/errors/error-handler";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  linkingAction,
  linkingOverview,
  loadLinkingData,
  type LinkingAction,
} from "@/lib/linking/linkingServer";

/**
 * /api/linking — ربط الطلاب بالمقررات (2 يناير 2027).
 * GET: أقسام وفصول ومستويات وسجل عمليات وتقرير غير المرتبطين.
 * POST: معاينة/تنفيذ ربط جماعي، معاينة/تنفيذ استيراد، ربط يدوي
 * (واستثناء متطلب موثق)، إلغاء ربط بسبب، تراجع عن عملية كاملة.
 */
export const GET = withErrorHandler(async (request: NextRequest) => {
  const scope = await authorizeResource(request, "read");
  return successResponse(linkingOverview(await loadLinkingData(), scope));
});

export const POST = withErrorHandler(async (request: NextRequest) => {
  const scope = await authorizeResource(request, "read");
  let body: LinkingAction;
  try {
    body = (await request.json()) as LinkingAction;
  } catch {
    throw badRequest("جسم الطلب ليس JSON صالحًا.");
  }
  const loaded = await loadLinkingData();
  return successResponse(await linkingAction(getAdminClient(), loaded, scope, body ?? {}));
});

import { NextRequest } from "next/server";
import { authorizeResource } from "@/lib/api/authorize";
import { badRequest } from "@/lib/errors/app-error";
import { successResponse, withErrorHandler } from "@/lib/errors/error-handler";
import { getAdminClient } from "@/lib/supabase/admin";
import { loadRequestsData, patchRequest, type PatchInput } from "@/lib/requests/requestServer";

/**
 * PATCH /api/requests/[id] — استكمال/تعديل مسودة أو مُعاد (نفس المسار)،
 * سحب، أو قرار معالج: قبول/رفض بتعليل إلزامي/إعادة للاستكمال/تحويل
 * للمستوى التالي، مع حدث خط زمني وإشعار لصاحب الطلب.
 */
export const PATCH = withErrorHandler(
  async (request: NextRequest, context: { params: Promise<{ id: string }> }) => {
    const scope = await authorizeResource(request, "read");
    const { id } = await context.params;
    let body: PatchInput;
    try {
      body = (await request.json()) as PatchInput;
    } catch {
      throw badRequest("جسم الطلب ليس JSON صالحًا.");
    }
    const client = getAdminClient();
    const data = await loadRequestsData(client);
    const result = await patchRequest(client, data, scope, id, body ?? {});
    return successResponse(result);
  },
);

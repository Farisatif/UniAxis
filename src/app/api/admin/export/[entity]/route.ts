import { NextRequest, NextResponse } from "next/server";
import { AppError } from "@/lib/errors/app-error";
import { authenticateExportActor } from "@/services/export-auth";
import { exportEntity, isExportEntity, parseExportFormat } from "@/services/export.service";

/**
 * GET /api/admin/export/{students|doctors|courses}?format=csv|xlsx
 *     [&department_id=<uuid>]
 *
 * تصدير قائمة الكيان لحظة التوليد من قاعدة الفريق (مهمة «خدمة
 * الاستيراد والتصدير» §3.4): مقيد بدور إدارة القوائم ونطاق قسم
 * المنفّذ، ومسجل في audit_logs قبل تسليم الملف. الاستجابة ملف
 * قابل للتنزيل مع ترويسات X-Export-Id وX-Export-Row-Count.
 * كيان أو صيغة غير معتمدة تُرفض قبل أي قراءة بيانات.
 */

function errorJson(status: number, message: string, details?: unknown): NextResponse {
  return NextResponse.json(
    { success: false, message, ...(details ? { details } : {}) },
    { status },
  );
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ entity: string }> },
): Promise<NextResponse> {
  const auth = await authenticateExportActor(request);
  if (!auth.ok) return auth.response;
  const { actor } = auth;

  const { entity } = await context.params;
  if (!isExportEntity(entity)) {
    return errorJson(404, "كيان التصدير غير معروف: students أو doctors أو courses فقط.");
  }

  try {
    const format = parseExportFormat(request.nextUrl.searchParams.get("format"));
    const result = await exportEntity({
      entity,
      format,
      actorId: actor.userId,
      scope: actor.scope,
      departmentId: request.nextUrl.searchParams.get("department_id"),
    });
    return new NextResponse(result.body as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": result.contentType,
        "Content-Disposition": `attachment; filename="${result.fileName}"`,
        "X-Export-Id": result.exportId,
        "X-Export-Row-Count": String(result.rowCount),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof AppError) {
      return errorJson(
        error.httpStatus,
        error.message,
        error.details && error.details.length > 0 ? error.details : undefined,
      );
    }
    return errorJson(500, "حدث خطأ داخلي. أعد المحاولة لاحقًا.");
  }
}

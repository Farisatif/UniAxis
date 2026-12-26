import { NextRequest, NextResponse } from "next/server";
import { AppError } from "@/lib/errors/app-error";
import { authenticateExportActor } from "@/services/export-auth";
import {
  buildTemplateCsv,
  buildTemplateXlsx,
  isExportEntity,
  parseExportFormat,
} from "@/services/export.service";

/**
 * GET /api/admin/export/templates/{students|doctors|courses}?format=csv|xlsx
 *
 * قالب استيراد الكيان (§3.1): الترويسات الإلزامية وصف مثال واحد
 * موسوم، بلا أي بيانات حقيقية. مقيد بأدوار إدارة القوائم نفسها
 * اتساقًا مع بوابة التصدير والاستيراد. توثيق الأعمدة والقيم
 * المقبولة والحدود في docs/IMPORT_EXPORT.md.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ entity: string }> },
): Promise<NextResponse> {
  const auth = await authenticateExportActor(request);
  if (!auth.ok) return auth.response;

  const { entity } = await context.params;
  if (!isExportEntity(entity)) {
    return NextResponse.json(
      { success: false, message: "كيان القالب غير معروف: students أو doctors أو courses فقط." },
      { status: 404 },
    );
  }

  try {
    const format = parseExportFormat(request.nextUrl.searchParams.get("format"));
    const body = format === "xlsx" ? buildTemplateXlsx(entity) : buildTemplateCsv(entity);
    return new NextResponse(body as BodyInit, {
      status: 200,
      headers: {
        "Content-Type":
          format === "xlsx"
            ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            : "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${entity}-import-template.${format}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
          ...(error.details && error.details.length > 0 ? { details: error.details } : {}),
        },
        { status: error.httpStatus },
      );
    }
    return NextResponse.json(
      { success: false, message: "حدث خطأ داخلي. أعد المحاولة لاحقًا." },
      { status: 500 },
    );
  }
}

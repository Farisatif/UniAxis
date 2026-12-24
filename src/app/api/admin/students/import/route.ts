import { NextRequest, NextResponse } from "next/server";
import { requireAdminActor } from "@/app/api/admin/users/_auth";
import { withErrorHandler } from "@/lib/errors/error-handler";
import { importStudentsLive } from "@/services/student-import-live";

/**
 * POST /api/admin/students/import
 * جسم الطلب: ملف CSV نصيًا (UTF-8). يحفظ الطلاب الصحيحين في قاعدة
 * الفريق مع حسابات دخول أولية، ويعيد تقرير الاستيراد كاملًا مع
 * تقرير الأخطاء CSV قابلًا للتنزيل لتصحيح الصفوف المرفوضة.
 */
async function importHandler(request: NextRequest): Promise<Response> {
  const actorId = await requireAdminActor(request);
  const rawCsv = await request.text();
  const report = await importStudentsLive(rawCsv, actorId);
  return NextResponse.json({
    status: report.status,
    totalRows: report.totalRows,
    importedCount: report.importedCount,
    rejectedCount: report.rejectedCount,
    summaryByCategory: report.summaryByCategory,
    errors: report.errors.map((err) => ({
      rowNumber: err.rowNumber,
      studentNumber: err.studentNumber,
      category: err.category,
      reason: err.reason,
    })),
    errorReportCsv: report.errorReportCsv,
  });
}

export const POST = withErrorHandler(importHandler);

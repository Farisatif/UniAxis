import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireAdminActor } from "@/app/api/admin/users/_auth";
import { withErrorHandler } from "@/lib/errors/error-handler";
import { importStudentsLive } from "@/services/student-import-live";

function isExcelFile(fileName: string, contentType: string): boolean {
  const lowerName = fileName.toLowerCase();
  const lowerType = contentType.toLowerCase();
  return (
    lowerName.endsWith(".xlsx") ||
    lowerName.endsWith(".xls") ||
    lowerType.includes("spreadsheetml") ||
    lowerType.includes("ms-excel")
  );
}

function excelBufferToCsv(buffer: ArrayBuffer): string {
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return "";
  }
  const sheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
}

/**
 * POST /api/admin/students/import
 * يدعم ملفات Excel (.xlsx / .xls) وملفات CSV (UTF-8):
 * - multipart/form-data مع حقل file (Excel أو CSV)
 * - أو جسم طلب مباشر (ثنائي لـ Excel أو نصي لـ CSV)
 * يحفظ الطلاب الصحيحين في قاعدة الفريق مع حسابات دخول أولية، ويعيد تقرير الاستيراد
 * وتقرير الأخطاء CSV قابلاً للتنزيل لتصحيح الصفوف المرفوضة.
 */
async function importHandler(request: NextRequest): Promise<Response> {
  const actorId = await requireAdminActor(request);
  const contentType = request.headers.get("content-type") ?? "";
  let rawCsv = "";

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "يرجى إرفاق ملف Excel (.xlsx) أو CSV في الحقل file." },
        { status: 400 },
      );
    }

    if (isExcelFile(file.name, file.type)) {
      const buffer = await file.arrayBuffer();
      rawCsv = excelBufferToCsv(buffer);
    } else {
      rawCsv = await file.text();
    }
  } else if (isExcelFile("", contentType)) {
    const buffer = await request.arrayBuffer();
    rawCsv = excelBufferToCsv(buffer);
  } else {
    rawCsv = await request.text();
  }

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

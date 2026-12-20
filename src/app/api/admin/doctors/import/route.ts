import { NextRequest, NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/errors/error-handler";
import { validationError } from "@/lib/errors/app-error";
import { requireAdminActor } from "@/app/api/admin/users/_auth";
import { importDoctorsFromCsv } from "@/services/doctor-import.service";

async function importHandler(request: NextRequest): Promise<Response> {
  const actorId = await requireAdminActor(request);
  const contentType = request.headers.get("content-type") ?? "";
  let csvContent = "";

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!file || typeof (file as File).text !== "function") {
      throw validationError([
        { field: "file", code: "REQUIRED", message: "يرجى إرفاق ملف CSV باسم file." },
      ]);
    }
    csvContent = await (file as File).text();
  } else {
    csvContent = await request.text();
  }

  if (!csvContent.trim()) {
    throw validationError([{ field: "file", code: "EMPTY", message: "ملف الاستيراد فارغ." }]);
  }

  const report = await importDoctorsFromCsv({ actorId, csvContent });
  const format = request.nextUrl.searchParams.get("format");

  if (format === "errors_csv") {
    return new NextResponse(report.errorsCsv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="doctor_import_errors.csv"',
      },
    });
  }

  return NextResponse.json(report, { status: 200 });
}

export const POST = withErrorHandler(importHandler);

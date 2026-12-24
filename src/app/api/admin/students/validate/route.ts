import { NextRequest, NextResponse } from "next/server";
import { requireAdminActor } from "@/app/api/admin/users/_auth";
import { AppError } from "@/lib/errors/app-error";
import { validateBeforeImportLive } from "@/services/data-validation-live";
import type { ImportEntityType } from "@/services/data-validation.service";

export async function POST(request: NextRequest) {
  try {
    // حارس الأدمن: يرفض أي طلب غير مصرح بـ 401 أو 403 قبل أي جلب أو حفظ
    const actorId = await requireAdminActor(request);

    const modeParam = request.nextUrl.searchParams.get("mode")?.toUpperCase();
    const mode: "PREVIEW" | "COMMIT" = modeParam === "COMMIT" ? "COMMIT" : "PREVIEW";

    const entityParam = request.nextUrl.searchParams.get("entity")?.toLowerCase();
    const entityType: ImportEntityType = entityParam === "faculty" ? "faculty" : "student";

    const contentType = request.headers.get("content-type") ?? "";
    let rawCsv = "";

    if (contentType.includes("application/json")) {
      const body = (await request.json()) as { csv?: string };
      rawCsv = body.csv ?? "";
    } else {
      rawCsv = await request.text();
    }

    if (!rawCsv.trim()) {
      return NextResponse.json(
        { error: "ملف CSV فارغ. أرسل محتوى الملف في جسم الطلب أو حقل csv." },
        { status: 400 },
      );
    }

    const report = await validateBeforeImportLive(rawCsv, entityType, mode, actorId);
    return NextResponse.json(report, { status: 200 });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.httpStatus },
      );
    }
    const message = error instanceof Error ? error.message : "خطأ غير متوقع أثناء التحقق الحي.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

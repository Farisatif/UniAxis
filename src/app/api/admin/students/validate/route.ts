import { NextRequest, NextResponse } from "next/server";
import { validateBeforeImportLive } from "@/services/data-validation-live";
import type { ImportEntityType } from "@/services/data-validation.service";

export async function POST(request: NextRequest) {
  try {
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

    const report = await validateBeforeImportLive(rawCsv, entityType, mode);
    return NextResponse.json(report, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "خطأ غير متوقع أثناء التحقق الحي.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import {
  CourseValidationError,
  getCourseSummary,
  setCourseStatus,
  updateCourse,
} from "@/lib/courses/courseService.mjs";
import { getCourseStore } from "@/lib/courses/courseStore";

/**
 * /api/courses/[id] — مقرر واحد (مهمة Zeref «المقررات»).
 * GET: ملخص المقرر. PATCH: تعديل، أو تغيير حالة عند action="status".
 * DELETE: حذف بمعنى المهمة — إيقاف (suspended) بتأكيد وصلاحية دور،
 * بلا حذف نهائي للسجل. أخطاء التحقق 422 + fieldErrors على الحقول.
 */

type Context = { params: Promise<{ id: string }> };

function validationResponse(error: unknown): NextResponse | null {
  if (error instanceof CourseValidationError) {
    const status = error.fieldErrors.id ? 404 : 422;
    return NextResponse.json(
      { success: false, message: error.message, fieldErrors: error.fieldErrors },
      { status },
    );
  }
  return null;
}

export async function GET(_request: NextRequest, context: Context): Promise<NextResponse> {
  const { id } = await context.params;
  try {
    return NextResponse.json({ success: true, summary: getCourseSummary(getCourseStore(), id) });
  } catch (error) {
    const response = validationResponse(error);
    if (response) return response;
    throw error;
  }
}

export async function PATCH(request: NextRequest, context: Context): Promise<NextResponse> {
  const { id } = await context.params;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { success: false, message: "جسم الطلب ليس JSON صالحًا" },
      { status: 400 },
    );
  }
  try {
    const course =
      body.action === "status"
        ? setCourseStatus(getCourseStore(), id, String(body.status ?? ""), {
            actor: String(body.actor ?? "api"),
            role: String(body.role ?? ""),
            confirmed: body.confirmed === true,
          })
        : updateCourse(getCourseStore(), id, body, String(body.actor ?? "api"));
    return NextResponse.json({ success: true, course });
  } catch (error) {
    const response = validationResponse(error);
    if (response) return response;
    if (error instanceof Error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 403 });
    }
    throw error;
  }
}

export async function DELETE(request: NextRequest, context: Context): Promise<NextResponse> {
  const { id } = await context.params;
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }
  try {
    const course = setCourseStatus(getCourseStore(), id, "suspended", {
      actor: String(body.actor ?? "api"),
      role: String(body.role ?? ""),
      confirmed: body.confirmed === true,
    });
    return NextResponse.json({
      success: true,
      course,
      note: "حذف بمعنى المهمة: إيقاف المقرر، بلا حذف نهائي للسجل",
    });
  } catch (error) {
    const response = validationResponse(error);
    if (response) return response;
    if (error instanceof Error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 403 });
    }
    throw error;
  }
}

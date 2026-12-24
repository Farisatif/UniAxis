import { NextRequest, NextResponse } from "next/server";
import { CourseValidationError, createCourse, listCourses } from "@/lib/courses/courseService.mjs";
import { COURSE_DEPARTMENTS, getCourseStore } from "@/lib/courses/courseStore";

/**
 * /api/courses — إدارة المقررات (مهمة Zeref «المقررات»).
 * GET: قائمة ببحث وفلاتر قسم/مستوى/حالة وفرز رمز/اسم.
 * POST: إنشاء مقرر مع أخطاء تحقق على الحقول (422 + fieldErrors).
 * التعديل والحذف (إيقاف بلا حذف نهائي) في /api/courses/[id].
 * حدود بصدق في src/lib/courses/courseStore.ts: الربط الحي بقاعدة
 * البيانات دين موثق حتى تشغيل supabase/11_courses_model.sql حيًا.
 */

export async function GET(request: NextRequest): Promise<NextResponse> {
  const params = request.nextUrl.searchParams;
  const courses = listCourses(getCourseStore(), {
    query: params.get("query") ?? "",
    departmentId: params.get("departmentId"),
    level: params.get("level"),
    status: params.get("status"),
    sortBy: params.get("sortBy") ?? "code",
  });
  return NextResponse.json({ success: true, courses, departments: COURSE_DEPARTMENTS });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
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
    const course = createCourse(getCourseStore(), body, String(body.actor ?? "api"));
    return NextResponse.json({ success: true, course }, { status: 201 });
  } catch (error) {
    if (error instanceof CourseValidationError) {
      return NextResponse.json(
        { success: false, message: error.message, fieldErrors: error.fieldErrors },
        { status: 422 },
      );
    }
    throw error;
  }
}

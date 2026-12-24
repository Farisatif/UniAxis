import { NextRequest, NextResponse } from "next/server";
import { instructorService } from "@/lib/instructors/instructorService";
import { scopeAllowsDoctor, validateStatusChange } from "@/lib/doctors/screen";
import {
  appErrorResponse,
  authenticateDoctorsActor,
  notFoundResponse,
  validationResponse,
} from "@/lib/doctors/server";

/**
 * POST /api/doctors/[id]/status — إيقاف/تفعيل الدكتور (تنفيذ إداري
 * 2026-12-22). لا حذف نهائيًا في الشاشة: suspended بدل الحذف وactive
 * للتفعيل، وبسبب مسجل في التدقيق عبر خدمة الدكاترة. الصلاحية نفس
 * بوابة الشاشة (admin/head/supervisor) والنطاق نفسه: دكتور خارج قسم
 * المنفّذ 404. التأكيد قبل التنفيذ مسؤولية الواجهة.
 */

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const auth = await authenticateDoctorsActor(request);
  if (!auth.ok) return auth.response;
  const { actor } = auth;
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return validationResponse([{ field: "body", code: "INVALID", message: "جسم الطلب غير صالح" }]);
  }

  const { status, reason, details } = validateStatusChange(body);
  if (!status || details.length > 0) return validationResponse(details);

  try {
    const existing = await instructorService.getInstructorById(id);
    if (!scopeAllowsDoctor(actor.scope, existing)) return notFoundResponse();
    const doctor = await instructorService.setInstructorStatus(id, status, reason, actor.userId);
    return NextResponse.json({ success: true, doctor }, { status: 200 });
  } catch (error) {
    return appErrorResponse(error);
  }
}

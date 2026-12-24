import { NextRequest, NextResponse } from "next/server";
import { instructorService } from "@/lib/instructors/instructorService";
import {
  collectDegrees,
  filterDoctors,
  parseListCriteria,
  scopeAllowsDepartment,
  validateDoctorInput,
} from "@/lib/doctors/screen";
import {
  appErrorResponse,
  authenticateDoctorsActor,
  forbiddenResponse,
  listAllDoctors,
  listDepartments,
  validationResponse,
} from "@/lib/doctors/server";

/**
 * /api/doctors — شاشة «الدكاترة» (تنفيذ إداري 2026-12-22).
 *
 * GET: قائمة الدكاترة (اسم، درجة، قسم، تخصص، حالة، تواصل=البريد
 * الرسمي) مع بحث بالاسم وتصفية قسم/درجة/حالة وفرز اسم/قسم، مقيدة
 * بنطاق قسم المنفّذ (المدير كل الأقسام؛ رئيس القسم/المشرف أقسامه
 * فقط). الاستجابة تحمل أيضًا أقسام النطاق ودرجاته لخيارات الفلاتر
 * ونموذج الإضافة/التعديل.
 *
 * POST: إضافة دكتور عبر خدمة الدكاترة المعتمدة (فرادة رقم وظيفي
 * وبريد، قسم رئيس واحد، تدقيق). أخطاء الحقول details[{field,message}]
 * ورفض إنشاء خارج نطاق القسم 403. لا حذف في هذه الشاشة إطلاقًا.
 */

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await authenticateDoctorsActor(request);
  if (!auth.ok) return auth.response;
  const { actor } = auth;

  try {
    const [doctors, departments] = await Promise.all([
      listAllDoctors(actor.supabase),
      listDepartments(actor.supabase),
    ]);
    const criteria = parseListCriteria(request.nextUrl.searchParams);
    const visible = filterDoctors(doctors, criteria, actor.scope);
    return NextResponse.json(
      {
        success: true,
        doctors: visible,
        total: visible.length,
        departments: departments.filter((dept) => scopeAllowsDepartment(actor.scope, dept.id)),
        degrees: collectDegrees(doctors, actor.scope),
        scope: {
          isAdmin: actor.isAdmin,
          departmentIds: actor.scope.kind === "all" ? null : actor.scope.departmentIds,
        },
        roles: actor.roleNames,
      },
      { status: 200 },
    );
  } catch (error) {
    return appErrorResponse(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await authenticateDoctorsActor(request);
  if (!auth.ok) return auth.response;
  const { actor } = auth;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return validationResponse([{ field: "body", code: "INVALID", message: "جسم الطلب غير صالح" }]);
  }

  const { input, details } = validateDoctorInput(body);
  if (!input) return validationResponse(details);

  if (!scopeAllowsDepartment(actor.scope, input.departmentId)) {
    return forbiddenResponse("لا يمكنك إضافة دكتور خارج نطاق قسمك");
  }

  try {
    const doctor = await instructorService.createInstructor(input, actor.userId);
    return NextResponse.json({ success: true, doctor }, { status: 201 });
  } catch (error) {
    return appErrorResponse(error);
  }
}

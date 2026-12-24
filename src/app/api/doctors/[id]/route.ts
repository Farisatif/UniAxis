import { NextRequest, NextResponse } from "next/server";
import { instructorService } from "@/lib/instructors/instructorService";
import {
  countStudents,
  currentTermCourses,
  loginStatusLabel,
  scopeAllowsDepartment,
  scopeAllowsDoctor,
  validateDoctorInput,
} from "@/lib/doctors/screen";
import {
  appErrorResponse,
  authenticateDoctorsActor,
  enrollmentsForSections,
  forbiddenResponse,
  loginStatusOf,
  notFoundResponse,
  validationResponse,
} from "@/lib/doctors/server";

/**
 * /api/doctors/[id] — الملف المصغر والتعديل (تنفيذ إداري 2026-12-22).
 *
 * GET: ملف مصغر — البيانات الأساسية، مقررات/شعب الفصل الحالي النشطة
 * من خدمة الدكاترة، عدد طلابها من student_enrollments خادميًا (null
 * عند تعذّر العدّ، لا رقم مختلق)، حالة حساب الدخول، وروابط سريعة
 * للجدول والمحاضرات، ورابط إدارة المستخدمين لمدير النظام فقط.
 *
 * PATCH: تعديل عبر الخدمة (الرقم الوظيفي ثابت)؛ تغيير القسم نقلٌ
 * موثق بسبب (transferDepartment) ويجب أن يبقى داخل نطاق المنفّذ.
 * دكتور خارج النطاق 404 في الحالتين حتى لا يتسرّب وجوده.
 */

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const auth = await authenticateDoctorsActor(request);
  if (!auth.ok) return auth.response;
  const { actor } = auth;
  const { id } = await context.params;

  try {
    const profile = await instructorService.getInstructorById(id);
    if (!scopeAllowsDoctor(actor.scope, profile)) return notFoundResponse();

    const current = currentTermCourses(profile.courses);
    const [loginStatus, enrollments] = await Promise.all([
      loginStatusOf(actor.supabase, profile.userId).catch(() => null),
      enrollmentsForSections(
        actor.supabase,
        current.map((course) => course.sectionId),
      ),
    ]);
    const counts =
      enrollments === null
        ? null
        : countStudents(
            enrollments,
            current.map((course) => course.sectionId),
          );

    const { courses: _allCourses, ...doctor } = profile;
    return NextResponse.json(
      {
        success: true,
        doctor: {
          ...doctor,
          loginStatus,
          loginStatusLabel: loginStatusLabel(loginStatus),
          currentCourses: current.map((course) => ({
            ...course,
            studentsCount: counts ? (counts.perSection[course.sectionId] ?? 0) : null,
          })),
          totalStudents: counts ? counts.total : null,
          links: {
            schedule: `/secretary/schedules?instructorId=${profile.id}`,
            lectures: `/secretary/lectures?instructorId=${profile.id}`,
            userManagement: actor.isAdmin ? `/admin/users?userId=${profile.userId}` : null,
          },
        },
      },
      { status: 200 },
    );
  } catch (error) {
    return appErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext): Promise<NextResponse> {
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

  const { input, details } = validateDoctorInput(body);
  if (!input) return validationResponse(details);
  const record = body as Record<string, unknown>;
  const transferReason =
    typeof record.transferReason === "string" ? record.transferReason.trim() : "";

  try {
    const existing = await instructorService.getInstructorById(id);
    if (!scopeAllowsDoctor(actor.scope, existing)) return notFoundResponse();

    const departmentChanged = existing.department?.id !== input.departmentId;
    if (departmentChanged) {
      if (!scopeAllowsDepartment(actor.scope, input.departmentId)) {
        return forbiddenResponse("لا يمكنك نقل الدكتور إلى قسم خارج نطاقك");
      }
      if (!transferReason) {
        return validationResponse([
          {
            field: "transferReason",
            code: "REQUIRED",
            message: "سبب نقل الدكتور إلى قسم آخر مطلوب",
          },
        ]);
      }
    }

    let doctor = await instructorService.updateInstructor(
      id,
      {
        fullName: input.fullName,
        email: input.email,
        specialization: input.specialization,
        academicDegree: input.academicDegree,
        // الرقم الوظيفي ثابت: يُمرَّر كما أُرسل لترفضه الخدمة بخطأ حقل
        // إن حاول العميل تغييره، بدل تجاهل المحاولة بصمت.
        employeeNumber: input.employeeNumber,
      },
      actor.userId,
    );
    if (departmentChanged) {
      doctor = await instructorService.transferDepartment(
        id,
        input.departmentId,
        transferReason,
        actor.userId,
      );
    }
    return NextResponse.json({ success: true, doctor }, { status: 200 });
  } catch (error) {
    return appErrorResponse(error);
  }
}

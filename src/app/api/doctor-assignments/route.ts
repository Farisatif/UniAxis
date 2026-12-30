import { NextRequest, NextResponse } from "next/server";
import { authorizeResource } from "@/lib/api/authorize";
import { badRequest, forbidden } from "@/lib/errors/app-error";
import { createdResponse, successResponse, withErrorHandler } from "@/lib/errors/error-handler";
import { getAdminClient } from "@/lib/supabase/admin";
import { assignmentsCsv, joinAssignments } from "@/lib/assignments/assignmentView";
import {
  assignmentOverview,
  candidatesFor,
  loadAssignmentData,
  proposeAssignment,
  scopeAssignmentData,
  type ProposeInput,
} from "@/lib/assignments/assignmentServer";

/**
 * /api/doctor-assignments — تكليف الدكاترة (30 ديسمبر 2026).
 * GET: نظرة كاملة بنطاق القسم (احتياج غير مغطى مصنف قسم/تخصص وعدد
 * لكل مقرر، توزيع قسم، عبء كل دكتور وحده، تكليفات بجداولها)، أو
 * ?section_id= لترشيح دكاترة شعبة، أو ?format=csv لتصدير القائمة.
 * POST: مقترح تكليف بانتظار اعتماد رئيس القسم — الحارس الخادمي يمنع
 * تجاوز الحد ومخالفة الترشيح بلا سبب موثق، والتعارض الزمني قاطعًا.
 */
export const GET = withErrorHandler(async (request: NextRequest) => {
  const scope = await authorizeResource(request, "read");
  if (
    scope.roleNames.includes("student") &&
    !scope.roleNames.some((r) =>
      ["admin", "head", "supervisor", "secretary", "doctor", "instructor"].includes(r),
    )
  )
    throw forbidden("تكليف الدكاترة لطاقم القسم والدكتور صاحب الجدول فقط.");
  const data = scopeAssignmentData(await loadAssignmentData(), scope);
  const params = request.nextUrl.searchParams;
  const termId = params.get("term_id");
  if (params.get("format") === "csv") {
    const joined = joinAssignments(
      data.assignments,
      data.doctors,
      data.sections,
      data.courses,
      data.lectures,
    ).filter((j) => !termId || j.section?.term_id === termId);
    return new NextResponse(assignmentsCsv(joined), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="doctor-assignments.csv"',
      },
    });
  }
  const sectionId = params.get("section_id");
  if (sectionId) return successResponse(candidatesFor(data, sectionId));
  return successResponse({ ...assignmentOverview(data, termId), roles: scope.roleNames });
});

export const POST = withErrorHandler(async (request: NextRequest) => {
  let body: ProposeInput;
  try {
    body = (await request.json()) as ProposeInput;
  } catch {
    throw badRequest("جسم الطلب ليس JSON صالحًا.");
  }
  if (!body?.instructor_id || !body?.section_id)
    throw badRequest("الدكتور والشعبة مطلوبان لمقترح التكليف.");
  const client = getAdminClient();
  const data = await loadAssignmentData(client);
  const section = data.sections.find((s) => s.id === body.section_id);
  const course = section ? data.courses.find((c) => c.id === section.course_id) : undefined;
  const scope = await authorizeResource(request, "write", {
    operation: "create",
    module: "doctors",
    targetDepartmentIds: [course?.department_id],
  });
  const scoped = scopeAssignmentData(data, scope);
  if (!scoped.sections.some((s) => s.id === body.section_id))
    throw forbidden("الشعبة خارج نطاق قسمك.");
  // الترشيح والعبء يُحسبان على بيانات القسم كاملة لا المصفاة بالدور،
  // لكن الدكتور المقترح يجب أن يكون مرئيًا في النطاق أو بسبب تجاوز.
  const result = await proposeAssignment(client, data, scope.userId, body);
  return createdResponse(result, { message: "أُنشئ مقترح التكليف بانتظار اعتماد رئيس القسم." });
});

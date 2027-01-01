import { NextRequest } from "next/server";
import { authorizeResource, fetchActorPermissions } from "@/lib/api/authorize";
import { badRequest, forbidden } from "@/lib/errors/app-error";
import { successResponse, withErrorHandler } from "@/lib/errors/error-handler";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  decideAssignment,
  loadAssignmentData,
  scopeAssignmentData,
  type ProposeInput,
} from "@/lib/assignments/assignmentServer";

/**
 * /api/doctor-assignments/[id] — قرارات التكليف:
 * approve/reject لرئيس القسم أو مخوّل بصلاحية sections:approve أو
 * doctors:approve حية (فصل التنفيذ عن الاعتماد: مدير النظام وحده لا
 * يعتمد أكاديميًا)، وcancel/replace بسبب محفوظ إلزامي. الاعتماد
 * يثبّت التكليف ويخطر الدكتور فورًا في notifications.
 */
export const PATCH = withErrorHandler(
  async (request: NextRequest, context: { params: Promise<{ id: string }> }) => {
    const { id } = await context.params;
    let body: { action?: string; reason?: string; replacement?: ProposeInput };
    try {
      body = await request.json();
    } catch {
      throw badRequest("جسم الطلب ليس JSON صالحًا.");
    }
    const action = body.action;
    if (action !== "approve" && action !== "reject" && action !== "cancel" && action !== "replace")
      throw badRequest("الإجراء يجب أن يكون approve أو reject أو cancel أو replace.");

    const client = getAdminClient();
    const data = await loadAssignmentData(client);
    const existing = data.assignments.find((a) => a.id === id);
    const section = existing ? data.sections.find((s) => s.id === existing.section_id) : undefined;
    const course = section ? data.courses.find((c) => c.id === section.course_id) : undefined;

    const scope = await authorizeResource(request, "write", {
      operation: "edit",
      module: "doctors",
      targetDepartmentIds: [course?.department_id],
    });
    const scoped = scopeAssignmentData(data, scope);
    if (!scoped.assignments.some((a) => a.id === id)) throw forbidden("التكليف خارج نطاق قسمك.");

    let canApprove = scope.roleNames.includes("head");
    if (!canApprove) {
      try {
        const actor = await fetchActorPermissions(scope.userId);
        canApprove = [...actor.grantsByRole.values()].some(
          (grants) => grants.has("sections:approve") || grants.has("doctors:approve"),
        );
      } catch {
        canApprove = false;
      }
    }

    const result = await decideAssignment(
      client,
      data,
      { userId: scope.userId, roleNames: scope.roleNames, canApprove },
      id,
      action,
      body.reason ?? "",
      body.replacement,
    );
    const messages = {
      approve: result.notified
        ? "اعتُمد التكليف وأُخطر الدكتور فورًا."
        : "اعتُمد التكليف؛ تعذّر إخطار الدكتور داخليًا (لا حساب مرتبط أو فشل الإشعار).",
      reject: "رُفض مقترح التكليف وحُفظ السبب.",
      cancel: "أُلغي التكليف وحُفظ السبب وتحدّث العبء والاحتياج.",
      replace: "أُنشئ مقترح الاستبدال بانتظار الاعتماد؛ القديم مثبت حتى اعتماد الجديد.",
    } as const;
    return successResponse(result, { message: messages[action] });
  },
);

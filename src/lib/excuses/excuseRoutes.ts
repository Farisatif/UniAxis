/**
 * مسارات الأعذار — مستدعٍ حي لخدمة الأعذار المعتمدة (PR #92).
 *
 * البوابات بالترتيب، بنمط مسارات التقارير والقاعات:
 * 1) مصادقة: رمز Bearer حقيقي يُتحقق منه خادميًا
 *    (authorizeResource) — بلا جلسة 401.
 * 2) نطاق القسم: المراجع يرى أعذار قسمه فقط، والطالب
 *    أعذاره لنفسه فقط، ومدير النظام (النطاق العالمي)
 *    يتجاوز عزل القسم.
 * 3) التقديم عن طالب آخر مرفوض 403؛ والمراجعة يفرضها
 *    منطق الخدمة نفسه بنطاق قسم الطالب.
 *
 * بلا شاشات واجهات — نطاق المهمة يستثنيها صراحة.
 */
import type { NextRequest } from "next/server";
import { forbidden, notFound, validationError } from "@/lib/errors/app-error";
import { createdResponse, successResponse, withErrorHandler } from "@/lib/errors/error-handler";
import { authorizeResource, type Authorize } from "@/lib/api/authorize";
import type { ActorScope } from "@/lib/api/departmentIsolation";
import { createExcuseService, excuseService, type Excuse } from "./excuseService";
import { validateAttachment } from "./attachment";

type ExcuseService = ReturnType<typeof createExcuseService>;

export interface ExcuseRouteDeps {
  authorize?: Authorize;
  service?: () => ExcuseService;
}

const REVIEWER_ROLES = ["admin", "head", "supervisor", "doctor"] as const;

function isReviewer(scope: ActorScope): boolean {
  return scope.roleNames.some((r) => (REVIEWER_ROLES as readonly string[]).includes(r));
}

async function reviewerDepartmentIds(
  scope: ActorScope,
  service: ExcuseService,
  excuse: Excuse,
): Promise<string[]> {
  if (scope.global || excuse.studentId === scope.userId) {
    const dept = await service.getStudentDepartmentId(excuse.studentId);
    return dept ? [dept] : [];
  }
  return [...scope.departmentIds];
}

function depsOrDefault(deps: ExcuseRouteDeps = {}): Required<ExcuseRouteDeps> {
  return {
    authorize: deps.authorize ?? authorizeResource,
    service: deps.service ?? excuseService,
  };
}

/** GET /api/excuses — قائمة مراجعة بنطاق القسم، أو أعذار الطالب لنفسه. */
export function createExcusesListHandler(deps: ExcuseRouteDeps = {}) {
  const { authorize, service } = depsOrDefault(deps);
  return withErrorHandler(async (request: NextRequest) => {
    const scope = await authorize(request, "read");
    const svc = service();
    if (scope.global) return successResponse(await svc.listAllExcuses());
    if (!isReviewer(scope)) return successResponse(await svc.listOwnExcuses(scope.userId));
    return successResponse(await svc.listForReview([...scope.departmentIds]));
  });
}

/** POST /api/excuses — تقديم عذر (JSON أو multipart مع ملف المرفق). */
export function createExcuseSubmitHandler(deps: ExcuseRouteDeps = {}) {
  const { authorize, service } = depsOrDefault(deps);
  return withErrorHandler(async (request: NextRequest) => {
    const scope = await authorize(request, "read");
    const contentType = request.headers.get("content-type") ?? "";
    let body: Record<string, unknown> = {};
    let attachment:
      { fileName: string; mimeType: string; sizeBytes: number; data: Uint8Array } | undefined;
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      for (const key of [
        "studentId",
        "attendanceRecordId",
        "excuseType",
        "periodStart",
        "periodEnd",
        "reason",
        "attachmentRef",
      ]) {
        const value = form.get(key);
        if (typeof value === "string") body[key] = value;
      }
      const file = form.get("attachment");
      if (file instanceof File) {
        attachment = {
          fileName: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          data: new Uint8Array(await file.arrayBuffer()),
        };
        validateAttachment(attachment);
      }
    } else {
      const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      if (!parsed || typeof parsed !== "object") {
        throw validationError(
          [{ field: "body", code: "invalid", message: "جسم الطلب يجب أن يكون كائن JSON" }],
          "جسم الطلب غير صالح",
        );
      }
      body = parsed;
    }
    const studentId = String(body.studentId ?? "");
    if (!scope.global && studentId !== scope.userId) {
      throw forbidden("لا يُقدَّم عذر عن طالب آخر");
    }
    const excuse = await service().submitExcuse({
      studentId,
      attendanceRecordId: String(body.attendanceRecordId ?? ""),
      excuseType: String(body.excuseType ?? ""),
      periodStart: String(body.periodStart ?? ""),
      periodEnd: String(body.periodEnd ?? ""),
      reason: String(body.reason ?? ""),
      attachmentRef: String(body.attachmentRef ?? ""),
      attachment,
    });
    return createdResponse(excuse);
  });
}

/** POST /api/excuses/[id]/review — قرار مراجع بنطاق قسم الطالب. */
export function createExcuseReviewHandler(deps: ExcuseRouteDeps = {}) {
  const { authorize, service } = depsOrDefault(deps);
  return withErrorHandler(
    async (
      request: NextRequest,
      context: { params: Promise<Record<string, string | string[]>> },
    ) => {
      const scope = await authorize(request, "read");
      const { id } = await context.params;
      const excuseId = Array.isArray(id) ? id[0] : id;
      const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      const decision = body?.decision;
      if (decision !== "approved" && decision !== "rejected") {
        throw validationError(
          [
            {
              field: "decision",
              code: "invalid",
              message: "القرار يجب أن يكون approved أو rejected",
            },
          ],
          "قرار المراجعة غير صالح",
        );
      }
      const svc = service();
      const excuse = await svc.getExcuse(excuseId);
      if (!excuse) throw notFound("العذر غير موجود");
      const deptIds = await reviewerDepartmentIds(scope, svc, excuse);
      const reviewed = await svc.reviewExcuse(
        excuseId,
        scope.userId,
        deptIds,
        decision,
        String(body?.notes ?? ""),
      );
      return successResponse(reviewed);
    },
  );
}

/** GET /api/excuses/[id]/attachment — رابط عرض موقّع لمرفق العذر. */
export function createExcuseAttachmentHandler(deps: ExcuseRouteDeps = {}) {
  const { authorize, service } = depsOrDefault(deps);
  return withErrorHandler(
    async (
      request: NextRequest,
      context: { params: Promise<Record<string, string | string[]>> },
    ) => {
      const scope = await authorize(request, "read");
      const { id } = await context.params;
      const excuseId = Array.isArray(id) ? id[0] : id;
      const svc = service();
      const excuse = await svc.getExcuse(excuseId);
      if (!excuse) throw notFound("العذر غير موجود");
      const deptIds = await reviewerDepartmentIds(scope, svc, excuse);
      const url = await svc.getAttachmentViewUrl(excuseId, deptIds);
      return successResponse({ url });
    },
  );
}

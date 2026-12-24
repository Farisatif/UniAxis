import { NextRequest, NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/errors/error-handler";
import { validationError } from "@/lib/errors/app-error";
import { requireAdminActor } from "@/app/api/admin/users/_auth";
import { assignUserToDepartment, transferUserDepartment } from "@/services/user-department.service";

async function postHandler(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const actorId = await requireAdminActor(request);
  const { id: userId } = await context.params;
  const body = (await request.json()) as {
    departmentId?: string;
    academicLevel?: number;
  };

  if (!body.departmentId) {
    throw validationError([
      { field: "departmentId", code: "REQUIRED", message: "يرجى تحديد معرف القسم." },
    ]);
  }

  const result = await assignUserToDepartment({
    actorId,
    userId,
    departmentId: body.departmentId,
    academicLevel: body.academicLevel,
  });

  return NextResponse.json(result, { status: 200 });
}

async function patchHandler(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const actorId = await requireAdminActor(request);
  const { id: userId } = await context.params;
  const body = (await request.json()) as {
    fromDepartmentId?: string;
    toDepartmentId?: string;
    reason?: string;
    newAcademicLevel?: number;
  };

  if (!body.fromDepartmentId || !body.toDepartmentId) {
    throw validationError([
      {
        field: "departmentId",
        code: "REQUIRED",
        message: "يرجى تحديد معرف القسم السابق والجديد.",
      },
    ]);
  }

  const result = await transferUserDepartment({
    actorId,
    userId,
    fromDepartmentId: body.fromDepartmentId,
    toDepartmentId: body.toDepartmentId,
    reason: body.reason,
    newAcademicLevel: body.newAcademicLevel,
  });

  return NextResponse.json(result, { status: 200 });
}

export const POST = withErrorHandler(postHandler);
export const PATCH = withErrorHandler(patchHandler);

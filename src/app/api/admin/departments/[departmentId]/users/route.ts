import { NextRequest, NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/errors/error-handler";
import { requireAdminActor } from "@/app/api/admin/users/_auth";
import {
  assertDepartmentScope,
  listDepartmentUsersByRole,
} from "@/services/user-department.service";

async function getHandler(
  request: NextRequest,
  context: { params: Promise<{ departmentId: string }> },
): Promise<Response> {
  const actorId = await requireAdminActor(request);
  const { departmentId } = await context.params;

  await assertDepartmentScope({ actorId, targetDepartmentId: departmentId });
  const result = await listDepartmentUsersByRole({ departmentId });
  return NextResponse.json(result, { status: 200 });
}

export const GET = withErrorHandler(getHandler);

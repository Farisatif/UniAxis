import { NextRequest, NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/errors/error-handler";
import { validationError } from "@/lib/errors/app-error";
import { setUserStatus } from "@/services/user.service";
import { requireAdminActor } from "../../_auth";

async function statusHandler(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const actorId = await requireAdminActor(request);
  const { id } = await context.params;
  const body = (await request.json()) as Record<string, unknown>;
  const status = body.status;

  if (status !== "active" && status !== "disabled") {
    throw validationError([
      { field: "status", code: "INVALID", message: "الحالة يجب أن تكون active أو disabled." },
    ]);
  }

  const result = await setUserStatus({ actorId, userId: id, status });
  return NextResponse.json(result, { status: 200 });
}

export const PATCH = withErrorHandler(statusHandler);

import { NextRequest, NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/errors/error-handler";
import { resetUserPassword } from "@/services/user.service";
import { requireAdminActor } from "../../_auth";

async function resetHandler(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const actorId = await requireAdminActor(request);
  const { id } = await context.params;
  const body = (await request.json()) as Record<string, unknown>;

  const result = await resetUserPassword({
    actorId,
    userId: id,
    newPassword: typeof body.newPassword === "string" ? body.newPassword : "",
  });

  return NextResponse.json(result, { status: 200 });
}

export const POST = withErrorHandler(resetHandler);

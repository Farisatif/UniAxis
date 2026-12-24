import { NextRequest, NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/errors/error-handler";
import { updateUser } from "@/services/user.service";
import { requireAdminActor } from "../_auth";

async function patchHandler(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const actorId = await requireAdminActor(request);
  const { id } = await context.params;
  const body = (await request.json()) as Record<string, unknown>;

  const user = await updateUser({
    actorId,
    userId: id,
    fullName: typeof body.fullName === "string" ? body.fullName : undefined,
    email: typeof body.email === "string" ? body.email : undefined,
  });

  return NextResponse.json({ user }, { status: 200 });
}

export const PATCH = withErrorHandler(patchHandler);

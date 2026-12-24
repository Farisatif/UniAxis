import { NextRequest, NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/errors/error-handler";
import { createUser, listUsers, type UserStatus } from "@/services/user.service";
import { requireAdminActor } from "./_auth";

async function listHandler(request: NextRequest): Promise<Response> {
  await requireAdminActor(request);
  const sp = request.nextUrl.searchParams;
  const statusParam = sp.get("status");
  const status: UserStatus | undefined =
    statusParam === "active" || statusParam === "disabled" ? statusParam : undefined;
  const sortByParam = sp.get("sortBy");
  const sortBy =
    sortByParam === "email" ||
    sortByParam === "status" ||
    sortByParam === "full_name" ||
    sortByParam === "role"
      ? sortByParam
      : "full_name";
  const sortOrder = sp.get("sortOrder") === "desc" ? "desc" : "asc";

  const result = await listUsers({
    search: sp.get("search") ?? undefined,
    status,
    roleName: sp.get("role") ?? undefined,
    department: sp.get("department") ?? undefined,
    page: sp.get("page") ? Number(sp.get("page")) : undefined,
    limit: sp.get("limit") ? Number(sp.get("limit")) : undefined,
    sortBy,
    sortOrder,
  });

  return NextResponse.json(result, { status: 200 });
}

async function createHandler(request: NextRequest): Promise<Response> {
  const actorId = await requireAdminActor(request);
  const body = (await request.json()) as Record<string, unknown>;

  const user = await createUser({
    actorId,
    fullName: typeof body.fullName === "string" ? body.fullName : "",
    email: typeof body.email === "string" ? body.email : "",
    password: typeof body.password === "string" ? body.password : "",
    roleId: typeof body.roleId === "string" ? body.roleId : undefined,
  });

  return NextResponse.json({ user }, { status: 201 });
}

export const GET = withErrorHandler(listHandler);
export const POST = withErrorHandler(createHandler);

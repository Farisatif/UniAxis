import { NextRequest } from "next/server";
import { verifyAuthToken, isSessionValid } from "@/lib/auth/sessionStore";
import { getAdminClient } from "@/lib/supabase/admin";
import { accountDisabled, forbidden, unauthenticated } from "@/lib/errors/app-error";

const ADMIN_ROLES = new Set(["admin", "super_admin", "system_admin", "مدير النظام", "مدير"]);

export async function requireAdminActor(request: NextRequest): Promise<string> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";

  const verified = verifyAuthToken(token);
  if (!verified.valid || !verified.payload || !isSessionValid(verified.payload.sid, token)) {
    throw unauthenticated("غير مصرح: يرجى تسجيل الدخول أولاً.");
  }

  const userId = verified.payload.sub;
  const supabase = getAdminClient();

  const { data: user } = await supabase
    .from("users")
    .select("status")
    .eq("id", userId)
    .maybeSingle();

  if (!user || user.status !== "active") {
    throw accountDisabled("الحساب معطّل أو غير موجود.");
  }

  const { data: links } = await supabase
    .from("user_roles")
    .select("role_id")
    .eq("user_id", userId);

  const roleIds = (links ?? []).map((l) => l.role_id as string);
  if (roleIds.length === 0) {
    throw forbidden("صلاحية غير كافية: هذه العملية مخصصة لإدارة النظام.");
  }

  const { data: roles } = await supabase.from("roles").select("name").in("id", roleIds);
  const isAdmin = (roles ?? []).some((r) => {
    const name = String(r.name ?? "");
    return ADMIN_ROLES.has(name.toLowerCase()) || ADMIN_ROLES.has(name);
  });

  if (!isAdmin) {
    throw forbidden("صلاحية غير كافية: هذه العملية مخصصة لإدارة النظام.");
  }

  return userId;
}

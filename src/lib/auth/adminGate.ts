import { NextRequest } from "next/server";
import type { SessionFailureCode } from "./sessionService";
import { getSessionService } from "./supabaseSessionStore";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  accountDisabled,
  forbidden,
  serviceUnavailable,
  sessionExpired,
  unauthenticated,
} from "@/lib/errors/app-error";

/**
 * بوابة مدير النظام لمسارات الإدارة: جلسة صالحة في قاعدة البيانات ثم
 * دور admin عبر user_roles ← roles (نفس طريق مسار الدخول ولوحة
 * السكرتارية). الرفض مغلق: تعذّر التحقق من الدور 503، وغياب الدور 403.
 * يعيد معرّف مدير النظام المنفّذ.
 */

function extractBearerToken(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

function throwForFailure(code: SessionFailureCode): never {
  if (code === "SESSION_EXPIRED") {
    throw sessionExpired();
  }
  if (code === "ACCOUNT_DISABLED") {
    throw accountDisabled();
  }
  throw unauthenticated();
}

export function isSystemAdminRole(roleNames: string[]): boolean {
  return roleNames.some(
    (name) => /^admin$/i.test(name.trim()) || /مدير النظام/.test(name),
  );
}

export async function requireSystemAdmin(request: NextRequest): Promise<string> {
  const token = extractBearerToken(request);
  if (!token) {
    throw unauthenticated();
  }
  const validation = await getSessionService().validateToken(token);
  if (!validation.ok) {
    throwForFailure(validation.code);
  }

  let roleNames: string[] = [];
  try {
    const supabase = getAdminClient();
    const links = await supabase.from("user_roles").select("role_id").eq("user_id", validation.userId);
    if (links.error) throw links.error;
    const roleIds = ((links.data ?? []) as Array<{ role_id: unknown }>)
      .map((row) => row.role_id)
      .filter((value): value is string => typeof value === "string");
    if (roleIds.length > 0) {
      const roles = await supabase.from("roles").select("name").in("id", roleIds);
      if (roles.error) throw roles.error;
      roleNames = ((roles.data ?? []) as Array<{ name: unknown }>)
        .map((row) => row.name)
        .filter((value): value is string => typeof value === "string");
    }
  } catch {
    throw serviceUnavailable("تعذّر التحقق من الدور — قاعدة البيانات غير متاحة.");
  }

  if (!isSystemAdminRole(roleNames)) {
    throw forbidden("هذه العملية لمدير النظام فقط.");
  }
  return validation.userId;
}

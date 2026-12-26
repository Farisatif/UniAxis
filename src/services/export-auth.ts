/**
 * بوابة مصادقة مسارات التصدير والقوالب — نفس نمط شاشة الدكاترة
 * (src/lib/doctors/server.ts): رمز Bearer حقيقي يُتحقق منه خادميًا،
 * وأدوار عبر user_roles ← roles، ونطاق قسم عبر user_departments.
 * الرفض مغلق في كل خطوة: رمز غائب/غير صالح/ملغي 401؛ تعذّر التحقق
 * من الدور أو دور غير مخوّل 403 قبل أي بيانات. أدوار التصدير هي
 * أدوار إدارة القوائم نفسها: مدير النظام ورئيس القسم والمشرف
 * (السكرتارية) — الطالب والدكتور لا يصدّران قوائم.
 */

import { NextRequest, NextResponse } from "next/server";
import { isTokenRevoked, verifyAuthToken } from "@/lib/auth/sessionStore";
import {
  isAdminRole,
  resolveScope,
  roleMayAccessDoctors,
  type DepartmentScope,
} from "@/lib/doctors/screen";
import { getAdminClient } from "@/lib/supabase/admin";

export interface ExportActor {
  userId: string;
  roleNames: string[];
  isAdmin: boolean;
  scope: DepartmentScope;
}

export type ExportActorResult =
  { ok: true; actor: ExportActor } | { ok: false; response: NextResponse };

type Row = Record<string, unknown>;

function errorJson(status: number, message: string): NextResponse {
  return NextResponse.json({ success: false, message }, { status });
}

function extractBearerToken(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

export async function authenticateExportActor(request: NextRequest): Promise<ExportActorResult> {
  const token = extractBearerToken(request);
  if (!token) {
    return { ok: false, response: errorJson(401, "غير مصرح بالوصول") };
  }
  const verified = verifyAuthToken(token);
  if (!verified.valid || !verified.payload || isTokenRevoked(token)) {
    return { ok: false, response: errorJson(401, "غير مصرح بالوصول") };
  }
  const userId = verified.payload.sub;

  let supabase: ReturnType<typeof getAdminClient>;
  try {
    supabase = getAdminClient();
  } catch {
    return {
      ok: false,
      response: errorJson(403, "تعذّر التحقق من الدور — قاعدة البيانات غير متاحة"),
    };
  }

  let roleNames: string[] = [];
  let departmentIds: string[] = [];
  try {
    const links = await supabase.from("user_roles").select("*").eq("user_id", userId);
    if (links.error) throw links.error;
    const roleIds = ((links.data ?? []) as Row[])
      .map((row) => row.role_id)
      .filter((value): value is string => typeof value === "string");
    if (roleIds.length > 0) {
      const roles = await supabase.from("roles").select("*").in("id", roleIds);
      if (roles.error) throw roles.error;
      roleNames = ((roles.data ?? []) as Row[])
        .map((row) => row.name)
        .filter((value): value is string => typeof value === "string");
    }
    const memberships = await supabase
      .from("user_departments")
      .select("department_id")
      .eq("user_id", userId);
    if (memberships.error) throw memberships.error;
    departmentIds = ((memberships.data ?? []) as Row[])
      .map((row) => row.department_id)
      .filter((value): value is string => typeof value === "string");
  } catch {
    return { ok: false, response: errorJson(403, "تعذّر التحقق من الدور") };
  }

  // بوابة الأدوار نفسها المعتمدة لإدارة القوائم (دكاترة/طلاب).
  if (!roleMayAccessDoctors(roleNames)) {
    return {
      ok: false,
      response: errorJson(403, "تصدير القوائم لمدير النظام ورئيس القسم والمشرف فقط"),
    };
  }

  return {
    ok: true,
    actor: {
      userId,
      roleNames,
      isAdmin: isAdminRole(roleNames),
      scope: resolveScope(roleNames, departmentIds),
    },
  };
}

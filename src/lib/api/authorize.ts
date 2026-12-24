/**
 * بوابة مصادقة نقاط الواجهة البرمجية — مهمة «إنشاء API Endpoints».
 *
 * نفس نمط لوحة السكرتارية (src/app/api/secretary/dashboard/route.ts):
 * رمز Bearer حقيقي يُتحقق منه خادميًا (verifyAuthToken + قائمة الإلغاء)،
 * وأدوار المستخدم عبر user_roles ← roles بعميل service_role.
 * - القراءة: أي مستخدم مسجل دخوله.
 * - الكتابة (إنشاء/تعديل/حذف): admin/head/supervisor فقط، والرفض مغلق
 *   (403) عند غياب الدور أو تعذر التحقق منه.
 * محرك الصلاحيات الدقيق مهمة مستقلة؛ هذه بوابة دور خشنة موثقة كدين
 * ربط حتى يصل المحرك (انظر ملف أدلة المهمة).
 */
import type { NextRequest } from "next/server";
import { isTokenRevoked, verifyAuthToken } from "@/lib/auth/sessionStore";
import { forbidden, unauthenticated } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export const WRITE_ROLES = ["admin", "head", "supervisor"] as const;

function extractBearerToken(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

/** معرّف المستخدم المسجل أو رمي 401 بالغلاف الموحد. */
export function requireUserId(request: NextRequest): string {
  const token = extractBearerToken(request);
  if (!token) throw unauthenticated();
  const verified = verifyAuthToken(token);
  if (!verified.valid || !verified.payload || isTokenRevoked(token)) {
    throw unauthenticated();
  }
  return verified.payload.sub;
}

type Row = Record<string, unknown>;

/** أدوار المستخدم من قاعدة البيانات — فشل التحقق رفض مغلق. */
export async function fetchRoleNames(userId: string): Promise<string[]> {
  const supabase = getAdminClient();
  const links = await supabase.from("user_roles").select("*").eq("user_id", userId);
  if (links.error) throw links.error;
  const roleIds = ((links.data ?? []) as Row[])
    .map((row) => row.role_id)
    .filter((value): value is string => typeof value === "string");
  if (roleIds.length === 0) return [];
  const roles = await supabase.from("roles").select("*").in("id", roleIds);
  if (roles.error) throw roles.error;
  return ((roles.data ?? []) as Row[])
    .map((row) => row.name)
    .filter((value): value is string => typeof value === "string");
}

export type Authorize = (request: NextRequest, action: "read" | "write") => Promise<void>;

/** المخوِّل الافتراضي لمسارات الموارد الحية. */
export const authorizeResource: Authorize = async (request, action) => {
  const userId = requireUserId(request);
  if (action === "read") return;
  let roleNames: string[];
  try {
    roleNames = await fetchRoleNames(userId);
  } catch {
    throw forbidden("تعذّر التحقق من الدور.");
  }
  if (!roleNames.some((role) => (WRITE_ROLES as readonly string[]).includes(role))) {
    throw forbidden("الإنشاء والتعديل والحذف لمدير النظام ورئيس القسم والمشرف فقط.");
  }
};

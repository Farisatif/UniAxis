/**
 * بوابة مصادقة وصلاحية نقاط الواجهة البرمجية.
 *
 * - المصادقة: رمز Bearer حقيقي يُتحقق منه خادميًا (verifyAuthToken +
 *   قائمة الإلغاء) — نفس نمط لوحة السكرتارية.
 * - القراءة: أي مستخدم مسجل دخوله، مقيدة بنطاق قسمه على مستوى
 *   السجل (departmentIsolation.ts — مهمة «منع الوصول بين الأقسام»).
 * - الكتابة على مورد معروف الوحدة (إنشاء/تعديل/حذف): إنفاذ فعلي
 *   لحارس العمليات (src/lib/permissions/operationGuard.mjs — مهمة
 *   «التحقق من صلاحية العمليات») قبل تنفيذ العملية: صلاحية الدور
 *   (وحدة × إجراء) من المنح الحية في قاعدة البيانات
 *   (role_permissions ← permissions، نموذج
 *   supabase/09_permissions_model.sql) + نطاق القسم
 *   (user_departments). الرفض مغلق 403 عند غياب الصلاحية أو تعذر
 *   التحقق منها، ولا تُنفَّذ العملية أصلًا.
 * - «الأقسام» ليست وحدة في كتالوج الصلاحيات المعتمد (12 وحدة)،
 *   فكتابتها لمدير النظام (النطاق العالمي) فقط.
 * - كتابة بلا سياق عملية (مسارات قديمة): بوابة الأدوار الخشنة
 *   admin/head/supervisor كما كانت، رفض مغلق.
 */
import type { NextRequest } from "next/server";
import { isTokenRevoked, verifyAuthToken } from "@/lib/auth/sessionStore";
import { forbidden, unauthenticated } from "@/lib/errors/app-error";
import { createOperationGuard } from "@/lib/permissions/operationGuard.mjs";
import { getAdminClient } from "@/lib/supabase/admin";
import { scopeFromActor, type ActorScope } from "./departmentIsolation";

export const WRITE_ROLES = ["admin", "head", "supervisor"] as const;

export type GuardedOperation = "create" | "edit" | "delete";

export interface OperationContext {
  operation: GuardedOperation;
  /** وحدة الكتالوج (users/students/courses/sections…) أو null للأقسام. */
  module: string | null;
  /** أقسام البيانات المستهدفة إن عُرفت (من الجسم أو الصف القائم). */
  targetDepartmentIds?: readonly (string | null | undefined)[];
}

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

const stringValues = (rows: Row[], key: string): string[] =>
  rows.map((row) => row[key]).filter((value): value is string => typeof value === "string");

/** أدوار المستخدم من قاعدة البيانات — فشل التحقق رفض مغلق. */
export async function fetchRoleNames(userId: string): Promise<string[]> {
  const supabase = getAdminClient();
  const links = await supabase.from("user_roles").select("*").eq("user_id", userId);
  if (links.error) throw links.error;
  const roleIds = stringValues((links.data ?? []) as Row[], "role_id");
  if (roleIds.length === 0) return [];
  const roles = await supabase.from("roles").select("*").in("id", roleIds);
  if (roles.error) throw roles.error;
  return stringValues((roles.data ?? []) as Row[], "name");
}

export interface ActorPermissions {
  roleNames: string[];
  departmentIds: string[];
  /** منح حية لكل دور: اسم الدور ← مجموعة «module:action». */
  grantsByRole: Map<string, Set<string>>;
}

/**
 * أدوار المستخدم وأقسامه ومنحه الحية من قاعدة البيانات
 * (user_roles/roles/user_departments/role_permissions/permissions).
 * أي خطأ يُرمى ليتحول إلى رفض مغلق عند المستدعي.
 */
export async function fetchActorPermissions(userId: string): Promise<ActorPermissions> {
  const supabase = getAdminClient();
  const [roleLinks, departmentLinks] = await Promise.all([
    supabase.from("user_roles").select("role_id").eq("user_id", userId),
    supabase.from("user_departments").select("department_id").eq("user_id", userId),
  ]);
  if (roleLinks.error) throw roleLinks.error;
  if (departmentLinks.error) throw departmentLinks.error;
  const roleIds = stringValues((roleLinks.data ?? []) as Row[], "role_id");
  const departmentIds = stringValues((departmentLinks.data ?? []) as Row[], "department_id");
  const grantsByRole = new Map<string, Set<string>>();
  if (roleIds.length === 0) return { roleNames: [], departmentIds, grantsByRole };

  const [roles, rolePermissions] = await Promise.all([
    supabase.from("roles").select("id,name").in("id", roleIds),
    supabase.from("role_permissions").select("role_id,permission_id").in("role_id", roleIds),
  ]);
  if (roles.error) throw roles.error;
  if (rolePermissions.error) throw rolePermissions.error;
  const roleNameById = new Map<string, string>();
  for (const row of (roles.data ?? []) as Row[]) {
    if (typeof row.id === "string" && typeof row.name === "string") {
      roleNameById.set(row.id, row.name);
      grantsByRole.set(row.name, new Set());
    }
  }
  const permissionIds = stringValues((rolePermissions.data ?? []) as Row[], "permission_id");
  if (permissionIds.length > 0) {
    const permissions = await supabase
      .from("permissions")
      .select("id,module,action")
      .in("id", permissionIds);
    if (permissions.error) throw permissions.error;
    const codeById = new Map<string, string>();
    for (const row of (permissions.data ?? []) as Row[]) {
      if (
        typeof row.id === "string" &&
        typeof row.module === "string" &&
        typeof row.action === "string"
      ) {
        codeById.set(row.id, `${row.module}:${row.action}`);
      }
    }
    for (const row of (rolePermissions.data ?? []) as Row[]) {
      const roleName = typeof row.role_id === "string" ? roleNameById.get(row.role_id) : undefined;
      const code =
        typeof row.permission_id === "string" ? codeById.get(row.permission_id) : undefined;
      if (roleName && code) grantsByRole.get(roleName)?.add(code);
    }
  }
  return { roleNames: [...grantsByRole.keys()], departmentIds, grantsByRole };
}

export interface OperationVerdict {
  allowed: boolean;
  reason: string | null;
  message: string;
}

/**
 * تقييم عملية كتابة واحدة بحارس العمليات فوق المنح الحية.
 * يُسمح إن اجتاز أي دور من أدوار المستخدم الفحص كاملًا
 * (صلاحية + نطاق قسم) لكل قسم مستهدف معروف.
 */
export function evaluateOperation(
  actor: ActorPermissions,
  userId: string,
  context: OperationContext,
): OperationVerdict {
  if (context.module === null) {
    // الأقسام خارج كتالوج الوحدات: كتابتها للنطاق العالمي (admin) فقط.
    return actor.roleNames.includes("admin")
      ? { allowed: true, reason: null, message: "مسموح" }
      : {
          allowed: false,
          reason: "no_permission",
          message: "إنشاء الأقسام وتعديلها وحذفها لمدير النظام فقط.",
        };
  }
  const guard = createOperationGuard({
    has: (role: string, moduleName: string, operation: string) =>
      actor.grantsByRole.get(role)?.has(`${moduleName}:${operation}`) ?? false,
  });
  const targets = (context.targetDepartmentIds ?? []).filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
  let lastVerdict: OperationVerdict = {
    allowed: false,
    reason: "no_permission",
    message: "الدور لا يملك صلاحية هذه العملية على هذه الوحدة",
  };
  for (const role of actor.roleNames) {
    // قسم المستخدم للحارس: القسم المستهدف إن كان عضوًا فيه، وإلا أول
    // أقسامه — فيرفض الحارس بيانات قسم آخر، ويرفض بلا قسم أصلًا.
    const departmentId =
      targets.find((target) => actor.departmentIds.includes(target)) ??
      actor.departmentIds[0] ??
      null;
    const checks = (targets.length > 0 ? targets : [null]).map(
      (targetDepartmentId) =>
        guard.check({
          user: { id: userId, role, departmentId },
          operation: context.operation,
          module: context.module,
          target: { departmentId: targetDepartmentId },
        }) as OperationVerdict,
    );
    if (checks.every((verdict) => verdict.allowed)) {
      return { allowed: true, reason: null, message: "مسموح" };
    }
    lastVerdict = checks.find((verdict) => !verdict.allowed) ?? lastVerdict;
  }
  return lastVerdict;
}

/**
 * المخوِّل يعيد نطاق أقسام المنفّذ الحي مع كل استدعاء — القراءة
 * أيضًا، لأن عزل الأقسام على مستوى السجل (departmentIsolation.ts)
 * يفحص الجلب والقوائم بنطاق user_departments نفسه، لا الكتابة فقط.
 * تعذّر جلب النطاق رفض مغلق 403 في القراءة والكتابة معًا.
 */
export type Authorize = (
  request: NextRequest,
  action: "read" | "write",
  operation?: OperationContext,
) => Promise<ActorScope>;

/** المخوِّل الافتراضي لمسارات الموارد الحية. */
export const authorizeResource: Authorize = async (request, action, operation) => {
  const userId = requireUserId(request);
  let actor: ActorPermissions;
  try {
    actor = await fetchActorPermissions(userId);
  } catch {
    throw forbidden(
      action === "read" ? "تعذّر التحقق من نطاق القسم." : "تعذّر التحقق من صلاحية العملية.",
    );
  }
  const scope = scopeFromActor(userId, actor.roleNames, actor.departmentIds);
  if (action === "read") return scope;
  if (!operation) {
    if (!actor.roleNames.some((role) => (WRITE_ROLES as readonly string[]).includes(role))) {
      throw forbidden("الإنشاء والتعديل والحذف لمدير النظام ورئيس القسم والمشرف فقط.");
    }
    return scope;
  }
  const verdict = evaluateOperation(actor, userId, operation);
  if (!verdict.allowed) {
    throw forbidden(
      `${verdict.message} (${operation.module ?? "departments"}:${operation.operation} — ${verdict.reason}).`,
    );
  }
  return scope;
};

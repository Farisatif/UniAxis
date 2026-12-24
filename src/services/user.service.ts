import crypto from "crypto";
import { getAdminClient } from "@/lib/supabase/admin";
import { hashPassword } from "@/lib/auth/password";
import { revokeAllUserSessions } from "@/lib/auth/sessionStore";
import { normalizeEmail } from "@/lib/auth/rateLimit";
import {
  conflict,
  internalError,
  notFound,
  validationError,
  type ValidationDetail,
  type AppError,
} from "@/lib/errors/app-error";

export type UserStatus = "active" | "disabled";

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  status: UserStatus;
  roles: Array<{ id: string; name: string }>;
  departments: Array<{ id: string; name: string }>;
}

export interface CreateUserInput {
  actorId: string;
  fullName: string;
  email: string;
  password: string;
  roleId?: string;
}

export interface UpdateUserInput {
  actorId: string;
  userId: string;
  fullName?: string;
  email?: string;
}

export interface ListUsersQuery {
  search?: string;
  status?: UserStatus;
  roleName?: string;
  department?: string;
  page?: number;
  limit?: number;
  sortBy?: "full_name" | "email" | "status" | "role";
  sortOrder?: "asc" | "desc";
}

interface RawUserRow {
  id: string;
  email: string;
  full_name: string | null;
  status: string | null;
}

const ADMIN_ROLE_NAMES = new Set(["admin", "super_admin", "system_admin", "مدير النظام", "مدير"]);

function conflictError(message: string): AppError {
  return conflict(message);
}

function notFoundError(message = "المستخدم غير موجود."): AppError {
  return notFound(message);
}

function sanitizeSearchTerm(raw: string): string {
  return raw.trim().replace(/[(),]/g, "").replace(/[%_]/g, "\\$&");
}

async function resolveUserIdsByRole(roleName: string): Promise<string[] | null> {
  const target = roleName.trim().toLowerCase();
  if (!target) return null;
  const supabase = getAdminClient();
  const { data: roles, error: rolesErr } = await supabase.from("roles").select("id, name");
  if (rolesErr) throw internalError(undefined, rolesErr);

  const matchedRoleIds = (roles ?? [])
    .filter((r) => String(r.name).toLowerCase() === target)
    .map((r) => r.id as string);
  if (matchedRoleIds.length === 0) return [];

  const { data: links, error: linksErr } = await supabase
    .from("user_roles")
    .select("user_id")
    .in("role_id", matchedRoleIds);
  if (linksErr) throw internalError(undefined, linksErr);

  return Array.from(new Set((links ?? []).map((l) => l.user_id as string)));
}

async function resolveUserIdsByDepartment(department: string): Promise<string[] | null> {
  const target = department.trim().toLowerCase();
  if (!target) return null;
  const supabase = getAdminClient();
  const { data: depts, error: deptsErr } = await supabase
    .from("academic_departments")
    .select("id, name");
  if (deptsErr) throw internalError(undefined, deptsErr);

  const matchedDeptIds = (depts ?? [])
    .filter((d) => String(d.id) === department.trim() || String(d.name).toLowerCase() === target)
    .map((d) => d.id as string);
  if (matchedDeptIds.length === 0) return [];

  const { data: links, error: linksErr } = await supabase
    .from("user_departments")
    .select("user_id")
    .in("department_id", matchedDeptIds);
  if (linksErr) throw internalError(undefined, linksErr);

  return Array.from(new Set((links ?? []).map((l) => l.user_id as string)));
}

async function logUserAudit(params: {
  actorId: string;
  targetUserId: string;
  action:
    "USER_CREATED" | "USER_UPDATED" | "USER_PASSWORD_RESET" | "USER_DISABLED" | "USER_ACTIVATED";
  result?: "SUCCESS" | "FAILED";
}): Promise<void> {
  const supabase = getAdminClient();
  const { error } = await supabase.from("audit_logs").insert({
    id: crypto.randomUUID(),
    actor_id: params.actorId,
    action: params.action,
    entity_type: "user",
    entity_id: params.targetUserId,
    occurred_at: new Date().toISOString(),
    result: params.result ?? "SUCCESS",
  });
  if (error) {
    throw internalError(undefined, error);
  }
}

async function hydrateUserRelations(users: RawUserRow[]): Promise<PublicUser[]> {
  if (users.length === 0) return [];
  const supabase = getAdminClient();
  const userIds = users.map((u) => u.id);

  const { data: roleLinks } = await supabase
    .from("user_roles")
    .select("user_id, role_id")
    .in("user_id", userIds);

  const roleIds = Array.from(new Set((roleLinks ?? []).map((l) => l.role_id as string)));
  const roleMap = new Map<string, string>();
  if (roleIds.length > 0) {
    const { data: roles } = await supabase.from("roles").select("id, name").in("id", roleIds);
    for (const r of roles ?? []) {
      roleMap.set(r.id as string, r.name as string);
    }
  }

  const { data: deptLinks } = await supabase
    .from("user_departments")
    .select("user_id, department_id")
    .in("user_id", userIds);

  const deptIds = Array.from(new Set((deptLinks ?? []).map((l) => l.department_id as string)));
  const deptMap = new Map<string, string>();
  if (deptIds.length > 0) {
    const { data: depts } = await supabase
      .from("academic_departments")
      .select("id, name")
      .in("id", deptIds);
    for (const d of depts ?? []) {
      deptMap.set(d.id as string, d.name as string);
    }
  }

  return users.map((u) => {
    const userRoles = (roleLinks ?? [])
      .filter((l) => l.user_id === u.id)
      .map((l) => ({ id: l.role_id as string, name: roleMap.get(l.role_id as string) ?? "" }))
      .filter((r) => r.name);

    const userDepts = (deptLinks ?? [])
      .filter((l) => l.user_id === u.id)
      .map((l) => ({
        id: l.department_id as string,
        name: deptMap.get(l.department_id as string) ?? "",
      }))
      .filter((d) => d.name);

    return {
      id: u.id,
      email: u.email,
      fullName: u.full_name ?? "",
      status: (u.status === "active" ? "active" : "disabled") as UserStatus,
      roles: userRoles,
      departments: userDepts,
    };
  });
}

async function isLastActiveAdmin(userId: string): Promise<boolean> {
  const supabase = getAdminClient();
  const { data: roles, error: rolesErr } = await supabase.from("roles").select("id, name");
  if (rolesErr) throw internalError(undefined, rolesErr);

  const adminRoleIds = (roles ?? [])
    .filter(
      (r) =>
        ADMIN_ROLE_NAMES.has(String(r.name).toLowerCase()) || ADMIN_ROLE_NAMES.has(String(r.name)),
    )
    .map((r) => r.id as string);

  if (adminRoleIds.length === 0) return false;

  const { data: adminLinks, error: linksErr } = await supabase
    .from("user_roles")
    .select("user_id")
    .in("role_id", adminRoleIds);
  if (linksErr) throw internalError(undefined, linksErr);

  const adminUserIds = Array.from(new Set((adminLinks ?? []).map((l) => l.user_id as string)));
  if (!adminUserIds.includes(userId)) return false;

  const { data: activeAdmins, error: usersErr } = await supabase
    .from("users")
    .select("id")
    .in("id", adminUserIds)
    .eq("status", "active");
  if (usersErr) throw internalError(undefined, usersErr);

  return (activeAdmins ?? []).length <= 1;
}

export async function createUser(input: CreateUserInput): Promise<PublicUser> {
  const email = normalizeEmail(input.email);
  const fullName = input.fullName.trim();
  const details: ValidationDetail[] = [];

  if (!fullName) {
    details.push({ field: "fullName", code: "REQUIRED", message: "الاسم الكامل مطلوب." });
  }
  if (!email) {
    details.push({ field: "email", code: "REQUIRED", message: "البريد الجامعي مطلوب." });
  }
  if (!input.password || input.password.length < 8) {
    details.push({
      field: "password",
      code: "INVALID",
      message: "كلمة المرور مطلوبة ويجب ألا تقل عن 8 أحرف.",
    });
  }
  if (details.length > 0) throw validationError(details);

  const supabase = getAdminClient();

  const { data: existing, error: existErr } = await supabase
    .from("users")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (existErr) throw internalError(undefined, existErr);
  if (existing) {
    throw conflictError("البريد الجامعي مسجّل مسبقاً لحساب آخر.");
  }

  const passwordHash = await hashPassword(input.password);
  const newId = crypto.randomUUID();

  const { data: created, error: createErr } = await supabase
    .from("users")
    .insert({
      id: newId,
      email,
      full_name: fullName,
      password_hash: passwordHash,
      status: "active",
    })
    .select("id, email, full_name, status")
    .single();
  if (createErr) throw internalError(undefined, createErr);

  if (input.roleId) {
    const { error: roleErr } = await supabase.from("user_roles").insert({
      user_id: newId,
      role_id: input.roleId,
    });
    if (roleErr) throw internalError(undefined, roleErr);
  }

  await logUserAudit({
    actorId: input.actorId,
    targetUserId: newId,
    action: "USER_CREATED",
  });

  const [hydrated] = await hydrateUserRelations([created as RawUserRow]);
  return hydrated;
}

export async function updateUser(input: UpdateUserInput): Promise<PublicUser> {
  const supabase = getAdminClient();
  const { data: current, error: fetchErr } = await supabase
    .from("users")
    .select("id, email, full_name, status")
    .eq("id", input.userId)
    .maybeSingle();
  if (fetchErr) throw internalError(undefined, fetchErr);
  if (!current) throw notFoundError();

  const patch: Record<string, string> = {};
  if (typeof input.fullName === "string") {
    const trimmed = input.fullName.trim();
    if (!trimmed) {
      throw validationError([
        { field: "fullName", code: "REQUIRED", message: "الاسم الكامل لا يمكن أن يكون فارغاً." },
      ]);
    }
    patch.full_name = trimmed;
  }

  if (typeof input.email === "string") {
    const email = normalizeEmail(input.email);
    if (email !== current.email) {
      const { data: dup } = await supabase
        .from("users")
        .select("id")
        .eq("email", email)
        .neq("id", input.userId)
        .maybeSingle();
      if (dup) {
        throw conflictError("البريد الجامعي مستخدم بالفعل من حساب آخر.");
      }
      patch.email = email;
    }
  }

  if (Object.keys(patch).length === 0) {
    const [hydrated] = await hydrateUserRelations([current as RawUserRow]);
    return hydrated;
  }

  const { data: updated, error: updateErr } = await supabase
    .from("users")
    .update(patch)
    .eq("id", input.userId)
    .select("id, email, full_name, status")
    .single();
  if (updateErr) throw internalError(undefined, updateErr);

  await logUserAudit({
    actorId: input.actorId,
    targetUserId: input.userId,
    action: "USER_UPDATED",
  });

  const [hydrated] = await hydrateUserRelations([updated as RawUserRow]);
  return hydrated;
}

export async function resetUserPassword(params: {
  actorId: string;
  userId: string;
  newPassword: string;
}): Promise<{ revokedSessions: number }> {
  if (!params.newPassword || params.newPassword.length < 8) {
    throw validationError([
      {
        field: "newPassword",
        code: "INVALID",
        message: "كلمة المرور الجديدة يجب ألا تقل عن 8 أحرف.",
      },
    ]);
  }

  const supabase = getAdminClient();
  const { data: exists } = await supabase
    .from("users")
    .select("id")
    .eq("id", params.userId)
    .maybeSingle();
  if (!exists) throw notFoundError();

  const passwordHash = await hashPassword(params.newPassword);
  const { error } = await supabase
    .from("users")
    .update({ password_hash: passwordHash })
    .eq("id", params.userId);
  if (error) throw internalError(undefined, error);

  const revokedSessions = revokeAllUserSessions(params.userId);
  await logUserAudit({
    actorId: params.actorId,
    targetUserId: params.userId,
    action: "USER_PASSWORD_RESET",
  });

  return { revokedSessions };
}

export async function setUserStatus(params: {
  actorId: string;
  userId: string;
  status: UserStatus;
}): Promise<{ user: PublicUser; revokedSessions: number }> {
  const supabase = getAdminClient();
  const { data: current, error: fetchErr } = await supabase
    .from("users")
    .select("id, email, full_name, status")
    .eq("id", params.userId)
    .maybeSingle();
  if (fetchErr) throw internalError(undefined, fetchErr);
  if (!current) throw notFoundError();

  if (params.status === "disabled" && current.status === "active") {
    const protectedAdmin = await isLastActiveAdmin(params.userId);
    if (protectedAdmin) {
      throw conflictError("لا يمكن تعطيل آخر مدير نظام فعّال حتى لا يُقفل النظام.");
    }
  }

  const { data: updated, error: updateErr } = await supabase
    .from("users")
    .update({ status: params.status })
    .eq("id", params.userId)
    .select("id, email, full_name, status")
    .single();
  if (updateErr) throw internalError(undefined, updateErr);

  const revokedSessions = params.status === "disabled" ? revokeAllUserSessions(params.userId) : 0;

  await logUserAudit({
    actorId: params.actorId,
    targetUserId: params.userId,
    action: params.status === "disabled" ? "USER_DISABLED" : "USER_ACTIVATED",
  });

  const [hydrated] = await hydrateUserRelations([updated as RawUserRow]);
  return { user: hydrated, revokedSessions };
}

export async function listUsers(query: ListUsersQuery): Promise<{
  items: PublicUser[];
  total: number;
  page: number;
  limit: number;
}> {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const from = (page - 1) * limit;
  const to = from + limit - 1;
  const sortBy = query.sortBy ?? "full_name";
  const ascending = (query.sortOrder ?? "asc") === "asc";

  const supabase = getAdminClient();

  let allowedIds: string[] | null = null;

  if (query.roleName && query.roleName.trim()) {
    const roleUserIds = await resolveUserIdsByRole(query.roleName);
    if (roleUserIds !== null) {
      if (roleUserIds.length === 0) {
        return { items: [], total: 0, page, limit };
      }
      allowedIds = roleUserIds;
    }
  }

  if (query.department && query.department.trim()) {
    const deptUserIds = await resolveUserIdsByDepartment(query.department);
    if (deptUserIds !== null) {
      if (deptUserIds.length === 0) {
        return { items: [], total: 0, page, limit };
      }
      if (allowedIds === null) {
        allowedIds = deptUserIds;
      } else {
        const deptSet = new Set(deptUserIds);
        allowedIds = allowedIds.filter((id) => deptSet.has(id));
        if (allowedIds.length === 0) {
          return { items: [], total: 0, page, limit };
        }
      }
    }
  }

  let req = supabase.from("users").select("id, email, full_name, status", { count: "exact" });

  if (allowedIds !== null) {
    req = req.in("id", allowedIds);
  }
  if (query.status) {
    req = req.eq("status", query.status);
  }
  if (query.search && query.search.trim()) {
    const term = sanitizeSearchTerm(query.search);
    if (term) {
      req = req.or(`full_name.ilike.%${term}%,email.ilike.%${term}%`);
    }
  }

  if (sortBy === "role") {
    const { data, count, error } = await req;
    if (error) throw internalError(undefined, error);

    const hydrated = await hydrateUserRelations((data ?? []) as RawUserRow[]);
    hydrated.sort((a, b) => {
      const ra = (a.roles[0]?.name ?? "").toLowerCase();
      const rb = (b.roles[0]?.name ?? "").toLowerCase();
      const cmp = ra.localeCompare(rb);
      return ascending ? cmp : -cmp;
    });

    const total = count ?? hydrated.length;
    return {
      items: hydrated.slice(from, to + 1),
      total,
      page,
      limit,
    };
  }

  req = req.order(sortBy, { ascending }).range(from, to);

  const { data, count, error } = await req;
  if (error) throw internalError(undefined, error);

  const items = await hydrateUserRelations((data ?? []) as RawUserRow[]);
  return {
    items,
    total: count ?? items.length,
    page,
    limit,
  };
}

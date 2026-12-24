import crypto from "crypto";
import { getAdminClient } from "@/lib/supabase/admin";
import { internalError, validationError } from "@/lib/errors/app-error";

export const GLOBAL_ADMIN_ROLES = new Set(["admin", "super_admin", "system_admin", "مدير النظام"]);

export const EXCLUSIVE_DEPARTMENT_ROLES = new Set([
  "student",
  "طالب",
  "doctor",
  "faculty",
  "instructor",
  "دكتور",
  "هيئة التدريس",
  "عضو هيئة تدريس",
  "secretary",
  "سكرتارية",
  "department_head",
  "رئيس القسم",
  "department_supervisor",
  "مشرف القسم",
]);

const PAGE_SIZE = 1000;

async function fetchAllRows<T>(
  supabase: ReturnType<typeof getAdminClient>,
  table: string,
  columns: string,
): Promise<T[]> {
  const all: T[] = [];
  let from = 0;

  while (true) {
    const to = from + PAGE_SIZE - 1;
    const query = supabase.from(table).select(columns);
    const result =
      typeof (query as { range?: unknown }).range === "function"
        ? await (
            query as unknown as {
              range: (a: number, b: number) => Promise<{ data: T[] | null; error: unknown }>;
            }
          ).range(from, to)
        : await (query as unknown as Promise<{ data: T[] | null; error: unknown }>);

    if (result.error) {
      throw internalError(undefined, result.error);
    }

    const batch = result.data ?? [];
    all.push(...batch);

    if (batch.length < PAGE_SIZE || typeof (query as { range?: unknown }).range !== "function") {
      break;
    }
    from += PAGE_SIZE;
  }

  return all;
}

function isGlobalAdmin(roleNames: string[]): boolean {
  return roleNames.some(
    (r) => GLOBAL_ADMIN_ROLES.has(r.trim().toLowerCase()) || GLOBAL_ADMIN_ROLES.has(r.trim()),
  );
}

function hasExclusiveDepartmentRole(roleNames: string[]): boolean {
  return roleNames.some(
    (r) =>
      EXCLUSIVE_DEPARTMENT_ROLES.has(r.trim().toLowerCase()) ||
      EXCLUSIVE_DEPARTMENT_ROLES.has(r.trim()),
  );
}

async function getUserRoleNames(
  supabase: ReturnType<typeof getAdminClient>,
  userId: string,
): Promise<string[]> {
  const { data: userRoles, error: urErr } = await supabase
    .from("user_roles")
    .select("role_id")
    .eq("user_id", userId);
  if (urErr) throw internalError(undefined, urErr);

  const roleIds = (userRoles ?? []).map((r) => String(r.role_id));
  if (roleIds.length === 0) return [];

  const roles = await fetchAllRows<{ id: string; name: string }>(supabase, "roles", "id, name");
  const roleMap = new Map(roles.map((r) => [String(r.id), String(r.name)]));

  return roleIds.map((id) => roleMap.get(id)).filter((n): n is string => Boolean(n));
}

async function ensureActiveDepartment(
  supabase: ReturnType<typeof getAdminClient>,
  departmentId: string,
): Promise<{ id: string; name: string }> {
  const { data: dept, error } = await supabase
    .from("academic_departments")
    .select("id, name")
    .eq("id", departmentId)
    .maybeSingle();

  if (error) throw internalError(undefined, error);
  if (!dept) {
    throw validationError([
      {
        field: "departmentId",
        code: "DEPARTMENT_NOT_FOUND",
        message: "القسم الأكاديمي غير موجود أو تم حذفه.",
      },
    ]);
  }
  return { id: String(dept.id), name: String(dept.name) };
}

export async function assertDepartmentScope(params: {
  actorId: string;
  targetDepartmentId: string;
}): Promise<void> {
  const supabase = getAdminClient();
  const roleNames = await getUserRoleNames(supabase, params.actorId);

  if (isGlobalAdmin(roleNames)) {
    return;
  }

  const { data: memberships, error } = await supabase
    .from("user_departments")
    .select("department_id, membership_status")
    .eq("user_id", params.actorId)
    .eq("membership_status", "active");

  if (error) throw internalError(undefined, error);

  const allowed = (memberships ?? []).some(
    (m) => String(m.department_id) === params.targetDepartmentId,
  );
  if (!allowed) {
    throw validationError([
      {
        field: "departmentId",
        code: "DEPARTMENT_SCOPE_VIOLATION",
        message: "لا يمكن الوصول إلى بيانات قسم آخر خارج نطاق المستخدم.",
      },
    ]);
  }
}

export async function assignUserToDepartment(params: {
  actorId: string;
  userId: string;
  departmentId: string;
  academicLevel?: number;
}): Promise<{ userId: string; departmentId: string; membershipStatus: "active" }> {
  const supabase = getAdminClient();

  if (!params.departmentId) {
    const roleNames = await getUserRoleNames(supabase, params.userId);
    if (!isGlobalAdmin(roleNames)) {
      throw validationError([
        {
          field: "departmentId",
          code: "DEPARTMENT_REQUIRED",
          message: "يجب ربط كل مستخدم عامل بقسم أكاديمي إلا الأدوار العامة.",
        },
      ]);
    }
  }

  const dept = await ensureActiveDepartment(supabase, params.departmentId);
  const roleNames = await getUserRoleNames(supabase, params.userId);

  const { data: existingActive, error: existingErr } = await supabase
    .from("user_departments")
    .select("department_id, membership_status")
    .eq("user_id", params.userId)
    .eq("membership_status", "active");
  if (existingErr) throw internalError(undefined, existingErr);

  const otherActive = (existingActive ?? []).filter((m) => String(m.department_id) !== dept.id);

  if (
    otherActive.length > 0 &&
    hasExclusiveDepartmentRole(roleNames) &&
    !isGlobalAdmin(roleNames)
  ) {
    throw validationError([
      {
        field: "departmentId",
        code: "CONFLICTING_DEPARTMENT_ASSIGNMENT",
        message: "لا يمكن ربط دور قسمي بقسمين إداريين متناقضين في نفس الوقت.",
      },
    ]);
  }

  const alreadyAssigned = (existingActive ?? []).some((m) => String(m.department_id) === dept.id);
  let insertedLink = false;
  if (!alreadyAssigned) {
    const { error: insertErr } = await supabase.from("user_departments").insert({
      user_id: params.userId,
      department_id: dept.id,
      membership_status: "active",
    });
    if (insertErr) throw internalError(undefined, insertErr);
    insertedLink = true;
  }

  // مستوى الطالب: العمود الصحيح في مخطط قاعدة البيانات هو
  // students.academic_level (أُضيف بالترحيل 12) — لا students.current_level.
  let previousLevel: number | null = null;
  if (typeof params.academicLevel === "number") {
    const { data: studentRow } = await supabase
      .from("students")
      .select("academic_level")
      .eq("user_id", params.userId)
      .maybeSingle();
    previousLevel =
      (studentRow as { academic_level?: number | null } | null)?.academic_level ?? null;
    const { error: studentErr } = await supabase
      .from("students")
      .update({ academic_level: params.academicLevel })
      .eq("user_id", params.userId);
    if (studentErr) {
      await rollbackAssign(supabase, params.userId, dept.id, insertedLink, previousLevel);
      throw internalError(undefined, studentErr);
    }
  }

  const { error: auditErr } = await supabase.from("audit_logs").insert({
    id: crypto.randomUUID(),
    actor_id: params.actorId,
    action: "USER_DEPARTMENT_ASSIGNED",
    entity_type: "user_department",
    entity_id: params.userId,
    occurred_at: new Date().toISOString(),
    result: "SUCCESS",
    metadata: {
      department_id: dept.id,
      department_name: dept.name,
      academic_level: params.academicLevel ?? null,
    },
  });
  if (auditErr) {
    // التدقيق ذري مع الربط: فشله يتراجع عن الربط والمستوى كاملًا.
    await rollbackAssign(supabase, params.userId, dept.id, insertedLink, previousLevel);
    throw internalError(undefined, auditErr);
  }

  return { userId: params.userId, departmentId: dept.id, membershipStatus: "active" };
}

/**
 * تراجع تعويضي عن ربط فاشل التدقيق/المستوى: يحذف الربط المُنشأ
 * في هذه العملية فقط ويعيد المستوى السابق، ثم يُعاد رمي الخطأ.
 */
async function rollbackAssign(
  supabase: ReturnType<typeof getAdminClient>,
  userId: string,
  departmentId: string,
  insertedLink: boolean,
  previousLevel: number | null,
): Promise<void> {
  try {
    if (insertedLink) {
      await supabase
        .from("user_departments")
        .delete()
        .eq("user_id", userId)
        .eq("department_id", departmentId);
    }
    if (previousLevel !== null) {
      await supabase
        .from("students")
        .update({ academic_level: previousLevel })
        .eq("user_id", userId);
    }
  } catch {
    // التراجع أفضل جهد؛ الخطأ الأصلي هو الذي يُرمى للمتصل.
  }
}

export async function transferUserDepartment(params: {
  actorId: string;
  userId: string;
  fromDepartmentId: string;
  toDepartmentId: string;
  reason?: string;
  newAcademicLevel?: number;
}): Promise<{
  userId: string;
  fromDepartmentId: string;
  toDepartmentId: string;
  newAcademicLevel?: number;
}> {
  if (params.fromDepartmentId === params.toDepartmentId) {
    throw validationError([
      {
        field: "toDepartmentId",
        code: "SAME_DEPARTMENT",
        message: "القسم الجديد مطابق للقسم الحالي.",
      },
    ]);
  }

  const supabase = getAdminClient();
  const targetDept = await ensureActiveDepartment(supabase, params.toDepartmentId);

  // النقل يتحقق أولًا من عضوية نشطة في القسم السابق: نقل غير عضو
  // مرفوض ولا ينشئ عضوية جديدة.
  const { data: memberships, error: membershipsErr } = await supabase
    .from("user_departments")
    .select("department_id, membership_status")
    .eq("user_id", params.userId)
    .eq("membership_status", "active");
  if (membershipsErr) throw internalError(undefined, membershipsErr);
  const isMemberOfSource = (memberships ?? []).some(
    (m) => String(m.department_id) === params.fromDepartmentId,
  );
  if (!isMemberOfSource) {
    throw validationError([
      {
        field: "fromDepartmentId",
        code: "NOT_A_MEMBER",
        message: "المستخدم ليس عضوًا نشطًا في القسم السابق — لا يمكن نقله منه.",
      },
    ]);
  }

  const { error: deactivateErr } = await supabase
    .from("user_departments")
    .update({ membership_status: "inactive" })
    .eq("user_id", params.userId)
    .eq("department_id", params.fromDepartmentId);

  if (deactivateErr) throw internalError(undefined, deactivateErr);

  const { error: insertErr } = await supabase.from("user_departments").insert({
    user_id: params.userId,
    department_id: targetDept.id,
    membership_status: "active",
  });

  if (insertErr) {
    // rollback previous membership back to active
    await supabase
      .from("user_departments")
      .update({ membership_status: "active" })
      .eq("user_id", params.userId)
      .eq("department_id", params.fromDepartmentId);
    throw internalError(undefined, insertErr);
  }

  let previousLevel: number | null = null;
  if (typeof params.newAcademicLevel === "number") {
    const { data: studentRow } = await supabase
      .from("students")
      .select("academic_level")
      .eq("user_id", params.userId)
      .maybeSingle();
    previousLevel =
      (studentRow as { academic_level?: number | null } | null)?.academic_level ?? null;
    const { error: levelErr } = await supabase
      .from("students")
      .update({ academic_level: params.newAcademicLevel })
      .eq("user_id", params.userId);
    if (levelErr) {
      await rollbackTransfer(
        supabase,
        params.userId,
        params.fromDepartmentId,
        targetDept.id,
        previousLevel,
      );
      throw internalError(undefined, levelErr);
    }
  }

  const { error: auditErr } = await supabase.from("audit_logs").insert({
    id: crypto.randomUUID(),
    actor_id: params.actorId,
    action: "USER_DEPARTMENT_TRANSFERRED",
    entity_type: "user_department",
    entity_id: params.userId,
    occurred_at: new Date().toISOString(),
    result: "SUCCESS",
    metadata: {
      from_department_id: params.fromDepartmentId,
      to_department_id: targetDept.id,
      to_department_name: targetDept.name,
      reason: params.reason ?? null,
      new_academic_level: params.newAcademicLevel ?? null,
    },
  });

  if (auditErr) {
    // التدقيق ذري مع النقل: فشله يتراجع عن النقل والمستوى كاملًا.
    await rollbackTransfer(
      supabase,
      params.userId,
      params.fromDepartmentId,
      targetDept.id,
      previousLevel,
    );
    throw internalError(undefined, auditErr);
  }

  return {
    userId: params.userId,
    fromDepartmentId: params.fromDepartmentId,
    toDepartmentId: targetDept.id,
    newAcademicLevel: params.newAcademicLevel,
  };
}

/**
 * تراجع تعويضي عن نقل فاشل التدقيق/المستوى: يحذف العضوية الجديدة
 * ويعيد تفعيل عضوية القسم السابق ويعيد المستوى السابق.
 */
async function rollbackTransfer(
  supabase: ReturnType<typeof getAdminClient>,
  userId: string,
  fromDepartmentId: string,
  toDepartmentId: string,
  previousLevel: number | null,
): Promise<void> {
  try {
    await supabase
      .from("user_departments")
      .delete()
      .eq("user_id", userId)
      .eq("department_id", toDepartmentId);
    await supabase
      .from("user_departments")
      .update({ membership_status: "active" })
      .eq("user_id", userId)
      .eq("department_id", fromDepartmentId);
    if (previousLevel !== null) {
      await supabase
        .from("students")
        .update({ academic_level: previousLevel })
        .eq("user_id", userId);
    }
  } catch {
    // التراجع أفضل جهد؛ الخطأ الأصلي هو الذي يُرمى للمتصل.
  }
}

export async function listDepartmentUsersByRole(params: { departmentId: string }): Promise<{
  departmentId: string;
  departmentName: string;
  totalUsers: number;
  byRole: Record<string, Array<{ id: string; fullName: string; email: string }>>;
}> {
  const supabase = getAdminClient();
  const dept = await ensureActiveDepartment(supabase, params.departmentId);

  const memberships = await fetchAllRows<{
    user_id: string;
    department_id: string;
    membership_status: string;
  }>(supabase, "user_departments", "user_id, department_id, membership_status");

  const activeUserIds = new Set(
    memberships
      .filter(
        (m) =>
          String(m.department_id) === dept.id &&
          String(m.membership_status ?? "active").toLowerCase() === "active",
      )
      .map((m) => String(m.user_id)),
  );

  const users = await fetchAllRows<{ id: string; full_name: string; email: string }>(
    supabase,
    "users",
    "id, full_name, email",
  );
  const userMap = new Map(users.map((u) => [String(u.id), u]));

  const roles = await fetchAllRows<{ id: string; name: string }>(supabase, "roles", "id, name");
  const roleMap = new Map(roles.map((r) => [String(r.id), String(r.name)]));

  const userRoles = await fetchAllRows<{ user_id: string; role_id: string }>(
    supabase,
    "user_roles",
    "user_id, role_id",
  );

  const byRole: Record<string, Array<{ id: string; fullName: string; email: string }>> = {};

  for (const userId of activeUserIds) {
    const u = userMap.get(userId);
    if (!u) continue;

    const assignedRoles = userRoles
      .filter((ur) => String(ur.user_id) === userId)
      .map((ur) => roleMap.get(String(ur.role_id)) ?? "unassigned");

    const rolesToBucket = assignedRoles.length > 0 ? assignedRoles : ["unassigned"];

    for (const roleName of rolesToBucket) {
      if (!byRole[roleName]) byRole[roleName] = [];
      byRole[roleName].push({
        id: String(u.id),
        fullName: String(u.full_name ?? ""),
        email: String(u.email ?? ""),
      });
    }
  }

  return {
    departmentId: dept.id,
    departmentName: dept.name,
    totalUsers: activeUserIds.size,
    byRole,
  };
}

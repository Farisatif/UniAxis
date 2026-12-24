/**
 * ربط المستخدم بالأقسام — عمليات الربط والنقل والتحقق من سلامتها في UniAxis.
 *
 * تربط كل مستخدم بقسمه الأكاديمي الصحيح — الأساس الذي تقوم عليه قاعدة
 * عزل الأقسام في كل الخدمات: الطالب في قسمه ومستواه، والدكتور في قسمه
 * ومقرراته، وطاقم القسم في قسمهم. الأدوار العامة (مدير النظام) وحدها
 * بلا قسم.
 *
 * القواعد:
 * - قسم نشط واحد لكل مستخدم؛ الأدوار القسمية (طالب، دكتور، مشرف،
 *   رئيس قسم، سكرتارية) لا ترتبط بقسمين إداريين متناقضين معًا.
 * - النقل يستبدل الربط ويُسجَّل في audit_logs/audit_changes بالقسمين
 *   السابق والجديد والمنفّذ والسبب.
 * - الاستعلامات القسمية تصفّى بالربط النشط فقط؛ مدير النظام يتجاوز.
 * - سجلات الدكتور (إسناداته ومقرراته) لا تُمسّ عند النقل — الربط فقط.
 * - لا نقل جماعي؛ نقل فردي موثق فقط. لا إنشاء أقسام ولا شاشات هنا.
 */

import crypto from "crypto";
import {
  conflict,
  internalError,
  notFound,
  validationError,
  type ValidationDetail,
} from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

/** الأدوار القسمية: كل دور عدا مدير النظام العام. */
export const DEPARTMENTAL_ROLES = ["student", "doctor", "supervisor", "head"] as const;
export const GENERAL_ROLES = ["admin"] as const;

export type MembershipStatus = "active" | "inactive" | "suspended";

export interface DepartmentRef {
  id: string;
  code: string | null;
  name: string;
  status: string;
}

export interface UserDepartmentLink {
  userId: string;
  department: DepartmentRef;
  membershipStatus: MembershipStatus;
}

export interface DepartmentUser {
  userId: string;
  fullName: string;
  email: string;
  roles: string[];
  membershipStatus: MembershipStatus;
}

export interface DepartmentUsersByRole {
  department: DepartmentRef;
  byRole: Record<string, DepartmentUser[]>;
  total: number;
}

export interface TransferRecord {
  userId: string;
  fromDepartmentId: string | null;
  toDepartmentId: string;
  reason: string | null;
  actorId: string | null;
  occurredAt: string;
}

export interface LinkIntegrityReport {
  /** مستخدمون عاملون (أدوار قسمية) بلا ربط نشط. */
  unlinkedWorkingUsers: Array<{ userId: string; roles: string[] }>;
  /** روابط نشطة لأقسام معطّلة. */
  inactiveDepartmentLinks: Array<{ userId: string; departmentId: string }>;
  /** مستخدمون بأدوار قسمية وروابط نشطة في قسمين (يجب أن تكون صفرًا). */
  conflictingLinks: Array<{ userId: string; departmentIds: string[] }>;
}

// ---------------------------------------------------------------------------
// واجهة مستودع البيانات (قابلة للحقن: Supabase في الإنتاج وذاكرة في الاختبارات)
// ---------------------------------------------------------------------------

export interface UserRow {
  id: string;
  fullName: string;
  email: string;
  status: string;
}

export interface LinkRow {
  userId: string;
  departmentId: string;
  membershipStatus: string;
}

export interface AuditChangeInput {
  fieldName: string;
  oldValue: string | null;
  newValue: string | null;
}

export interface AuditInput {
  actorId: string | null;
  action: string;
  entityId: string;
  changes: AuditChangeInput[];
}

export interface AuditEntry {
  id: string;
  actorId: string | null;
  action: string;
  occurredAt: string;
  changes: AuditChangeInput[];
}

export interface UserDepartmentRepository {
  userExists(userId: string): Promise<boolean>;
  getUser(userId: string): Promise<UserRow | null>;
  listUsers(): Promise<UserRow[]>;
  getDepartment(id: string): Promise<DepartmentRef | null>;
  getUserRoles(userId: string): Promise<string[]>;
  getLinks(userId: string): Promise<LinkRow[]>;
  listLinksByDepartment(departmentId: string): Promise<LinkRow[]>;
  insertLink(userId: string, departmentId: string, status: MembershipStatus): Promise<void>;
  deleteLinks(userId: string): Promise<void>;
  updateLinkStatus(userId: string, departmentId: string, status: MembershipStatus): Promise<void>;
  getStudentLevel(userId: string): Promise<string | null>;
  setStudentLevel(userId: string, level: string): Promise<void>;
  writeAudit(input: AuditInput): Promise<void>;
  listAudit(entityId: string, actions: string[]): Promise<AuditEntry[]>;
}

// ---------------------------------------------------------------------------
// منطق الخدمة
// ---------------------------------------------------------------------------

function toMembershipStatus(raw: string): MembershipStatus {
  return raw === "active" || raw === "inactive" || raw === "suspended" ? raw : "active";
}

function requireFields(input: Record<string, unknown>, fields: string[]): void {
  const details: ValidationDetail[] = [];
  for (const field of fields) {
    const value = input[field];
    if (typeof value !== "string" || value.trim().length === 0) {
      details.push({ field, code: "REQUIRED", message: "حقل مطلوب" });
    }
  }
  if (details.length > 0) {
    throw validationError(details);
  }
}

export function createUserDepartmentService(repo: UserDepartmentRepository) {
  async function mustGetDepartment(id: string): Promise<DepartmentRef> {
    const department = await repo.getDepartment(id);
    if (!department) {
      throw notFound();
    }
    return department;
  }

  async function mustGetUser(id: string): Promise<void> {
    if (!(await repo.userExists(id))) {
      throw notFound();
    }
  }

  /** روابط المستخدم النشطة فقط (الربط النشط هو نطاق عمله). */
  async function activeLinks(userId: string): Promise<LinkRow[]> {
    return (await repo.getLinks(userId)).filter(
      (l) => toMembershipStatus(l.membershipStatus) === "active",
    );
  }

  async function hasDepartmentalRole(userId: string): Promise<boolean> {
    const roles = await repo.getUserRoles(userId);
    return roles.some((r) => (DEPARTMENTAL_ROLES as readonly string[]).includes(r));
  }

  async function isGeneralAdmin(userId: string): Promise<boolean> {
    const roles = await repo.getUserRoles(userId);
    return (
      roles.includes("admin") &&
      !roles.some((r) => (DEPARTMENTAL_ROLES as readonly string[]).includes(r))
    );
  }

  return {
    /**
     * ربط مستخدم بقسمه عند إنشائه أو تعيينه: قسم نشط واحد؛ رفض ربط
     * دور قسمي بقسم إداري ثانٍ متناقض؛ القسم المعطّل لا يُربط جديدًا.
     */
    async linkUser(
      userId: string,
      departmentId: string,
      actorId: string,
      options: { studentLevel?: string } = {},
    ): Promise<UserDepartmentLink> {
      await mustGetUser(userId);
      const department = await mustGetDepartment(departmentId);
      if (department.status !== "active") {
        throw validationError([
          {
            field: "departmentId",
            code: "INACTIVE_DEPARTMENT",
            message: "القسم غير فعّال — لا يُربط به مستخدم جديد",
          },
        ]);
      }
      const existing = await activeLinks(userId);
      if (existing.some((l) => l.departmentId === departmentId)) {
        return { userId, department, membershipStatus: "active" };
      }
      if (existing.length > 0 && (await hasDepartmentalRole(userId))) {
        throw conflict("المستخدم مرتبط بقسم إداري آخر — انقل ربطه بدل إنشاء ربط ثانٍ متناقض");
      }
      await repo.insertLink(userId, departmentId, "active");
      if (options.studentLevel !== undefined) {
        await repo.setStudentLevel(userId, options.studentLevel.trim());
      }
      await repo.writeAudit({
        actorId,
        action: "user_department.linked",
        entityId: userId,
        changes: [
          { fieldName: "department_id", oldValue: null, newValue: departmentId },
          { fieldName: "membership_status", oldValue: null, newValue: "active" },
        ],
      });
      return { userId, department, membershipStatus: "active" };
    },

    /**
     * نقل مستخدم بين الأقسام: يستبدل الربط النشط ويُسجَّل بالقسمين
     * السابق والجديد والمنفّذ والسبب؛ سجلات الدكتور لا تُمسّ.
     */
    async transferUser(
      userId: string,
      departmentId: string,
      actorId: string,
      options: { reason?: string; studentLevel?: string } = {},
    ): Promise<UserDepartmentLink> {
      await mustGetUser(userId);
      const department = await mustGetDepartment(departmentId);
      if (department.status !== "active") {
        throw validationError([
          {
            field: "departmentId",
            code: "INACTIVE_DEPARTMENT",
            message: "القسم غير فعّال — لا يُنقل إليه مستخدم",
          },
        ]);
      }
      const existing = await activeLinks(userId);
      const previousId = existing[0]?.departmentId ?? null;
      if (previousId === departmentId) {
        return { userId, department, membershipStatus: "active" };
      }
      await repo.deleteLinks(userId);
      await repo.insertLink(userId, departmentId, "active");
      if (options.studentLevel !== undefined) {
        await repo.setStudentLevel(userId, options.studentLevel.trim());
      }
      await repo.writeAudit({
        actorId,
        action: "user_department.transferred",
        entityId: userId,
        changes: [
          { fieldName: "department_id", oldValue: previousId, newValue: departmentId },
          { fieldName: "reason", oldValue: null, newValue: options.reason?.trim() ?? null },
        ],
      });
      return { userId, department, membershipStatus: "active" };
    },

    /** تحديث مستوى الطالب الدراسي (عند انتقاله لفصل أعلى) مع تسجيله. */
    async setStudentLevel(userId: string, level: string, actorId: string): Promise<string> {
      requireFields({ level } as Record<string, unknown>, ["level"]);
      await mustGetUser(userId);
      const previous = await repo.getStudentLevel(userId);
      const next = level.trim();
      if (previous !== next) {
        await repo.setStudentLevel(userId, next);
        await repo.writeAudit({
          actorId,
          action: "user_department.student_level_updated",
          entityId: userId,
          changes: [{ fieldName: "academic_level", oldValue: previous, newValue: next }],
        });
      }
      return next;
    },

    /** ضبط حالة عضوية (فعّال/موقوف/غير فعّال) لربط قائم بسبب مسجل. */
    async setMembershipStatus(
      userId: string,
      departmentId: string,
      status: MembershipStatus,
      reason: string,
      actorId: string,
    ): Promise<UserDepartmentLink> {
      requireFields({ reason } as Record<string, unknown>, ["reason"]);
      await mustGetUser(userId);
      const department = await mustGetDepartment(departmentId);
      const links = await repo.getLinks(userId);
      const link = links.find((l) => l.departmentId === departmentId);
      if (!link) {
        throw notFound();
      }
      const previous = toMembershipStatus(link.membershipStatus);
      if (previous !== status) {
        await repo.updateLinkStatus(userId, departmentId, status);
        await repo.writeAudit({
          actorId,
          action: "user_department.membership_status_changed",
          entityId: userId,
          changes: [
            { fieldName: "department_id", oldValue: null, newValue: departmentId },
            { fieldName: "membership_status", oldValue: previous, newValue: status },
            { fieldName: "reason", oldValue: null, newValue: reason.trim() },
          ],
        });
      }
      return { userId, department, membershipStatus: status };
    },

    /** أقسام المستخدم المرتبطة (النشطة أولًا) — نطاق عمله في الخدمات. */
    async getUserDepartments(userId: string): Promise<UserDepartmentLink[]> {
      await mustGetUser(userId);
      const links = await repo.getLinks(userId);
      const result: UserDepartmentLink[] = [];
      for (const link of links) {
        const department = await repo.getDepartment(link.departmentId);
        if (department) {
          result.push({
            userId,
            department,
            membershipStatus: toMembershipStatus(link.membershipStatus),
          });
        }
      }
      return result.sort(
        (a, b) =>
          (a.membershipStatus === "active" ? -1 : 1) - (b.membershipStatus === "active" ? -1 : 1),
      );
    },

    /**
     * استعلام مستخدمي قسم مصنفين حسب الدور — روابط نشطة فقط، فينعكس
     * النقل فورًا على قوائم القسمين.
     */
    async listDepartmentUsers(departmentId: string): Promise<DepartmentUsersByRole> {
      const department = await mustGetDepartment(departmentId);
      const links = (await repo.listLinksByDepartment(departmentId)).filter(
        (l) => toMembershipStatus(l.membershipStatus) === "active",
      );
      const byRole: Record<string, DepartmentUser[]> = {};
      let total = 0;
      for (const link of links) {
        const user = await repo.getUser(link.userId);
        if (!user) continue;
        const roles = await repo.getUserRoles(link.userId);
        total += 1;
        for (const role of roles.length > 0 ? roles : ["(بلا دور)"]) {
          const list = byRole[role] ?? [];
          list.push({
            userId: user.id,
            fullName: user.fullName,
            email: user.email,
            roles,
            membershipStatus: "active",
          });
          byRole[role] = list;
        }
      }
      return { department, byRole, total };
    },

    /**
     * فحص وصول قسمي للاستعلامات: ربط نشط بالقسم، أو مدير نظام عام
     * يتجاوز. الاستعلامات القسمية تستدعيه قبل تصفية بياناتها.
     */
    async checkDepartmentAccess(userId: string, departmentId: string): Promise<boolean> {
      await mustGetUser(userId);
      if (await isGeneralAdmin(userId)) {
        return true;
      }
      return (await activeLinks(userId)).some((l) => l.departmentId === departmentId);
    },

    /** سجل نقل مستخدم: القسمان السابق والجديد والسبب والمنفّذ والتاريخ. */
    async listTransferHistory(userId: string): Promise<TransferRecord[]> {
      await mustGetUser(userId);
      const entries = await repo.listAudit(userId, ["user_department.transferred"]);
      return entries.map((entry) => {
        const field = (name: string) =>
          entry.changes.find((c) => c.fieldName === name)?.newValue ?? null;
        return {
          userId,
          fromDepartmentId:
            entry.changes.find((c) => c.fieldName === "department_id")?.oldValue ?? null,
          toDepartmentId: field("department_id") ?? "",
          reason: field("reason"),
          actorId: entry.actorId,
          occurredAt: entry.occurredAt,
        };
      });
    },

    /**
     * التحقق من سلامة الربط: عاملون بلا ربط نشط (عدا الأدوار العامة)،
     * وروابط لأقسام معطّلة، وتعقيدات قسمين (يجب أن تكون صفرًا).
     */
    async validateLinkIntegrity(): Promise<LinkIntegrityReport> {
      const users = await repo.listUsers();
      const unlinkedWorkingUsers: Array<{ userId: string; roles: string[] }> = [];
      const inactiveDepartmentLinks: Array<{ userId: string; departmentId: string }> = [];
      const conflictingLinks: Array<{ userId: string; departmentIds: string[] }> = [];
      for (const user of users) {
        const roles = await repo.getUserRoles(user.id);
        const links = await activeLinks(user.id);
        if (
          links.length === 0 &&
          roles.some((r) => (DEPARTMENTAL_ROLES as readonly string[]).includes(r))
        ) {
          unlinkedWorkingUsers.push({ userId: user.id, roles });
        }
        if (
          links.length > 1 &&
          roles.some((r) => (DEPARTMENTAL_ROLES as readonly string[]).includes(r))
        ) {
          conflictingLinks.push({
            userId: user.id,
            departmentIds: links.map((l) => l.departmentId),
          });
        }
        for (const link of links) {
          const department = await repo.getDepartment(link.departmentId);
          if (department && department.status !== "active") {
            inactiveDepartmentLinks.push({ userId: user.id, departmentId: link.departmentId });
          }
        }
      }
      return { unlinkedWorkingUsers, inactiveDepartmentLinks, conflictingLinks };
    },
  };
}

export type UserDepartmentService = ReturnType<typeof createUserDepartmentService>;

// ---------------------------------------------------------------------------
// مستودع Supabase
// ---------------------------------------------------------------------------

function fail(error: unknown): never {
  throw internalError(undefined, error);
}

export const supabaseUserDepartmentRepository: UserDepartmentRepository = {
  async userExists(userId) {
    const { data, error } = await getAdminClient()
      .from("users")
      .select("id")
      .eq("id", userId)
      .maybeSingle();
    if (error) fail(error);
    return data !== null;
  },
  async getUser(userId) {
    const { data, error } = await getAdminClient()
      .from("users")
      .select("id, full_name, email, status")
      .eq("id", userId)
      .maybeSingle();
    if (error) fail(error);
    return data
      ? { id: data.id, fullName: data.full_name, email: data.email, status: data.status }
      : null;
  },
  async listUsers() {
    const { data, error } = await getAdminClient()
      .from("users")
      .select("id, full_name, email, status");
    if (error) fail(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      id: String(r.id),
      fullName: String(r.full_name),
      email: String(r.email),
      status: String(r.status),
    }));
  },
  async getDepartment(id) {
    const { data, error } = await getAdminClient()
      .from("academic_departments")
      .select("id, code, name, status")
      .eq("id", id)
      .maybeSingle();
    if (error) fail(error);
    return data
      ? { id: data.id, code: data.code ?? null, name: data.name, status: data.status }
      : null;
  },
  async getUserRoles(userId) {
    const supabase = getAdminClient();
    const { data: links, error } = await supabase
      .from("user_roles")
      .select("role_id")
      .eq("user_id", userId);
    if (error) fail(error);
    const roleIds = ((links ?? []) as Array<{ role_id: string }>).map((l) => l.role_id);
    if (roleIds.length === 0) return [];
    const { data: roles, error: rolesError } = await supabase
      .from("roles")
      .select("id, name")
      .in("id", roleIds);
    if (rolesError) fail(rolesError);
    return ((roles ?? []) as Array<{ name: string }>).map((r) => r.name);
  },
  async getLinks(userId) {
    const { data, error } = await getAdminClient()
      .from("user_departments")
      .select("user_id, department_id, membership_status")
      .eq("user_id", userId);
    if (error) fail(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      userId: String(r.user_id),
      departmentId: String(r.department_id),
      membershipStatus: String(r.membership_status),
    }));
  },
  async listLinksByDepartment(departmentId) {
    const { data, error } = await getAdminClient()
      .from("user_departments")
      .select("user_id, department_id, membership_status")
      .eq("department_id", departmentId);
    if (error) fail(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      userId: String(r.user_id),
      departmentId: String(r.department_id),
      membershipStatus: String(r.membership_status),
    }));
  },
  async insertLink(userId, departmentId, status) {
    const { error } = await getAdminClient().from("user_departments").insert({
      user_id: userId,
      department_id: departmentId,
      membership_status: status,
    });
    if (error) fail(error);
  },
  async deleteLinks(userId) {
    const { error } = await getAdminClient()
      .from("user_departments")
      .delete()
      .eq("user_id", userId);
    if (error) fail(error);
  },
  async updateLinkStatus(userId, departmentId, status) {
    const { error } = await getAdminClient()
      .from("user_departments")
      .update({ membership_status: status })
      .eq("user_id", userId)
      .eq("department_id", departmentId);
    if (error) fail(error);
  },
  async getStudentLevel(userId) {
    const { data, error } = await getAdminClient()
      .from("students")
      .select("academic_level")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) fail(error);
    return (data as { academic_level: string | null } | null)?.academic_level ?? null;
  },
  async setStudentLevel(userId, level) {
    const { data, error } = await getAdminClient()
      .from("students")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) fail(error);
    if (!data) return;
    const { error: updateError } = await getAdminClient()
      .from("students")
      .update({ academic_level: level })
      .eq("user_id", userId);
    if (updateError) fail(updateError);
  },
  async writeAudit(input) {
    const supabase = getAdminClient();
    const auditId = crypto.randomUUID();
    const { error } = await supabase.from("audit_logs").insert({
      id: auditId,
      actor_id: input.actorId,
      action: input.action,
      entity_type: "user",
      entity_id: input.entityId,
      occurred_at: new Date().toISOString(),
      result: "SUCCESS",
    });
    if (error) fail(error);
    if (input.changes.length > 0) {
      const { error: changesError } = await supabase.from("audit_changes").insert(
        input.changes.map((c) => ({
          id: crypto.randomUUID(),
          audit_log_id: auditId,
          field_name: c.fieldName,
          old_value: c.oldValue,
          new_value: c.newValue,
        })),
      );
      if (changesError) fail(changesError);
    }
  },
  async listAudit(entityId, actions) {
    const supabase = getAdminClient();
    const { data, error } = await supabase
      .from("audit_logs")
      .select("id, actor_id, action, occurred_at")
      .eq("entity_type", "user")
      .eq("entity_id", entityId)
      .in("action", actions)
      .order("occurred_at", { ascending: true });
    if (error) fail(error);
    const logs = (data ?? []) as Array<Record<string, unknown>>;
    if (logs.length === 0) return [];
    const { data: changeRows, error: changesError } = await supabase
      .from("audit_changes")
      .select("audit_log_id, field_name, old_value, new_value")
      .in(
        "audit_log_id",
        logs.map((l) => String(l.id)),
      );
    if (changesError) fail(changesError);
    const byLog = new Map<string, AuditChangeInput[]>();
    for (const row of (changeRows ?? []) as Array<Record<string, unknown>>) {
      const key = String(row.audit_log_id);
      const list = byLog.get(key) ?? [];
      list.push({
        fieldName: String(row.field_name),
        oldValue: (row.old_value as string | null) ?? null,
        newValue: (row.new_value as string | null) ?? null,
      });
      byLog.set(key, list);
    }
    return logs.map((l) => ({
      id: String(l.id),
      actorId: (l.actor_id as string | null) ?? null,
      action: String(l.action),
      occurredAt: String(l.occurred_at),
      changes: byLog.get(String(l.id)) ?? [],
    }));
  },
};

/** خدمة ربط المستخدمين بالأقسام الجاهزة للخدمات المستهلكة (مستودع Supabase). */
export const userDepartmentService: UserDepartmentService = createUserDepartmentService(
  supabaseUserDepartmentRepository,
);

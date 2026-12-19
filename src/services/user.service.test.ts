import { beforeEach, describe, expect, it, vi } from "vitest";
import { verifyPassword } from "@/lib/auth/password";
import { createSession, isSessionValid } from "@/lib/auth/sessionStore";

interface MockUser {
  id: string;
  email: string;
  full_name: string;
  status: string;
  password_hash: string;
}

const state = {
  users: [] as MockUser[],
  roles: [
    { id: "role-admin", name: "admin" },
    { id: "role-student", name: "student" },
  ],
  userRoles: [] as Array<{ user_id: string; role_id: string }>,
  userDepartments: [] as Array<{ user_id: string; department_id: string }>,
  departments: [] as Array<{ id: string; name: string }>,
  auditLogs: [] as Array<Record<string, unknown>>,
};

function createQueryBuilder(table: string) {
  let rows: Record<string, unknown>[] = [];
  const getTable = (): Record<string, unknown>[] => {
    if (table === "users") return state.users as unknown as Record<string, unknown>[];
    if (table === "roles") return state.roles as unknown as Record<string, unknown>[];
    if (table === "user_roles") return state.userRoles as unknown as Record<string, unknown>[];
    if (table === "user_departments")
      return state.userDepartments as unknown as Record<string, unknown>[];
    if (table === "academic_departments")
      return state.departments as unknown as Record<string, unknown>[];
    if (table === "audit_logs") return state.auditLogs;
    return [];
  };

  let filters: Array<(r: Record<string, unknown>) => boolean> = [];
  let sortSpec: { col: string; asc: boolean } | null = null;
  let rangeSpec: { from: number; to: number } | null = null;
  let operation: "select" | "insert" | "update" = "select";
  let payload: Record<string, unknown> | null = null;

  const apply = () => {
    let data = getTable().filter((r) => filters.every((f) => f(r)));
    if (sortSpec) {
      const { col, asc } = sortSpec;
      data = [...data].sort((a, b) => {
        const av = String(a[col] ?? "");
        const bv = String(b[col] ?? "");
        return asc ? av.localeCompare(bv) : bv.localeCompare(av);
      });
    }
    const count = data.length;
    if (rangeSpec) {
      data = data.slice(rangeSpec.from, rangeSpec.to + 1);
    }
    return { data, count };
  };

  const builder = {
    select(_cols?: string, _opts?: { count?: string }) {
      return builder;
    },
    eq(col: string, val: unknown) {
      filters.push((r) => r[col] === val);
      return builder;
    },
    neq(col: string, val: unknown) {
      filters.push((r) => r[col] !== val);
      return builder;
    },
    in(col: string, vals: unknown[]) {
      filters.push((r) => vals.includes(r[col]));
      return builder;
    },
    or(expr: string) {
      const terms = expr
        .split(",")
        .map((part) => {
          const match = part.match(/^([a-z_]+)\.ilike\.%(.+)%$/i);
          return match ? { col: match[1], q: match[2].toLowerCase() } : null;
        })
        .filter(Boolean) as Array<{ col: string; q: string }>;
      filters.push((r) =>
        terms.some((t) =>
          String(r[t.col] ?? "")
            .toLowerCase()
            .includes(t.q),
        ),
      );
      return builder;
    },
    order(col: string, opts?: { ascending?: boolean }) {
      sortSpec = { col, asc: opts?.ascending !== false };
      return builder;
    },
    range(from: number, to: number) {
      rangeSpec = { from, to };
      return builder;
    },
    insert(row: Record<string, unknown>) {
      operation = "insert";
      payload = row;
      getTable().push(row);
      rows = [row];
      return builder;
    },
    update(patch: Record<string, unknown>) {
      operation = "update";
      payload = patch;
      const targets = getTable().filter((r) => filters.every((f) => f(r)));
      for (const t of targets) {
        Object.assign(t, patch);
      }
      rows = targets;
      return builder;
    },
    async maybeSingle() {
      if (operation === "insert" || operation === "update") {
        return { data: rows[0] ?? null, error: null };
      }
      const { data } = apply();
      return { data: data[0] ?? null, error: null };
    },
    async single() {
      if (operation === "insert" || operation === "update") {
        return { data: rows[0] ?? null, error: null };
      }
      const { data } = apply();
      return { data: data[0] ?? null, error: null };
    },
    then(
      resolve: (value: { data: Record<string, unknown>[]; count: number; error: null }) => void,
    ) {
      if (operation === "insert" || operation === "update") {
        return resolve({ data: rows, count: rows.length, error: null });
      }
      const { data, count } = apply();
      return resolve({ data, count, error: null });
    },
  };

  return builder;
}

vi.mock("@/lib/supabase/admin", () => ({
  getAdminClient: () => ({
    from: (table: string) => createQueryBuilder(table),
  }),
}));

import {
  createUser,
  listUsers,
  resetUserPassword,
  setUserStatus,
  updateUser,
} from "./user.service";

describe("user.service", () => {
  beforeEach(() => {
    process.env.AUTH_SECRET = "test-secret-for-unit-tests";
    state.users = [];
    state.userRoles = [];
    state.userDepartments = [];
    state.departments = [];
    state.auditLogs = [];
  });

  it("creates an active user with hashed password, hides password_hash, and logs audit", async () => {
    const created = await createUser({
      actorId: "admin-1",
      fullName: "علي محمد",
      email: "Ali@UniAxis.edu",
      password: "Password123!",
      roleId: "role-student",
    });

    expect(created.email).toBe("ali@uniaxis.edu");
    expect(created.status).toBe("active");
    expect("password_hash" in created).toBe(false);
    expect(created.roles).toEqual([{ id: "role-student", name: "student" }]);

    const stored = state.users[0];
    expect(stored.password_hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("Password123!", stored.password_hash)).toBe(true);
    expect(
      state.auditLogs.some((l) => l.action === "USER_CREATED" && l.actor_id === "admin-1"),
    ).toBe(true);
  });

  it("rejects duplicate email on create", async () => {
    await createUser({
      actorId: "admin-1",
      fullName: "سالم",
      email: "salem@uniaxis.edu",
      password: "Password123!",
    });

    await expect(
      createUser({
        actorId: "admin-1",
        fullName: "سالم آخر",
        email: "SALEM@uniaxis.edu",
        password: "Password123!",
      }),
    ).rejects.toMatchObject({ httpStatus: 409 });
  });

  it("updates user info and prevents email collision", async () => {
    const u1 = await createUser({
      actorId: "admin-1",
      fullName: "أحمد",
      email: "ahmed@uniaxis.edu",
      password: "Password123!",
    });
    await createUser({
      actorId: "admin-1",
      fullName: "خالد",
      email: "khaled@uniaxis.edu",
      password: "Password123!",
    });

    const updated = await updateUser({
      actorId: "admin-1",
      userId: u1.id,
      fullName: "أحمد علي",
    });
    expect(updated.fullName).toBe("أحمد علي");
    expect(state.auditLogs.some((l) => l.action === "USER_UPDATED")).toBe(true);

    await expect(
      updateUser({
        actorId: "admin-1",
        userId: u1.id,
        email: "khaled@uniaxis.edu",
      }),
    ).rejects.toMatchObject({ httpStatus: 409 });
  });

  it("disables user and revokes active sessions, then reactivates user", async () => {
    const u = await createUser({
      actorId: "admin-1",
      fullName: "طالب اختبار",
      email: "student@uniaxis.edu",
      password: "Password123!",
      roleId: "role-student",
    });

    const { token } = createSession({ sessionId: "sid-1", userId: u.id });
    expect(isSessionValid("sid-1", token)).toBe(true);

    const disabled = await setUserStatus({ actorId: "admin-1", userId: u.id, status: "disabled" });
    expect(disabled.user.status).toBe("disabled");
    expect(disabled.revokedSessions).toBe(1);
    expect(isSessionValid("sid-1", token)).toBe(false);

    const reactivated = await setUserStatus({ actorId: "admin-1", userId: u.id, status: "active" });
    expect(reactivated.user.status).toBe("active");
    expect(reactivated.user.roles).toEqual([{ id: "role-student", name: "student" }]);
  });

  it("prevents disabling the last active admin", async () => {
    const admin = await createUser({
      actorId: "system",
      fullName: "المدير الوحيد",
      email: "admin@uniaxis.edu",
      password: "Password123!",
      roleId: "role-admin",
    });

    await expect(
      setUserStatus({ actorId: admin.id, userId: admin.id, status: "disabled" }),
    ).rejects.toMatchObject({ httpStatus: 409 });
  });

  it("resets password and revokes active sessions", async () => {
    const u = await createUser({
      actorId: "admin-1",
      fullName: "مستخدم كلمة المرور",
      email: "pw@uniaxis.edu",
      password: "OldPassword123!",
    });
    const { token } = createSession({ sessionId: "sid-pw", userId: u.id });

    const res = await resetUserPassword({
      actorId: "admin-1",
      userId: u.id,
      newPassword: "NewPassword456!",
    });
    expect(res.revokedSessions).toBe(1);
    expect(isSessionValid("sid-pw", token)).toBe(false);
    expect(await verifyPassword("NewPassword456!", state.users[0].password_hash)).toBe(true);
  });

  it("lists, searches, filters, and paginates users", async () => {
    await createUser({
      actorId: "a",
      fullName: "أنس",
      email: "anas@uniaxis.edu",
      password: "Password123!",
      roleId: "role-student",
    });
    await createUser({
      actorId: "a",
      fullName: "بدر",
      email: "badr@uniaxis.edu",
      password: "Password123!",
      roleId: "role-admin",
    });

    const searchRes = await listUsers({ search: "badr" });
    expect(searchRes.items).toHaveLength(1);
    expect(searchRes.items[0].email).toBe("badr@uniaxis.edu");

    const roleRes = await listUsers({ roleName: "admin" });
    expect(roleRes.items).toHaveLength(1);

    const pageRes = await listUsers({ page: 1, limit: 1 });
    expect(pageRes.items).toHaveLength(1);
    expect(pageRes.total).toBe(2);
  });

  it("filters by role before pagination so total and pages are accurate", async () => {
    for (let i = 1; i <= 3; i++) {
      await createUser({
        actorId: "a",
        fullName: `Student ${i}`,
        email: `s${i}@uniaxis.edu`,
        password: "Password123!",
        roleId: "role-student",
      });
    }
    for (let i = 1; i <= 2; i++) {
      await createUser({
        actorId: "a",
        fullName: `Admin ${i}`,
        email: `a${i}@uniaxis.edu`,
        password: "Password123!",
        roleId: "role-admin",
      });
    }
    const page1 = await listUsers({ roleName: "student", page: 1, limit: 2, sortBy: "full_name" });
    expect(page1.total).toBe(3);
    expect(page1.items).toHaveLength(2);
    const page2 = await listUsers({ roleName: "student", page: 2, limit: 2, sortBy: "full_name" });
    expect(page2.total).toBe(3);
    expect(page2.items).toHaveLength(1);
  });
});

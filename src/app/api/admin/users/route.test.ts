import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("./_auth", () => ({
  requireAdminActor: vi.fn(),
}));

vi.mock("@/services/user.service", () => ({
  createUser: vi.fn(),
  listUsers: vi.fn(),
}));

import { requireAdminActor } from "./_auth";
import { createUser, listUsers } from "@/services/user.service";
import { AppError, validationError } from "@/lib/errors/app-error";
import { GET, POST } from "./route";

const mockRequireAdmin = vi.mocked(requireAdminActor);
const mockCreateUser = vi.mocked(createUser);
const mockListUsers = vi.mocked(listUsers);

describe("GET & POST /api/admin/users", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAdmin.mockResolvedValue("admin-actor-1");
  });

  // --- حالات GET ---
  it("GET نجاح: يعيد قائمة المستخدمين مع تمرير الفلاتر الافتراضية", async () => {
    mockListUsers.mockResolvedValue({
      users: [{ id: "u-1", full_name: "طالب تجريبي", email: "s@test.local", status: "active" }],
      total: 1,
      page: 1,
      limit: 20,
    } as never);

    const req = new NextRequest(
      "http://localhost/api/admin/users?status=active&sortBy=email&sortOrder=desc&page=2&limit=10",
    );
    const res = await GET(req, { params: Promise.resolve({}) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.total).toBe(1);
    expect(mockListUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "active",
        sortBy: "email",
        sortOrder: "desc",
        page: 2,
        limit: 10,
      }),
    );
  });

  it("GET حدّية: يتجاهل قيم status و sortBy غير المعروفة ويستخدم الافتراضي", async () => {
    mockListUsers.mockResolvedValue({ users: [], total: 0, page: 1, limit: 20 } as never);

    const req = new NextRequest(
      "http://localhost/api/admin/users?status=unknown&sortBy=password_hash",
    );
    const res = await GET(req, { params: Promise.resolve({}) });

    expect(res.status).toBe(200);
    expect(mockListUsers).toHaveBeenCalledWith(
      expect.objectContaining({ status: undefined, sortBy: "full_name", sortOrder: "asc" }),
    );
  });

  it("GET فشل: يرجع 401 عند غياب صلاحية المدير", async () => {
    mockRequireAdmin.mockRejectedValue(new AppError("UNAUTHENTICATED", { message: "غير مصرح" }));
    const req = new NextRequest("http://localhost/api/admin/users");
    const res = await GET(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(401);
  });

  // --- حالات POST (إنشاء حساب وربط الأدوار الستة) ---
  it.each([
    "student",
    "doctor",
    "secretary",
    "department_supervisor",
    "department_head",
    "system_admin",
  ])("POST نجاح: ينشئ حساباً ويربطه بالدور (%s)", async (roleId) => {
    mockCreateUser.mockResolvedValue({
      id: `u-${roleId}`,
      full_name: "مستخدم اختباري",
      email: `${roleId}@uniaxistest.local`,
      role_id: roleId,
      status: "active",
    } as never);

    const req = new NextRequest("http://localhost/api/admin/users", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fullName: "مستخدم اختباري",
        email: `${roleId}@uniaxistest.local`,
        password: "StrongPassword@123",
        roleId,
      }),
    });

    const res = await POST(req, { params: Promise.resolve({}) });
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.user.role_id).toBe(roleId);
    expect(mockCreateUser).toHaveBeenCalledWith({
      actorId: "admin-actor-1",
      fullName: "مستخدم اختباري",
      email: `${roleId}@uniaxistest.local`,
      password: "StrongPassword@123",
      roleId,
    });
  });

  it("POST فشل: يرفض تكرار البريد الإلكتروني (409 CONFLICT)", async () => {
    mockCreateUser.mockRejectedValue(
      new AppError("CONFLICT", { message: "البريد الإلكتروني مستخدم مسبقاً." }),
    );

    const req = new NextRequest("http://localhost/api/admin/users", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fullName: "مستخدم مكرر",
        email: "dup@uniaxistest.local",
        password: "StrongPassword@123",
        roleId: "student",
      }),
    });

    const res = await POST(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(409);
  });

  it("POST حدّية: يمرر سلاسل فارغة عند غياب الحقول غير النصية ويسمح للخدمة بإرجاع 422", async () => {
    mockCreateUser.mockRejectedValue(
      validationError([{ field: "email", code: "REQUIRED", message: "البريد مطلوب" }]),
    );

    const req = new NextRequest("http://localhost/api/admin/users", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fullName: 123, email: null, password: true }),
    });

    const res = await POST(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(422);
    expect(mockCreateUser).toHaveBeenCalledWith({
      actorId: "admin-actor-1",
      fullName: "",
      email: "",
      password: "",
      roleId: undefined,
    });
  });
});

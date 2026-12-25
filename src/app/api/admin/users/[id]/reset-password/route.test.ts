import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../../_auth", () => ({
  requireAdminActor: vi.fn(),
}));

vi.mock("@/services/user.service", () => ({
  resetUserPassword: vi.fn(),
}));

import { requireAdminActor } from "../../_auth";
import { resetUserPassword } from "@/services/user.service";
import { validationError } from "@/lib/errors/app-error";
import { POST } from "./route";

const mockRequireAdmin = vi.mocked(requireAdminActor);
const mockResetPassword = vi.mocked(resetUserPassword);

describe("POST /api/admin/users/[id]/reset-password", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAdmin.mockResolvedValue("admin-actor-1");
  });

  it("نجاح: يعيد تعيين كلمة المرور عند تمرير كلمة مرور صالحة", async () => {
    mockResetPassword.mockResolvedValue({ ok: true, userId: "u-1" } as never);

    const req = new NextRequest("http://localhost/api/admin/users/u-1/reset-password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ newPassword: "NewStrongPassword@2026" }),
    });

    const res = await POST(req, { params: Promise.resolve({ id: "u-1" }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(mockResetPassword).toHaveBeenCalledWith({
      actorId: "admin-actor-1",
      userId: "u-1",
      newPassword: "NewStrongPassword@2026",
    });
  });

  it("فشل/حدّية: يمرر سلسلة فارغة إذا غاب الحقل newPassword وترجع الخدمة 422", async () => {
    mockResetPassword.mockRejectedValue(
      validationError([{ field: "newPassword", code: "TOO_SHORT", message: "كلمة المرور قصيرة" }]),
    );

    const req = new NextRequest("http://localhost/api/admin/users/u-1/reset-password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });

    const res = await POST(req, { params: Promise.resolve({ id: "u-1" }) });
    expect(res.status).toBe(422);
    expect(mockResetPassword).toHaveBeenCalledWith({
      actorId: "admin-actor-1",
      userId: "u-1",
      newPassword: "",
    });
  });
});

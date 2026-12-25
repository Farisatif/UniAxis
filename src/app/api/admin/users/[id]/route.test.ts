import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../_auth", () => ({
  requireAdminActor: vi.fn(),
}));

vi.mock("@/services/user.service", () => ({
  updateUser: vi.fn(),
}));

import { requireAdminActor } from "../_auth";
import { updateUser } from "@/services/user.service";
import { AppError } from "@/lib/errors/app-error";
import { PATCH } from "./route";

const mockRequireAdmin = vi.mocked(requireAdminActor);
const mockUpdateUser = vi.mocked(updateUser);

describe("PATCH /api/admin/users/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAdmin.mockResolvedValue("admin-actor-1");
  });

  it("نجاح: يحدّث الاسم والبريد الإلكتروني للمستخدم", async () => {
    mockUpdateUser.mockResolvedValue({
      id: "u-1",
      full_name: "اسم محدّث",
      email: "updated@uniaxistest.local",
    } as never);

    const req = new NextRequest("http://localhost/api/admin/users/u-1", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fullName: "اسم محدّث", email: "updated@uniaxistest.local" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "u-1" }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.user.full_name).toBe("اسم محدّث");
    expect(mockUpdateUser).toHaveBeenCalledWith({
      actorId: "admin-actor-1",
      userId: "u-1",
      fullName: "اسم محدّث",
      email: "updated@uniaxistest.local",
    });
  });

  it("فشل: يرفض تحديث البريد إلى بريد مستخدم مسبقاً (409 CONFLICT)", async () => {
    mockUpdateUser.mockRejectedValue(
      new AppError("CONFLICT", { message: "البريد الإلكتروني مستخدم مسبقاً." }),
    );

    const req = new NextRequest("http://localhost/api/admin/users/u-1", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "existing@uniaxistest.local" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "u-1" }) });
    expect(res.status).toBe(409);
  });

  it("حدّية: يمرر undefined عند عدم إرسال الحقول الاختيارية أو كونها غير نصية", async () => {
    mockUpdateUser.mockResolvedValue({ id: "u-1" } as never);

    const req = new NextRequest("http://localhost/api/admin/users/u-1", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fullName: 999 }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "u-1" }) });
    expect(res.status).toBe(200);
    expect(mockUpdateUser).toHaveBeenCalledWith({
      actorId: "admin-actor-1",
      userId: "u-1",
      fullName: undefined,
      email: undefined,
    });
  });
});

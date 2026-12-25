import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../../_auth", () => ({
  requireAdminActor: vi.fn(),
}));

vi.mock("@/services/user.service", () => ({
  setUserStatus: vi.fn(),
}));

import { requireAdminActor } from "../../_auth";
import { setUserStatus } from "@/services/user.service";
import { AppError } from "@/lib/errors/app-error";
import { PATCH } from "./route";

const mockRequireAdmin = vi.mocked(requireAdminActor);
const mockSetUserStatus = vi.mocked(setUserStatus);

describe("PATCH /api/admin/users/[id]/status", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAdmin.mockResolvedValue("admin-actor-1");
  });

  it("نجاح: يعطّل الحساب (disabled)", async () => {
    mockSetUserStatus.mockResolvedValue({ userId: "u-1", status: "disabled" } as never);

    const req = new NextRequest("http://localhost/api/admin/users/u-1/status", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "disabled" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "u-1" }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe("disabled");
    expect(mockSetUserStatus).toHaveBeenCalledWith({
      actorId: "admin-actor-1",
      userId: "u-1",
      status: "disabled",
    });
  });

  it("نجاح: يعيد تفعيل الحساب (active)", async () => {
    mockSetUserStatus.mockResolvedValue({ userId: "u-1", status: "active" } as never);

    const req = new NextRequest("http://localhost/api/admin/users/u-1/status", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "active" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "u-1" }) });
    expect(res.status).toBe(200);
    expect(mockSetUserStatus).toHaveBeenCalledWith({
      actorId: "admin-actor-1",
      userId: "u-1",
      status: "active",
    });
  });

  it("فشل/حدّية: يرفض أي قيمة حالة غير active أو disabled بـ 422 دون استدعاء الخدمة", async () => {
    const req = new NextRequest("http://localhost/api/admin/users/u-1/status", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "suspended" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "u-1" }) });
    expect(res.status).toBe(422);
    expect(mockSetUserStatus).not.toHaveBeenCalled();
  });

  it("فشل: يرجع 404 إذا لم يوجد المستخدم", async () => {
    mockSetUserStatus.mockRejectedValue(
      new AppError("NOT_FOUND", { message: "المستخدم غير موجود" }),
    );

    const req = new NextRequest("http://localhost/api/admin/users/missing/status", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "disabled" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "missing" }) });
    expect(res.status).toBe(404);
  });
});

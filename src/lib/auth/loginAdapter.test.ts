import { describe, expect, it, vi, afterEach } from "vitest";
import { LoginApiError, login, type LoginSuccess } from "./loginAdapter";

afterEach(() => {
  vi.unstubAllGlobals();
});

function mockFetchResponse(init: { ok: boolean; status: number; body: unknown }) {
  return vi.fn().mockResolvedValue({
    ok: init.ok,
    status: init.status,
    json: async () => init.body,
  });
}

const successBody: LoginSuccess = {
  token: "real-token-123",
  user: {
    id: "user-1",
    email: "teacher@uniaxis.edu",
    name: "دكتور تجريبي",
    roles: [{ id: "role-1", name: "faculty" }],
    departments: [{ id: "dept-1", name: "علوم الحاسب" }],
  },
};

describe("محوّل تسجيل الدخول — ربط حقيقي بخدمة الخادم", () => {
  it("يرسل POST إلى /api/auth/login بالجسم { email, password } ويعيد النجاح بعقد الخدمة", async () => {
    const fetchMock = mockFetchResponse({
      ok: true,
      status: 200,
      body: successBody,
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await login({ email: "teacher@uniaxis.edu", password: "secret" }, "");
    expect(result).toEqual(successBody);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/login",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          email: "teacher@uniaxis.edu",
          password: "secret",
        }),
      }),
    );
  });

  it("يقلّم فراغات البريد قبل الإرسال", async () => {
    const fetchMock = mockFetchResponse({
      ok: true,
      status: 200,
      body: successBody,
    });
    vi.stubGlobal("fetch", fetchMock);

    await login({ email: "  teacher@uniaxis.edu ", password: "secret" }, "");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/login",
      expect.objectContaining({
        body: JSON.stringify({
          email: "teacher@uniaxis.edu",
          password: "secret",
        }),
      }),
    );
  });

  it("يستخدم NEXT_PUBLIC_API_BASE_URL كبادئة عند تمريره", async () => {
    const fetchMock = mockFetchResponse({
      ok: true,
      status: 200,
      body: successBody,
    });
    vi.stubGlobal("fetch", fetchMock);

    await login({ email: "teacher@uniaxis.edu", password: "secret" }, "https://api.example.com");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.example.com/api/auth/login",
      expect.anything(),
    );
  });

  it("خطأ 401 بالغلاف الموحد يمرّر رمز INVALID_CREDENTIALS", async () => {
    const fetchMock = mockFetchResponse({
      ok: false,
      status: 401,
      body: {
        success: false,
        error: {
          code: "INVALID_CREDENTIALS",
          httpStatus: 401,
          message: "بيانات الدخول غير صحيحة",
        },
        requestId: "req-1",
      },
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(login({ email: "a@b.edu", password: "wrong" }, "")).rejects.toMatchObject({
      code: "INVALID_CREDENTIALS",
    });
    await expect(login({ email: "a@b.edu", password: "wrong" }, "")).rejects.toBeInstanceOf(
      LoginApiError,
    );
  });

  it("حساب معطّل 403 يمرّر ACCOUNT_DISABLED ومعدل زائد 429 يمرّر RATE_LIMITED", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetchResponse({
        ok: false,
        status: 403,
        body: {
          success: false,
          error: { code: "ACCOUNT_DISABLED", httpStatus: 403, message: "x" },
          requestId: "req-2",
        },
      }),
    );
    await expect(login({ email: "a@b.edu", password: "p" }, "")).rejects.toMatchObject({
      code: "ACCOUNT_DISABLED",
    });

    vi.stubGlobal(
      "fetch",
      mockFetchResponse({
        ok: false,
        status: 429,
        body: {
          success: false,
          error: { code: "RATE_LIMITED", httpStatus: 429, message: "x" },
          requestId: "req-3",
        },
      }),
    );
    await expect(login({ email: "a@b.edu", password: "p" }, "")).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
  });

  it("استجابة نجاح لا تطابق العقد (role بدل roles) تُرفض INVALID_RESPONSE", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetchResponse({
        ok: true,
        status: 200,
        body: {
          token: "t",
          user: { id: "u", email: "a@b.edu", name: "n", role: "admin" },
        },
      }),
    );
    await expect(login({ email: "a@b.edu", password: "p" }, "")).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("فشل الشبكة يعيد NETWORK_ERROR", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    await expect(login({ email: "a@b.edu", password: "p" }, "")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
  });
});

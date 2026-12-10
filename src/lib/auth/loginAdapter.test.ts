import { describe, expect, it, vi, afterEach } from "vitest";
import {
  LoginApiError,
  MOCK_DEMO_EMAIL,
  MOCK_DEMO_PASSWORD,
  MOCK_DEMO_USER,
  login,
  loginViaApi,
  type LoginSuccess,
} from "./loginAdapter";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("المحوّل التجريبي (Mock) لتسجيل الدخول", () => {
  it("ينجح بالحساب التجريبي ويعيد { token, user } بالشكل المعتمد", async () => {
    const result = await login({
      email: MOCK_DEMO_EMAIL,
      password: MOCK_DEMO_PASSWORD,
    });
    expect(result.token).toMatch(/^mock-token-/);
    expect(result.user).toEqual(MOCK_DEMO_USER);
    expect(result.user).toEqual({
      id: "00000000-0000-0000-0000-000000000001",
      email: "demo@uniaxis.edu",
      name: "مستخدم تجريبي",
      role: "admin",
    });
  });

  it("يقبل البريد التجريبي مع فراغات أو أحرف كبيرة حوله", async () => {
    const result = await login({
      email: "  DEMO@UniAxis.edu ",
      password: MOCK_DEMO_PASSWORD,
    });
    expect(result.user.email).toBe(MOCK_DEMO_EMAIL);
  });

  it("يصدر رمزًا مختلفًا في كل دخول ناجح", async () => {
    const first = await login({
      email: MOCK_DEMO_EMAIL,
      password: MOCK_DEMO_PASSWORD,
    });
    const second = await login({
      email: MOCK_DEMO_EMAIL,
      password: MOCK_DEMO_PASSWORD,
    });
    expect(first.token).not.toBe(second.token);
  });

  it("كلمة المرور الخاطئة تعيد INVALID_CREDENTIALS دون تمييز", async () => {
    await expect(
      login({ email: MOCK_DEMO_EMAIL, password: "كلمة-خاطئة" }),
    ).rejects.toMatchObject({
      code: "INVALID_CREDENTIALS",
      message: "بيانات الدخول غير صحيحة",
    });
    await expect(
      login({ email: MOCK_DEMO_EMAIL, password: "كلمة-خاطئة" }),
    ).rejects.toBeInstanceOf(LoginApiError);
  });

  it("البريد غير المسجل يعيد الرمز والرسالة نفسيهما — دون تمييز عن كلمة المرور الخاطئة", async () => {
    async function captureError(promise: Promise<unknown>): Promise<LoginApiError> {
      try {
        await promise;
      } catch (err) {
        return err as LoginApiError;
      }
      throw new Error("expected login to reject");
    }
    const [a, b] = await Promise.all([
      captureError(
        login({ email: MOCK_DEMO_EMAIL, password: "كلمة-خاطئة" }),
      ),
      captureError(
        login({ email: "nobody@uniaxis.edu", password: MOCK_DEMO_PASSWORD }),
      ),
    ]);
    expect(a.code).toBe(b.code);
    expect(a.message).toBe(b.message);
    expect(a.code).toBe("INVALID_CREDENTIALS");
    expect(a.message).toBe("بيانات الدخول غير صحيحة");
  });
});

describe("الربط الحقيقي loginViaApi (لنظام المصادقة 5.2 — غير مستخدم بعد)", () => {
  function mockFetchResponse(init: {
    ok: boolean;
    status: number;
    body: unknown;
  }) {
    return vi.fn().mockResolvedValue({
      ok: init.ok,
      status: init.status,
      json: async () => init.body,
    });
  }

  it("يرسل POST إلى /api/auth/login بالجسم { email, password } ويعيد النجاح كما هو", async () => {
    const success: LoginSuccess = {
      token: "real-token-123",
      user: {
        id: "user-1",
        email: "teacher@uniaxis.edu",
        name: "دكتور تجريبي",
        role: "faculty",
      },
    };
    const fetchMock = mockFetchResponse({ ok: true, status: 200, body: success });
    vi.stubGlobal("fetch", fetchMock);

    const result = await loginViaApi(
      { email: "teacher@uniaxis.edu", password: "secret" },
      "",
    );
    expect(result).toEqual(success);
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

  it("يستخدم NEXT_PUBLIC_API_BASE_URL كبادئة عند تمريره", async () => {
    const fetchMock = mockFetchResponse({
      ok: true,
      status: 200,
      body: {
        token: "t",
        user: { id: "u", email: "a@b.edu", name: "n", role: "admin" },
      },
    });
    vi.stubGlobal("fetch", fetchMock);

    await loginViaApi(
      { email: "a@b.edu", password: "p" },
      "https://api.example.com",
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.example.com/api/auth/login",
      expect.anything(),
    );
  });

  it("خطأ 401 يمرّر رمز INVALID_CREDENTIALS كما ورد في جسم الاستجابة", async () => {
    const fetchMock = mockFetchResponse({
      ok: false,
      status: 401,
      body: { code: "INVALID_CREDENTIALS", message: "Invalid credentials" },
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      loginViaApi({ email: "a@b.edu", password: "wrong" }, ""),
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    await expect(
      loginViaApi({ email: "a@b.edu", password: "wrong" }, ""),
    ).rejects.toBeInstanceOf(LoginApiError);
  });

  it("فشل الشبكة يعيد NETWORK_ERROR", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    await expect(
      loginViaApi({ email: "a@b.edu", password: "p" }, ""),
    ).rejects.toMatchObject({ code: "NETWORK_ERROR" });
  });
});

import { describe, expect, it, vi } from "vitest";
import { createStudentApi, StudentApiError } from "./studentApi";

/** عميل API الطلاب: غلاف موحد، ترويسة مصادقة، وأخطاء حقول من 422. */
describe("studentApi", () => {
  it("يقرأ القائمة من غلاف النجاح ويرسل رمز الدخول", async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) =>
      Response.json({
        success: true,
        code: "OK",
        message: "تم",
        data: [{ id: "s1", student_number: "2024001", academic_status: "active" }],
        meta: { requestId: "r1", timestamp: "2026-12-24T00:00:00Z", total: 1 },
      }),
    );
    const api = createStudentApi(fetchFn as unknown as typeof fetch);
    const rows = await api.list("token-123");
    expect(rows).toHaveLength(1);
    const init = fetchFn.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer token-123");
  });

  it("يحوّل 422 إلى أخطاء حقول", async () => {
    const fetchFn = vi.fn(async () =>
      Response.json(
        {
          success: false,
          error: {
            code: "VALIDATION_FAILED",
            httpStatus: 422,
            message: "بعض البيانات غير صحيحة",
            details: [
              { field: "student_number", code: "REQUIRED", message: "الرقم الجامعي مطلوب." },
            ],
          },
          requestId: "r2",
        },
        { status: 422 },
      ),
    );
    const api = createStudentApi(fetchFn as unknown as typeof fetch);
    await expect(api.create("t", { student_number: "" })).rejects.toMatchObject({
      httpStatus: 422,
      fieldErrors: { student_number: "الرقم الجامعي مطلوب." },
    } satisfies Partial<StudentApiError>);
  });
});

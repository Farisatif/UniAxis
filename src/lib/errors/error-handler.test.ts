import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as healthGET } from "@/app/api/health/route";
import { GET as notFoundGET, POST as notFoundPOST } from "@/app/api/[...not-found]/route";
import { conflict, notFound, validationError } from "./app-error";
import {
  buildErrorResponse,
  createdResponse,
  noContentResponse,
  successResponse,
  withErrorHandler,
} from "./error-handler";
import { REQUEST_ID_HEADER } from "./request-id";

afterEach(() => {
  vi.restoreAllMocks();
});

function request(url: string, init?: ConstructorParameters<typeof NextRequest>[1]): NextRequest {
  return new NextRequest(url, init);
}

describe("withErrorHandler — سيناريوهات §3.5", () => {
  it("خطأ تحقق ببيانات ناقصة يعيد 422 بالغلاف وdetails لكل حقل", async () => {
    const handler = withErrorHandler(async () => {
      throw validationError([
        { field: "courseId", code: "REQUIRED", message: "المقرر مطلوب." },
        { field: "title", code: "REQUIRED", message: "العنوان مطلوب." },
      ]);
    });
    const response = await handler(request("http://localhost/api/courses", { method: "POST" }), {
      params: Promise.resolve({}),
    });
    expect(response.status).toBe(422);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.success).toBe(false);
    const error = body.error as Record<string, unknown>;
    expect(error.code).toBe("VALIDATION_FAILED");
    expect(error.httpStatus).toBe(422);
    expect(error.message).toBe(
      "بعض البيانات المدخلة غير صحيحة. راجع الحقول المحددة وحاول مرة أخرى.",
    );
    expect(error.details).toEqual([
      { field: "courseId", code: "REQUIRED", message: "المقرر مطلوب." },
      { field: "title", code: "REQUIRED", message: "العنوان مطلوب." },
    ]);
    expect(body.requestId).toMatch(/^req_/);
    expect(response.headers.get(REQUEST_ID_HEADER)).toBe(body.requestId);
  });

  it("طلب مورد غير موجود يعيد 404 NOT_FOUND بالغلاف", async () => {
    const handler = withErrorHandler(async () => {
      throw notFound();
    });
    const response = await handler(request("http://localhost/api/courses/nope"), {
      params: Promise.resolve({}),
    });
    expect(response.status).toBe(404);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.success).toBe(false);
    const error = body.error as Record<string, unknown>;
    expect(error.code).toBe("NOT_FOUND");
    expect(error.httpStatus).toBe(404);
    expect(error.message).toBe("العنصر المطلوب غير موجود.");
    expect(error.details).toBeUndefined();
  });

  it("خطأ غير متوقع متعمَّد يعيد 500 INTERNAL_ERROR بلا أي تفاصيل داخلية في الجسم", async () => {
    const handler = withErrorHandler(async () => {
      throw new Error("select * from courses failed: connection reset");
    });
    const response = await handler(request("http://localhost/api/courses"), {
      params: Promise.resolve({}),
    });
    expect(response.status).toBe(500);
    const body = (await response.json()) as Record<string, unknown>;
    const error = body.error as Record<string, unknown>;
    expect(error.code).toBe("INTERNAL_ERROR");
    expect(error.httpStatus).toBe(500);
    expect(error.message).toBe("حدث خطأ غير متوقع. حاول لاحقاً، وتواصل مع الدعم إذا تكرر.");
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("stack");
    expect(serialized).not.toContain("select");
    expect(serialized).not.toContain("courses");
    expect(serialized).not.toContain("connection reset");
  });

  it("الخطأ غير المتوقع يُسجَّل داخلياً مع stack ويربطه requestId", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      lines.push(String(args[0]));
    });
    const handler = withErrorHandler(async () => {
      throw new Error("deliberate boom");
    });
    const response = await handler(request("http://localhost/api/courses"), {
      params: Promise.resolve({}),
    });
    const body = (await response.json()) as Record<string, unknown>;
    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0]) as Record<string, unknown>;
    expect(entry.code).toBe("INTERNAL_ERROR");
    expect(entry.level).toBe("error");
    expect(entry.requestId).toBe(body.requestId);
    expect(typeof entry.stack).toBe("string");
  });

  it("الخادم يواصل خدمة الطلبات الصحيحة بعد الأخطاء", async () => {
    const failing = withErrorHandler(async () => {
      throw notFound();
    });
    const succeeding = withErrorHandler(async () => {
      return successResponse({ ok: true });
    });
    const first = await failing(request("http://localhost/api/courses/nope"), {
      params: Promise.resolve({}),
    });
    expect(first.status).toBe(404);
    const second = await succeeding(request("http://localhost/api/health"), {
      params: Promise.resolve({}),
    });
    expect(second.status).toBe(200);
    const body = (await second.json()) as Record<string, unknown>;
    expect(body.success).toBe(true);
  });

  it("يلتقط الأخطاء المتزامنة وغير المتزامنة معاً", async () => {
    const syncHandler = withErrorHandler(() => {
      throw conflict();
    });
    const syncResponse = await syncHandler(request("http://localhost/api/courses"), {
      params: Promise.resolve({}),
    });
    expect(syncResponse.status).toBe(409);

    const asyncHandler = withErrorHandler(async () => {
      await Promise.resolve();
      throw conflict();
    });
    const asyncResponse = await asyncHandler(request("http://localhost/api/courses"), {
      params: Promise.resolve({}),
    });
    expect(asyncResponse.status).toBe(409);
  });

  it("JSON مكسور بنيوياً يعيد 400 BAD_REQUEST", async () => {
    const handler = withErrorHandler(async (req) => {
      await req.json();
      return successResponse({});
    });
    const response = await handler(
      request("http://localhost/api/courses", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not json",
      }),
      { params: Promise.resolve({}) },
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as Record<string, unknown>;
    const error = body.error as Record<string, unknown>;
    expect(error.code).toBe("BAD_REQUEST");
    expect(error.message).toBe("الطلب غير صحيح. تحقق من البيانات وأعد المحاولة.");
  });

  it("يحافظ على requestId الوارد في الترويسة في الجسم والاستجابة", async () => {
    const handler = withErrorHandler(async () => {
      throw notFound();
    });
    const response = await handler(
      request("http://localhost/api/courses/nope", {
        headers: { [REQUEST_ID_HEADER]: "req_from-client-9" },
      }),
      { params: Promise.resolve({}) },
    );
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.requestId).toBe("req_from-client-9");
    expect(response.headers.get(REQUEST_ID_HEADER)).toBe("req_from-client-9");
  });

  it("يسجّل معرّف المستخدم من getUserId، وanonymous عند غيابه", async () => {
    const warnLines: string[] = [];
    vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
      warnLines.push(String(args[0]));
    });
    const withUser = withErrorHandler(
      async () => {
        throw notFound();
      },
      { getUserId: () => "user-7" },
    );
    await withUser(request("http://localhost/api/courses/nope"), { params: Promise.resolve({}) });
    expect(JSON.parse(warnLines[0]).user).toBe("user-7");

    const anonymous = withErrorHandler(async () => {
      throw notFound();
    });
    await anonymous(request("http://localhost/api/courses/nope"), { params: Promise.resolve({}) });
    expect(JSON.parse(warnLines[1]).user).toBe("anonymous");
  });

  it("السجلات لا تحتوي كلمات مرور أو رموزاً حتى لو وردت في الخطأ", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      lines.push(String(args[0]));
    });
    const handler = withErrorHandler(async () => {
      throw new Error("login failed password=hunter2 token=abc123");
    });
    await handler(request("http://localhost/api/auth/login", { method: "POST" }), {
      params: Promise.resolve({}),
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("hunter2");
    expect(lines[0]).not.toContain("abc123");
  });
});

describe("دوال النجاح بالغلاف الموحد", () => {
  it("successResponse تعيد 200 OK بالغلاف وmeta", async () => {
    const response = successResponse(
      { id: "1" },
      { requestId: "req_test-2", pagination: { total: 42, page: 1, pageSize: 20 } },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get(REQUEST_ID_HEADER)).toBe("req_test-2");
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.success).toBe(true);
    expect(body.code).toBe("OK");
    expect(body.message).toBe("تم تنفيذ الطلب بنجاح.");
    expect(body.data).toEqual({ id: "1" });
    const meta = body.meta as Record<string, unknown>;
    expect(meta.requestId).toBe("req_test-2");
    expect(meta.total).toBe(42);
    expect(meta.page).toBe(1);
    expect(meta.pageSize).toBe(20);
    expect(Date.parse(meta.timestamp as string)).not.toBeNaN();
  });

  it("createdResponse تعيد 201 CREATED بالغلاف", async () => {
    const response = createdResponse({ id: "2" });
    expect(response.status).toBe(201);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.code).toBe("CREATED");
    expect(body.message).toBe("تم الإنشاء بنجاح.");
  });

  it("noContentResponse تعيد 204 بلا جسم إطلاقاً", async () => {
    const response = noContentResponse();
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
  });
});

describe("buildErrorResponse", () => {
  it("يبني استجابة خطأ موحدة مباشرة من خطأ معروف", async () => {
    const response = buildErrorResponse(notFound(), {
      requestId: "req_direct-1",
      method: "GET",
      path: "/api/x",
    });
    expect(response.status).toBe(404);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.requestId).toBe("req_direct-1");
  });
});

describe("التبني في المسارات الحالية", () => {
  it("مسار /api/health يعمل كما قبل عبر الغلاف", async () => {
    const response = await healthGET(request("http://localhost/api/health"), {
      params: Promise.resolve({}),
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.service).toBe("uniaxis-backend");
    expect(body.status).toBe("ok");
    expect(body.version).toBe("0.1.0");
    expect(response.headers.get(REQUEST_ID_HEADER)).toMatch(/^req_/);
  });

  it("مسار التقاط يعيد 404 NOT_FOUND بالغلاف لكل الطرق", async () => {
    const getResponse = await notFoundGET(request("http://localhost/api/unknown-path"));
    expect(getResponse.status).toBe(404);
    const getBody = (await getResponse.json()) as Record<string, unknown>;
    const getError = getBody.error as Record<string, unknown>;
    expect(getError.code).toBe("NOT_FOUND");
    expect(getError.httpStatus).toBe(404);

    const postResponse = await notFoundPOST(
      request("http://localhost/api/unknown-path", { method: "POST" }),
    );
    expect(postResponse.status).toBe(404);
    const postBody = (await postResponse.json()) as Record<string, unknown>;
    expect((postBody.error as Record<string, unknown>).code).toBe("NOT_FOUND");
  });
});

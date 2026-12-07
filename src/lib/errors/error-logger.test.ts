import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError, notFound, validationError } from "./app-error";
import { logError, sanitizeLogText } from "./error-logger";

const baseContext = {
  requestId: "req_test-1",
  method: "POST",
  path: "/api/courses",
};

afterEach(() => {
  vi.restoreAllMocks();
});

/** التقاط سطور JSON المسجلة في استدعاء console واحد. */
function captureConsole(method: "warn" | "error") {
  const lines: string[] = [];
  vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
    lines.push(String(args[0]));
  });
  return lines;
}

describe("logError", () => {
  it("يسجّل الخطأ التشغيلي المتوقع عبر console.warn بسطر JSON واحد", () => {
    const lines = captureConsole("warn");
    logError(
      validationError([{ field: "courseId", code: "REQUIRED", message: "المقرر مطلوب." }]),
      baseContext,
    );
    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0]) as Record<string, unknown>;
    expect(entry.level).toBe("warn");
    expect(entry.requestId).toBe("req_test-1");
    expect(entry.method).toBe("POST");
    expect(entry.path).toBe("/api/courses");
    expect(entry.user).toBe("anonymous");
    expect(entry.code).toBe("VALIDATION_FAILED");
    expect(entry.httpStatus).toBe(422);
    expect(entry.message).toBe(
      "بعض البيانات المدخلة غير صحيحة. راجع الحقول المحددة وحاول مرة أخرى.",
    );
    expect(entry.timestamp).toBeDefined();
    // لا stack للخطأ المتوقع.
    expect(entry.stack).toBeUndefined();
    expect(entry.errorName).toBeUndefined();
  });

  it("يسجّل معرّف المستخدم عند توفره بدل anonymous", () => {
    const lines = captureConsole("warn");
    logError(notFound(), { ...baseContext, userId: "user-42" });
    const entry = JSON.parse(lines[0]) as Record<string, unknown>;
    expect(entry.user).toBe("user-42");
  });

  it("يسجّل الخطأ غير المتوقع عبر console.error مع اسم الخطأ وstack", () => {
    const lines = captureConsole("error");
    const boom = new Error("database connection failed");
    logError(boom, baseContext);
    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0]) as Record<string, unknown>;
    expect(entry.level).toBe("error");
    expect(entry.code).toBe("INTERNAL_ERROR");
    expect(entry.httpStatus).toBe(500);
    expect(entry.errorName).toBe("Error");
    expect(typeof entry.stack).toBe("string");
  });

  it("لا يسجّل أجسام الطلبات ولا الترويسات أبداً", () => {
    const lines = captureConsole("error");
    logError(new Error("boom"), baseContext);
    const entry = JSON.parse(lines[0]) as Record<string, unknown>;
    expect(entry.body).toBeUndefined();
    expect(entry.headers).toBeUndefined();
    expect(Object.keys(entry).sort()).toEqual(
      [
        "code",
        "errorName",
        "httpStatus",
        "level",
        "message",
        "method",
        "path",
        "requestId",
        "stack",
        "timestamp",
        "user",
      ].sort(),
    );
  });

  it("يعقّم كلمات المرور والرموز من النصوص قبل تسجيلها", () => {
    expect(sanitizeLogText("login failed password=hunter2 for user")).not.toContain("hunter2");
    expect(sanitizeLogText("auth token=abc123xyz failed")).not.toContain("abc123xyz");
    expect(sanitizeLogText("api_key=sk-live-999")).not.toContain("sk-live-999");
    expect(sanitizeLogText("Authorization: Bearer secret-token-1")).not.toContain("secret-token-1");
  });

  it("السجل نفسه لا يحتوي كلمة مرور أو رمزاً حتى لو وردا في رسالة الخطأ", () => {
    const lines = captureConsole("error");
    logError(new Error("query failed password=hunter2 token=abc123"), baseContext);
    expect(lines[0]).not.toContain("hunter2");
    expect(lines[0]).not.toContain("abc123");
    expect(lines[0]).toContain("[REDACTED]");
  });

  it("AppError بخطأ 500 يُسجَّل عبر console.error لا warn", () => {
    const warnLines = captureConsole("warn");
    const errorLines = captureConsole("error");
    logError(new AppError("INTERNAL_ERROR"), baseContext);
    expect(warnLines).toHaveLength(0);
    expect(errorLines).toHaveLength(1);
    const entry = JSON.parse(errorLines[0]) as Record<string, unknown>;
    expect(entry.level).toBe("error");
  });
});

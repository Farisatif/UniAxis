import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LOGIN_RATE_LIMIT,
  __clearAllAttemptsForTests,
  isLocked,
  normalizeEmail,
  recordFailure,
  resetAttempts,
} from "./rateLimit";

describe("تقييد محاولات الدخول (src/lib/auth/rateLimit.ts)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    __clearAllAttemptsForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    __clearAllAttemptsForTests();
  });

  it("1. التطبيع: تقليم + أحرف صغيرة — نفس البريد بأشكال مختلفة عدّاد واحد", () => {
    expect(normalizeEmail("  Login.Test@Alnasser.edu.ye ")).toBe(
      "login.test@alnasser.edu.ye",
    );
    recordFailure("Login.Test@Alnasser.edu.ye");
    expect(isLocked("login.test@alnasser.edu.ye")).toBe(false);
    expect(isLocked("  LOGIN.TEST@ALNASSER.EDU.YE")).toBe(false);
  });

  it("2. أربع محاولات فاشلة لا توقف", () => {
    for (let i = 0; i < 4; i++) {
      recordFailure("a@alnasser.edu.ye");
    }
    expect(isLocked("a@alnasser.edu.ye")).toBe(false);
  });

  it("3. المحاولة الفاشلة الخامسة خلال 15 دقيقة توقف 15 دقيقة", () => {
    for (let i = 0; i < 5; i++) {
      recordFailure("a@alnasser.edu.ye");
    }
    expect(isLocked("a@alnasser.edu.ye")).toBe(true);
    // بعد 14 دقيقة ما زال موقوفًا.
    vi.advanceTimersByTime(14 * 60 * 1000);
    expect(isLocked("a@alnasser.edu.ye")).toBe(true);
  });

  it("4. فك الإيقاف بعد 15 دقيقة كاملة", () => {
    for (let i = 0; i < 5; i++) {
      recordFailure("a@alnasser.edu.ye");
    }
    expect(isLocked("a@alnasser.edu.ye")).toBe(true);
    vi.advanceTimersByTime(LOGIN_RATE_LIMIT.lockMs + 1000);
    expect(isLocked("a@alnasser.edu.ye")).toBe(false);
    // بعد فك الإيقاف يبدأ العدّاد من جديد: فشل واحد لا يوقف.
    recordFailure("a@alnasser.edu.ye");
    expect(isLocked("a@alnasser.edu.ye")).toBe(false);
  });

  it("5. النجاح يصفّر العدّاد: 4 فاشلة ثم نجاح ثم 4 فاشلة لا توقف", () => {
    for (let i = 0; i < 4; i++) {
      recordFailure("a@alnasser.edu.ye");
    }
    resetAttempts("a@alnasser.edu.ye");
    for (let i = 0; i < 4; i++) {
      recordFailure("a@alnasser.edu.ye");
    }
    expect(isLocked("a@alnasser.edu.ye")).toBe(false);
  });

  it("6. المحاولات الفاشلة الأقدم من نافذة 15 دقيقة لا تُحتسب", () => {
    for (let i = 0; i < 4; i++) {
      recordFailure("a@alnasser.edu.ye");
    }
    vi.advanceTimersByTime(LOGIN_RATE_LIMIT.windowMs + 1000);
    recordFailure("a@alnasser.edu.ye");
    expect(isLocked("a@alnasser.edu.ye")).toBe(false);
  });

  it("7. الإيقاف خاص بالبريد: إيقاف بريد لا يوقف بريدًا آخر", () => {
    for (let i = 0; i < 5; i++) {
      recordFailure("a@alnasser.edu.ye");
    }
    expect(isLocked("a@alnasser.edu.ye")).toBe(true);
    expect(isLocked("b@alnasser.edu.ye")).toBe(false);
  });
});

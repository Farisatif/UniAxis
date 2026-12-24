import crypto from "crypto";
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { hashToken, signAuthToken, signTokenPayload, verifyAuthToken } from "./sessionStore";

/**
 * طبقة الرموز بعد انتقال مخزن الجلسات إلى قاعدة البيانات (قرار المدير
 * 19 ديسمبر 2026): التوقيع والتحقق والتجزئة فقط — دورة الحياة في
 * sessionService.test.ts.
 *
 * بوابة السرّ (موجة إصلاح المدير 2026-12-13): لا قيمة احتياطية مكتوبة.
 * بلا AUTH_SECRET يفشل التوقيع مغلقًا ويُرفض كل رمز — بما فيه رمز مزوّر
 * بالسرّ الحرفي الذي كان منشورًا في المستودع العام.
 */

const ORIGINAL_SECRET = process.env.AUTH_SECRET;

beforeEach(() => {
  delete process.env.AUTH_SECRET;
});

afterEach(() => {
  if (ORIGINAL_SECRET === undefined) {
    delete process.env.AUTH_SECRET;
  } else {
    process.env.AUTH_SECRET = ORIGINAL_SECRET;
  }
});

function forgeToken(secret: string, userId: string, sessionId: string): string {
  const payload = {
    sub: userId,
    sid: sessionId,
    iat: Date.now(),
    exp: Date.now() + 3_600_000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

describe("سرّ توقيع الرموز — بيئة فقط وفشل مغلق", () => {
  it("بلا AUTH_SECRET: التوقيع يرمي خطأ إعداد", () => {
    expect(() => signAuthToken({ userId: "u1", sessionId: "s1" })).toThrow(/AUTH_SECRET/);
    expect(() =>
      signTokenPayload({ sub: "u1", sid: "s1", iat: 1, exp: 2 }),
    ).toThrow(/AUTH_SECRET/);
  });

  it("بلا AUTH_SECRET: رمز مزوّر بالسرّ المنشور سابقًا يُرفض", () => {
    const forged = forgeToken(
      "uniaxis-dev-secret-key-2026",
      "attacker-forged-user",
      "forged-session",
    );
    expect(verifyAuthToken(forged).valid).toBe(false);
  });

  it("مع AUTH_SECRET: رمز مزوّر بالسرّ المنشور سابقًا يُرفض أيضًا", () => {
    process.env.AUTH_SECRET = "test-only-secret-value";
    const forged = forgeToken(
      "uniaxis-dev-secret-key-2026",
      "attacker-forged-user",
      "forged-session",
    );
    expect(verifyAuthToken(forged).valid).toBe(false);
  });
});

describe("توقيع الرموز وتحققها", () => {
  it("توقيع ثم تحقق: صالح وبحمولته كاملة", () => {
    process.env.AUTH_SECRET = "test-only-secret-value";
    const { token, expiresAt } = signAuthToken({ userId: "u1", sessionId: "s1", ttlMs: 60_000 });
    const verified = verifyAuthToken(token);
    expect(verified.valid).toBe(true);
    expect(verified.payload?.sub).toBe("u1");
    expect(verified.payload?.sid).toBe("s1");
    expect(verified.payload?.exp).toBe(expiresAt);
  });

  it("رمز منقضٍ: expired مع الحمولة (أساس تمييز SESSION_EXPIRED)", () => {
    process.env.AUTH_SECRET = "test-only-secret-value";
    const { token } = signAuthToken({ userId: "u1", sessionId: "s1", ttlMs: -10_000 });
    const verified = verifyAuthToken(token);
    expect(verified.valid).toBe(false);
    expect(verified.expired).toBe(true);
    expect(verified.payload?.sid).toBe("s1");
  });

  it("التوقيع حتمي: الحمولة نفسها تعطي الرمز نفسه (أساس إعادة اشتقاق رمز عدم التكرار)", () => {
    process.env.AUTH_SECRET = "test-only-secret-value";
    const payload = { sub: "u1", sid: "s1", iat: 1_700_000_000_000, exp: 1_700_003_600_000 };
    const first = signTokenPayload(payload);
    const second = signTokenPayload({ ...payload });
    expect(second).toBe(first);
    expect(hashToken(first)).toBe(hashToken(second));
  });
});

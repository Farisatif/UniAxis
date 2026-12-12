import crypto from "crypto";
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import {
  createSession,
  isSessionValid,
  revokeCurrentSession,
  signAuthToken,
  verifyAuthToken,
} from "./sessionStore";

/**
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
  });

  it("بلا AUTH_SECRET: رمز مزوّر بالسرّ المنشور سابقًا يُرفض", () => {
    const forged = forgeToken(
      "uniaxis-dev-secret-key-2026",
      "attacker-forged-user",
      "forged-session",
    );
    expect(verifyAuthToken(forged).valid).toBe(false);
    expect(isSessionValid("forged-session", forged)).toBe(false);
    expect(
      revokeCurrentSession({
        sessionId: "forged-session",
        userId: "attacker-forged-user",
        token: forged,
      }).ok,
    ).toBe(false);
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

  it("مع AUTH_SECRET: توقيع وتحقق وإبطال يعملون طرفًا لطرف", () => {
    process.env.AUTH_SECRET = "test-only-secret-value";
    const { token } = createSession({ sessionId: "s-real", userId: "u-real" });
    expect(verifyAuthToken(token).valid).toBe(true);
    expect(isSessionValid("s-real", token)).toBe(true);

    const revoked = revokeCurrentSession({
      sessionId: "s-real",
      userId: "u-real",
      token,
    });
    expect(revoked.ok).toBe(true);
    expect(isSessionValid("s-real", token)).toBe(false);
  });
});

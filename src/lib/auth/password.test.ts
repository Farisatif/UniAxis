import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("تجزئة كلمة المرور scrypt (src/lib/auth/password.ts)", () => {
  it("1. التجزئة بالصيغة المخزنة scrypt$16384$8$1$<saltHex>$<hashHex>، وكلمة المرور الصحيحة تُقبَل", async () => {
    const stored = await hashPassword("correct-password-1");
    expect(stored).toMatch(/^scrypt\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(await verifyPassword("correct-password-1", stored)).toBe(true);
  });

  it("2. كلمة مرور خاطئة تُرفَض", async () => {
    const stored = await hashPassword("correct-password-1");
    expect(await verifyPassword("wrong-password-2", stored)).toBe(false);
  });

  it("3. نفس كلمة المرور بملحين عشوائيين مختلفين تعطي تجزئتين مختلفتين، وكلتاهما تُقبَل", async () => {
    const first = await hashPassword("correct-password-1");
    const second = await hashPassword("correct-password-1");
    expect(first).not.toBe(second);
    expect(await verifyPassword("correct-password-1", first)).toBe(true);
    expect(await verifyPassword("correct-password-1", second)).toBe(true);
  });

  it("4. تجزئة بصيغة غير صالحة تُرفَض بأمان دون رمي خطأ", async () => {
    expect(await verifyPassword("anything", "not-a-hash")).toBe(false);
    expect(await verifyPassword("anything", "scrypt$1$2$3$zz$yy")).toBe(false);
    expect(await verifyPassword("anything", "")).toBe(false);
  });

  it("5. كلمة مرور فارغة تُجزَّأ وتُتحقَّق منها (لا استثناء لقيم الإدخال)", async () => {
    const stored = await hashPassword("");
    expect(await verifyPassword("", stored)).toBe(true);
    expect(await verifyPassword("x", stored)).toBe(false);
  });
});

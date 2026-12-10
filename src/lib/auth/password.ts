import crypto from "crypto";
import { promisify } from "util";

/**
 * تجزئة كلمات المرور والتحقق منها — scrypt غير متزامن (قرار المدير لإعادة
 * تقديم مهمة تسجيل الدخول، 10 ديسمبر 2026).
 *
 * - المعاملات: N=16384 وr=8 وp=1 وkeylen=64، وملح عشوائي 16 بايت لكل كلمة مرور.
 * - الصيغة المخزنة: `scrypt$16384$8$1$<saltHex>$<hashHex>`.
 * - المقارنة بـ crypto.timingSafeEqual مع معالجة آمنة لاختلاف الأطوال.
 * - لا يُخزَّن أو يُسجَّل نص كلمة المرور أبدًا في أي مكان.
 */

export const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, keylen: 64 } as const;

/**
 * النسخة الموعودة من crypto.scrypt — النوع المضمّن في @types/node يلتقط
 * التحميل بلا خيارات، فنصرّح صراحةً بالتحميل ذي الخيارات الأربعة.
 */
const scryptAsync = promisify(crypto.scrypt) as (
  password: crypto.BinaryLike,
  salt: crypto.BinaryLike,
  keylen: number,
  options: crypto.ScryptOptions,
) => Promise<Buffer>;

/** تجزئة كلمة مرور جديدة بملح عشوائي، وإعادتها بالصيغة المخزنة أعلاه. */
export async function hashPassword(plainPassword: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = await scryptAsync(plainPassword, salt, SCRYPT_PARAMS.keylen, {
    N: SCRYPT_PARAMS.N,
    r: SCRYPT_PARAMS.r,
    p: SCRYPT_PARAMS.p,
  });
  return `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

/**
 * التحقق من كلمة مرور مقابل تجزئة مخزنة.
 * أي تجزئة بصيغة غير صالحة أو بطول غير متطابق تُرفَض بأمان (false) دون رمي خطأ.
 */
export async function verifyPassword(
  plainPassword: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") {
    return false;
  }
  const [, nStr, rStr, pStr, saltHex, hashHex] = parts;
  const N = Number(nStr);
  const r = Number(rStr);
  const p = Number(pStr);
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) {
    return false;
  }
  let salt: Buffer;
  let expected: Buffer;
  try {
    salt = Buffer.from(saltHex, "hex");
    expected = Buffer.from(hashHex, "hex");
  } catch {
    return false;
  }
  if (salt.length === 0 || expected.length === 0) {
    return false;
  }
  let derived: Buffer;
  try {
    derived = await scryptAsync(plainPassword, salt, expected.length, {
      N,
      r,
      p,
    });
  } catch {
    return false;
  }
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}

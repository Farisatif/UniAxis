/**
 * جلسة الواجهة الأمامية: حفظ وقراءة ومسح جلسة تسجيل الدخول في sessionStorage.
 *
 * المفتاحان المعتمدان (بقرار المدير 10 ديسمبر 2026):
 * - uniaxis.auth.token — رمز المصادقة
 * - uniaxis.auth.user — بيانات المستخدم (JSON) بجانب الرمز
 *
 * لا تُحفظ كلمة المرور أبدًا: هذه الدوال لا تستقبل كلمة مرور أصلًا، فلا طريق
 * لها إلى التخزين. وعند 401 تمسح الجلسة (clearSession) ويُعاد المستخدم لصفحة
 * الدخول — يطبّق ذلك غلاف الطلبات المحمية في نظام المصادقة (5.2).
 *
 * حماية العرض الخادمي: كل الدوال تتحقق من `typeof window === "undefined"`
 * فتتجاهل العمل بصمت عند العرض خادميًا (SSR) حيث لا sessionStorage.
 */

import type { LoginUser } from "./loginAdapter";

export const AUTH_TOKEN_KEY = "uniaxis.auth.token";
export const AUTH_USER_KEY = "uniaxis.auth.user";

export interface StoredSession {
  token: string;
  user: LoginUser;
}

function getStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** تحفظ الرمز وبيانات المستخدم في sessionStorage. لا تستقبل كلمة مرور. */
export function saveSession(token: string, user: LoginUser): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  storage.setItem(AUTH_TOKEN_KEY, token);
  storage.setItem(AUTH_USER_KEY, JSON.stringify(user));
}

/** تقرأ الجلسة المحفوظة، أو null إن لم توجد أو كانت تالفة. */
export function getSession(): StoredSession | null {
  const storage = getStorage();
  if (!storage) {
    return null;
  }
  const token = storage.getItem(AUTH_TOKEN_KEY);
  const rawUser = storage.getItem(AUTH_USER_KEY);
  if (!token || !rawUser) {
    return null;
  }
  try {
    const user = JSON.parse(rawUser) as LoginUser;
    const isNamedLink = (value: unknown): boolean =>
      typeof value === "object" &&
      value !== null &&
      typeof (value as Record<string, unknown>).id === "string" &&
      typeof (value as Record<string, unknown>).name === "string";
    if (
      typeof user?.id !== "string" ||
      typeof user?.email !== "string" ||
      typeof user?.name !== "string" ||
      !Array.isArray(user?.roles) ||
      !user.roles.every(isNamedLink) ||
      !Array.isArray(user?.departments) ||
      !user.departments.every(isNamedLink)
    ) {
      return null;
    }
    return { token, user };
  } catch {
    return null;
  }
}

/** تمسح الرمز وبيانات المستخدم من sessionStorage. */
export function clearSession(): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  storage.removeItem(AUTH_TOKEN_KEY);
  storage.removeItem(AUTH_USER_KEY);
}

"use client";

import { useState, useCallback, useEffect } from "react";
import { clearAllUserData } from "@/lib/storage/localDb";
import { clearSession, getSession } from "@/lib/auth/session";
import type { LoginUser } from "@/lib/auth/loginAdapter";

export type AuthUser = LoginUser;

/**
 * مخزن المصادقة: المستخدم من الجلسة المحفوظة، والخروج يُبطل الجلسة
 * عند الخادم أولًا (POST /api/auth/logout برمز Bearer) ثم يمسح البيانات
 * المحلية. (قبل موجة إصلاح المدير 2026-12-13 كان الخروج محليًا فقط
 * ولا يصل الخادم أبدًا.)
 */
export function useAuthStore() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    setUser(getSession()?.user ?? null);
  }, []);

  const logout = useCallback(async () => {
    setIsLoggingOut(true);
    try {
      // 1. إبطال الجلسة عند الخادم — أفضل جهد: فشل الشبكة لا يمنع
      //    المسح المحلي، لكن النجاح يعني أن الرمز ميت خادميًا فعلًا.
      const session = getSession();
      if (session) {
        try {
          await fetch("/api/auth/logout", {
            method: "POST",
            headers: { Authorization: `Bearer ${session.token}` },
          });
        } catch {
          // الخادم غير متاح: نكمل المسح المحلي على أي حال.
        }
      }

      // 2. مسح جلسة الواجهة وبيانات IndexedDB المحلية للمستخدم.
      clearSession();
      await clearAllUserData();

      setUser(null);
    } finally {
      setIsLoggingOut(false);
    }
  }, []);

  return {
    user,
    setUser,
    isLoggingOut,
    logout,
  };
}

'use client';

import { useState, useCallback } from 'react';
import { clearAllUserData } from '@/lib/storage/localDb';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

/**
 * مخزن المصادقة الفعلي المرتبط بمسح التخزين المحلي عند تسجيل الخروج
 */
export function useAuthStore() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const logout = useCallback(async () => {
    setIsLoggingOut(true);
    try {
      // 1. مسح جميع بيانات IndexedDB المحلية للمستخدم
      await clearAllUserData();

      // 2. مسح بيانات الجلسة والتوكنات في المتصفح
      if (typeof window !== 'undefined') {
        window.localStorage.clear();
        window.sessionStorage.clear();
      }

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
'use client';

import React, { useEffect } from 'react';
import { useAuthStore } from '@/lib/auth/useAuthStore';
import { runLocalDbTests } from '@/lib/storage/localDb';
import { PwaManager } from './PwaManager';
import { DeferredQueueIndicator } from './DeferredQueueIndicator';

export function NavbarLogout() {
  const { logout, isLoggingOut } = useAuthStore();

  useEffect(() => {
    if (typeof window !== 'undefined') {
      (window as unknown as { runLocalDbTests: typeof runLocalDbTests }).runLocalDbTests = runLocalDbTests;
    }
  }, []);

  return (
    <header className="flex items-center justify-between px-4 py-2 border-b">
      <PwaManager />
      <div className="flex items-center gap-3"><span className="font-semibold">UniAxis</span><DeferredQueueIndicator /></div>
      <button
        type="button"
        onClick={logout}
        disabled={isLoggingOut}
        className="px-3 py-1.5 text-sm rounded bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
      >
        {isLoggingOut ? 'جاري الخروج...' : 'تسجيل الخروج'}
      </button>
    </header>
  );
}
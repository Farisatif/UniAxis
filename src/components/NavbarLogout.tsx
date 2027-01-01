"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth/useAuthStore";
import { PwaManager } from "./PwaManager";
import { DeferredQueueIndicator } from "./DeferredQueueIndicator";

/**
 * الشريط العلوي: زر الخروج يظهر فقط عند وجود جلسة، وخروجه يُبطل الجلسة
 * عند الخادم ثم يوجّه إلى /login. (حُذف زرع window.runLocalDbTests في
 * وجه الإنتاج — موجة إصلاح المدير 2026-12-13.)
 */
export function NavbarLogout() {
  const { user, logout, isLoggingOut } = useAuthStore();
  const router = useRouter();

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  return (
    <header className="flex items-center justify-between px-4 py-2 border-b print:hidden">
      <PwaManager />
      <div className="flex items-center gap-3">
        <span className="font-semibold">UniAxis</span>
        <DeferredQueueIndicator />
      </div>
      {user ? (
        <button
          type="button"
          onClick={handleLogout}
          disabled={isLoggingOut}
          className="px-3 py-1.5 text-sm rounded bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
        >
          {isLoggingOut ? "جاري الخروج..." : "تسجيل الخروج"}
        </button>
      ) : null}
    </header>
  );
}

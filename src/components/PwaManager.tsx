"use client";

import React, { useEffect, useState } from "react";

export function PwaManager() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    let refreshing = false;
    const onControllerChange = () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    };

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    navigator.serviceWorker
      .register("/sw.js")
      .then((registration) => {
        if (registration.waiting) {
          setWaitingWorker(registration.waiting);
          setUpdateAvailable(true);
        }

        registration.addEventListener("updatefound", () => {
          const newWorker = registration.installing;
          if (!newWorker) return;

          newWorker.addEventListener("statechange", () => {
            if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
              setWaitingWorker(newWorker);
              setUpdateAvailable(true);
            }
          });
        });

        const intervalId = window.setInterval(() => {
          registration.update().catch(() => {});
        }, 60 * 1000);

        return () => window.clearInterval(intervalId);
      })
      .catch((err) => console.error("SW registration failed:", err));

    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  const handleUpdateNow = () => {
    if (waitingWorker) {
      waitingWorker.postMessage({ type: "SKIP_WAITING" });
    } else {
      window.location.reload();
    }
  };

  if (!updateAvailable) return null;

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 md:left-auto md:right-6 md:w-96 z-50 flex items-center justify-between gap-3 rounded-lg border border-blue-500/40 bg-slate-900 px-4 py-3 text-white shadow-xl"
    >
      <div className="text-sm">
        <p className="font-semibold">يتوفر إصدار جديد من UniAxis</p>
        <p className="text-xs text-slate-300">حدّث التطبيق للحصول على آخر التحسينات.</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleUpdateNow}
          className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
        >
          تحديث الآن
        </button>
        <button
          type="button"
          onClick={() => setUpdateAvailable(false)}
          className="rounded px-2 py-1.5 text-xs text-slate-400 hover:text-white"
        >
          لاحقاً
        </button>
      </div>
    </div>
  );
}

export default PwaManager;

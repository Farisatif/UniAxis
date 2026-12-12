'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { getSession } from '@/lib/auth/session';
import {
  dismissQueueAlert,
  getQueueAlerts,
  listPendingOperations,
  removePendingOperation,
  subscribeQueueState,
  toSafeOperationSummary,
} from '@/lib/offline/deferredQueue';
import type {
  QueueAlert,
  SafeDeferredOperationSummary,
} from '@/lib/offline/deferredOperations.types';

export function DeferredQueueIndicator() {
  const [items, setItems] = useState<SafeDeferredOperationSummary[]>([]);
  const [alerts, setAlerts] = useState<QueueAlert[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const session = getSession();
      const actorId = session?.user?.id;
      const pending = await listPendingOperations(actorId);
      setItems(pending.map(toSafeOperationSummary));
    } catch {
      // ignore if unavailable during SSR
    }
    setAlerts(getQueueAlerts());
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);

    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    void refresh();
    const unsub = subscribeQueueState(() => {
      void refresh();
    });

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      unsub();
    };
  }, [refresh]);

  const handleCancelOperation = async (clientOperationId: string) => {
    setActionError(null);
    const session = getSession();
    const requesterId = session?.user?.id ?? 'demo-user';
    try {
      await removePendingOperation(clientOperationId, {
        requesterId,
        confirmed: true,
      });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'تعذّر إلغاء العملية المؤجلة.'
      );
    }
  };

  return (
    <div dir="rtl" className="relative flex items-center gap-2">
      <span
        className={`hidden sm:inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border ${
          isOnline
            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
            : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
        }`}
      >
        <span
          className={`h-2 w-2 rounded-full ${
            isOnline ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
          }`}
        />
        {isOnline ? 'متصل' : 'وضع عدم الاتصال'}
      </span>

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="العمليات المؤجلة"
        className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-100 hover:border-blue-500/60 hover:bg-slate-800"
      >
        <span>العمليات المؤجلة</span>
        <span
          data-testid="deferred-queue-count"
          className={`inline-flex min-w-[1.35rem] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold ${
            items.length > 0
              ? 'bg-amber-500 text-slate-950'
              : 'bg-slate-700 text-slate-200'
          }`}
        >
          {items.length}
        </span>
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="قائمة العمليات المؤجلة"
          className="absolute left-0 top-11 z-50 w-80 sm:w-96 rounded-xl border border-slate-700 bg-slate-900 p-4 text-slate-100 shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-white">
                طابور العمليات المؤجلة ({items.length})
              </h3>
              <p className="text-[11px] text-slate-400">
                محفوظة محلياً في IndexedDB بانتظار المزامنة
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="rounded px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              إغلاق
            </button>
          </div>

          {actionError && (
            <div
              role="alert"
              className="mt-2 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs text-red-200"
            >
              {actionError}
            </div>
          )}

          {items.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              لا توجد عمليات مؤجلة بانتظار الإرسال حالياً.
            </p>
          ) : (
            <ul className="mt-3 max-h-72 space-y-2 overflow-y-auto">
              {items.map((op) => (
                <li
                  key={op.clientOperationId}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-blue-300">
                      {op.typeLabelAr}
                    </span>
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                      معلقة
                    </span>
                  </div>
                  <p className="mt-1 text-slate-200">{op.targetLabel}</p>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      {new Date(op.createdAt).toLocaleTimeString('ar-YE', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCancelOperation(op.clientOperationId)}
                      className="text-red-400 hover:text-red-300 underline"
                    >
                      إلغاء قبل الإرسال
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {alerts.length > 0 && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed bottom-4 left-4 z-50 w-80 sm:w-96 space-y-2"
        >
          {alerts.slice(0, 2).map((alert) => (
            <div
              key={alert.id}
              className="flex items-start justify-between gap-2 rounded-lg border border-red-500/50 bg-slate-900 px-3.5 py-2.5 text-xs text-red-200 shadow-xl"
            >
              <div>
                <p className="font-bold text-red-300">تنبيه الطابور المحلي</p>
                <p className="mt-0.5">{alert.message}</p>
              </div>
              <button
                type="button"
                onClick={() => dismissQueueAlert(alert.id)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

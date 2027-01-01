"use client";

import React, { useEffect, useState } from "react";
import { OfflineOperationsPanel } from "../../components/OfflineOperationsPanel";
import { getSession } from "@/lib/auth/session";
import type { LoginUser } from "@/lib/auth/loginAdapter";
import { getPendingOperationsCount } from "@/lib/offline/deferredQueue";

/**
 * لوحة التحكم — بيانات حقيقية فقط (موجة إصلاح المدير 2026-12-13).
 * قبلها كانت كل الأرقام مثبّتة في الكود وموسومة كمزامنة حية. الآن:
 * هوية المستخدم وأدواره من جلسة الدخول الحقيقية، وحالة الخادم من
 * /api/health، وعدد العمليات المؤجلة من الطابور المحلي الفعلي.
 * البيانات الأكاديمية (جدول/مقررات/حضور) لا تُعرض أرقامًا وهمية —
 * تُربط بقاعدة البيانات مع RLS في مهمة لوحة الطالب (الفصل السادس).
 */

interface HealthState {
  status: string;
  version?: string;
}

export default function DashboardPage() {
  const [user, setUser] = useState<LoginUser | null>(null);
  const [health, setHealth] = useState<HealthState | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [pendingCount, setPendingCount] = useState<number | null>(null);

  useEffect(() => {
    const session = getSession();
    setUser(session?.user ?? null);

    fetch("/api/health")
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("health check failed");
        }
        const body = (await response.json()) as HealthState;
        setHealth(body);
      })
      .catch(() => setHealthError(true));

    getPendingOperationsCount(session?.user?.id)
      .then(setPendingCount)
      .catch(() => setPendingCount(null));
  }, []);

  return (
    <main dir="rtl" className="min-h-screen bg-slate-950 text-slate-100 p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-white">لوحة التحكم — UniAxis</h1>
            <p className="text-sm text-slate-400">
              {user
                ? `مرحبًا ${user.name || user.email}`
                : "لم تسجّل الدخول بعد — سجّل دخولك لعرض بياناتك"}
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 text-xs font-medium text-emerald-300">
            جاهز للعمل دون اتصال (PWA Offline Ready)
          </span>
        </header>

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">حالة الخادم</p>
            <p className="mt-2 text-2xl font-bold text-blue-400">
              {healthError
                ? "غير متاح"
                : health
                  ? health.status === "ok"
                    ? "يعمل"
                    : health.status
                  : "جارٍ الفحص…"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              من /api/health{health?.version ? ` — الإصدار ${health.version}` : ""}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">الأدوار</p>
            <p className="mt-2 text-2xl font-bold text-indigo-400">
              {user
                ? user.roles.length > 0
                  ? user.roles.map((role) => role.name).join("، ")
                  : "بلا دور مسند"
                : "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500">من جلسة الدخول الحقيقية</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">الأقسام</p>
            <p className="mt-2 text-2xl font-bold text-emerald-400">
              {user
                ? user.departments.length > 0
                  ? user.departments.map((dept) => dept.name).join("، ")
                  : "بلا قسم مسند"
                : "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500">من جلسة الدخول الحقيقية</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">العمليات المؤجلة</p>
            <p className="mt-2 text-2xl font-bold text-amber-400">
              {pendingCount === null ? "—" : pendingCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">محفوظة محليًا بانتظار المزامنة</p>
          </div>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h2 className="text-lg font-semibold text-white mb-3">أقسام النظام</h2>
          <nav className="flex flex-wrap gap-3" aria-label="أقسام النظام">
            <a
              href="/rooms"
              className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700"
            >
              القاعات والمعامل
            </a>
            <a
              href="/sections"
              className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700"
            >
              الشعب
            </a>
            <a
              href="/doctor-assignments"
              className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700"
            >
              تكليف الدكاترة
            </a>
            <a
              href="/requests"
              className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700"
            >
              الطلبات
            </a>
            <a
              href="/linking"
              className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700"
            >
              ربط الطلاب بالمقررات
            </a>
            <a
              href="/students"
              className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700"
            >
              الطلاب
            </a>
            <a
              href="/reports"
              className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700"
            >
              التقارير
            </a>
          </nav>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h2 className="text-lg font-semibold text-white mb-3">البيانات الأكاديمية</h2>
          <p className="text-sm text-slate-400">
            الجدول الدراسي والمقررات والحضور تُربط بقاعدة البيانات الحية مع تفعيل RLS في مهمة لوحة
            الطالب (الفصل السادس) — لا تُعرض هنا أرقام تجريبية على أنها حقيقية.
          </p>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h2 className="text-lg font-semibold text-white mb-3">الاختبارات</h2>
          <a href="/exams" className="text-blue-400 underline">
            جدولة الاختبارات وكشف تعارضاتها
          </a>
        </section>

        <OfflineOperationsPanel />
      </div>
    </main>
  );
}

import React from 'react';
import { OfflineOperationsPanel } from '../../components/OfflineOperationsPanel';

export default function DashboardPage() {
  return (
    <main dir="rtl" className="min-h-screen bg-slate-950 text-slate-100 p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-white">لوحة التحكم — UniAxis</h1>
            <p className="text-sm text-slate-400">نظام إدارة الخدمات الأكاديمية والعمليات الجامعية</p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 text-xs font-medium text-emerald-300">
            جاهز للعمل دون اتصال (PWA Offline Ready)
          </span>
        </header>

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">الجداول الدراسية</p>
            <p className="mt-2 text-2xl font-bold text-blue-400">16 أسبوع</p>
            <p className="mt-1 text-xs text-slate-500">مزامنة محلية نشطة</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">المقررات المسجلة</p>
            <p className="mt-2 text-2xl font-bold text-indigo-400">6 مقررات</p>
            <p className="mt-1 text-xs text-slate-500">متاحة في وضع Offline</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">سجلات الحضور</p>
            <p className="mt-2 text-2xl font-bold text-emerald-400">96%</p>
            <p className="mt-1 text-xs text-slate-500">محدّثة تلقائياً</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">الطلبات الأكاديمية</p>
            <p className="mt-2 text-2xl font-bold text-amber-400">3 طلبات</p>
            <p className="mt-1 text-xs text-slate-500">قيد المتابعة</p>
          </div>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h2 className="text-lg font-semibold text-white mb-3">الجدول الدراسي اليومي</h2>
          <div className="divide-y divide-slate-800 text-sm">
            <div className="py-3 flex items-center justify-between">
              <span>هندسة البرمجيات المتقدمة (CS-401)</span>
              <span className="text-slate-400">08:30 - 10:00 ص</span>
            </div>
            <div className="py-3 flex items-center justify-between">
              <span>الحوسبة السحابية وتطبيقات الويب (CS-405)</span>
              <span className="text-slate-400">10:15 - 11:45 ص</span>
            </div>
            <div className="py-3 flex items-center justify-between">
              <span>نظم قواعد البيانات الموزعة (CS-408)</span>
              <span className="text-slate-400">12:00 - 01:30 م</span>
            </div>
          </div>
        </section>

        <OfflineOperationsPanel />
      </div>
    </main>
  );
}
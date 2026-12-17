"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getSession } from "@/lib/auth/session";

/**
 * لوحة السكرتارية — نقطة انطلاق العمل الإداري اليومي (مهمة «لوحة
 * السكرتارية»، تنفيذ إداري 2026-12-17). لا إطار فيجما لهذه اللوحة
 * (فجوة موثقة في خطة التصميم)، فبُنيت من وصف المهمة نفسه وبنفس لغة
 * لوحة الطالب البصرية، دون اختراع تصميم خارج الوصف.
 *
 * البيانات من GET /api/secretary/dashboard برمز الدخول الحقيقي وبوابة
 * دور (supervisor/admin). كل بطاقة لها حالة تحميل وفراغ و«غير متاح
 * بعد» — لا رقم مختلق. المؤشرات تتحدث عند العودة للوحة (focus /
 * visibilitychange) و بزر تحديث، دون إعادة تحميل كاملة.
 *
 * الروابط السريعة وروابط القوائم تحمل الفلاتر المقصودة إلى شاشات
 * المعالجة (الطلبات/الجداول/المحاضرات/الحضور/القاعات/التقارير) —
 * تلك الشاشات مهام مستقلة لاحقة في الخطة ولم تُبنَ بعد، واللوحة
 * نفسها للقراءة والتنقل فقط وفق حدود المهمة.
 */

interface RequestItem {
  id: string | null;
  typeLabel: string;
  statusLabel: string | null;
  createdAt: string | null;
  href: string;
}

interface LectureItem {
  id: string | null;
  courseName: string | null;
  timeLabel: string | null;
  roomLabel: string | null;
  statusLabel: string | null;
  attendanceRecorded: boolean;
  href: string;
}

interface SecretaryData {
  date: string;
  requests: {
    incomingToday: number;
    pending: number;
    pendingByType: { absenceExcuses: number; attendanceAppeals: number };
    recent: RequestItem[];
  } | null;
  lectures: {
    today: number;
    attendanceRecorded: number;
    items: LectureItem[];
    followUp: LectureItem[];
  } | null;
  alerts: {
    withoutRoom: LectureItem[];
    roomConflicts: Array<{ roomLabel: string | null; timeLabel: string | null }>;
    unrecorded: LectureItem[];
    total: number;
  } | null;
  counts: {
    students: number | null;
    instructors: number | null;
    activeSections: number | null;
    termResolved: boolean;
  };
  sections: Record<string, "ok" | "empty" | "unavailable">;
}

const QUICK_LINKS = [
  { label: "الطلبات", href: "/secretary/requests?status=pending" },
  { label: "الجداول", href: "/secretary/schedules" },
  { label: "المحاضرات", href: "/secretary/lectures" },
  { label: "الحضور", href: "/secretary/attendance" },
  { label: "القاعات", href: "/secretary/rooms" },
  { label: "التقارير", href: "/secretary/reports" },
];

type LoadState =
  | { kind: "loading" }
  | { kind: "no-session" }
  | { kind: "forbidden" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: SecretaryData; userName: string | null };

function statValue(value: number | null | undefined): string {
  return value === null || value === undefined ? "غير متاح بعد" : String(value);
}

function CardSkeleton({ title }: { title: string }) {
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm" aria-busy="true">
      <p className="text-sm text-slate-500">{title}</p>
      <div className="mt-3 h-8 w-24 animate-pulse rounded bg-slate-100" />
      <div className="mt-2 h-4 w-40 animate-pulse rounded bg-slate-100" />
    </div>
  );
}

export default function SecretaryDashboardPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  const stateRef = useRef<LoadState>(state);
  stateRef.current = state;

  const load = useCallback(async (isRefresh: boolean) => {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    if (isRefresh) setRefreshing(true);
    try {
      const response = await fetch("/api/secretary/dashboard", {
        headers: { authorization: `Bearer ${session.token}` },
      });
      if (response.status === 401) {
        setState({ kind: "no-session" });
        return;
      }
      if (response.status === 403) {
        setState({ kind: "forbidden" });
        return;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as SecretaryData;
      setState({ kind: "ready", data, userName: session.user.name ?? null });
    } catch {
      // فشل تحديث خلفي لا يمسح لوحة معروضة؛ الفشل الأول يظهر رسالة.
      if (stateRef.current.kind !== "ready") {
        setState({
          kind: "error",
          message: "تعذّر تحميل بيانات اللوحة. تحقق من الاتصال ثم أعد المحاولة.",
        });
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
    const onReturn = () => {
      if (document.visibilityState === "visible") void load(true);
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [load]);

  const todayLabel = new Intl.DateTimeFormat("ar-YE", {
    timeZone: "Asia/Aden",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  const data = state.kind === "ready" ? state.data : null;

  return (
    <div dir="rtl" className="min-h-screen bg-[#f3f1fa] text-slate-900">
      <div className="mx-auto flex max-w-7xl">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-[#ece9f7] px-5 py-6 md:flex">
          <p className="text-2xl font-bold text-blue-600">UniAxis</p>
          <p className="mt-3 text-sm text-slate-600">جامعة الناصر</p>
          <p className="mt-5 font-semibold">السكرتارية</p>
          <nav className="mt-3 flex flex-col gap-1">
            <span
              className="rounded-lg bg-blue-600 px-4 py-2.5 font-semibold text-white"
              aria-current="page"
            >
              الرئيسية
            </span>
            {QUICK_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="rounded-lg px-4 py-2.5 text-slate-700 hover:bg-white"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="mt-auto text-sm text-slate-500">
            {state.kind === "ready" ? <p>{state.userName ?? "السكرتارية"}</p> : <p>السكرتارية</p>}
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-5 sm:px-8">
          <header className="flex items-center justify-between gap-4">
            <p className="font-semibold">جامعة الناصر / السكرتارية</p>
            <button
              type="button"
              onClick={() => void load(true)}
              disabled={refreshing}
              className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm disabled:opacity-60"
            >
              {refreshing ? "جارٍ التحديث…" : "تحديث المؤشرات"}
            </button>
          </header>

          <h1 className="mt-8 text-3xl font-bold">لوحة السكرتارية</h1>
          <p className="mt-2 text-sm text-slate-500">
            {todayLabel} — الطلبات والجداول والمحاضرات والحضور في مكان واحد
          </p>

          <nav className="mt-5 flex flex-wrap gap-2 md:hidden" aria-label="روابط سريعة">
            {QUICK_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          {state.kind === "loading" ? (
            <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <CardSkeleton title="الطلبات الواردة اليوم" />
              <CardSkeleton title="محاضرات اليوم" />
              <CardSkeleton title="تنبيهات تشغيلية" />
              <CardSkeleton title="أعداد سريعة" />
            </section>
          ) : null}

          {state.kind === "no-session" ? (
            <div className="mt-10 rounded-2xl bg-white p-6 shadow-sm">
              <p className="font-semibold">يلزم تسجيل الدخول لعرض لوحة السكرتارية.</p>
              <Link
                href="/login"
                className="mt-4 inline-block rounded-lg bg-blue-600 px-5 py-2.5 font-semibold text-white"
              >
                تسجيل الدخول
              </Link>
            </div>
          ) : null}

          {state.kind === "forbidden" ? (
            <p className="mt-10 rounded-2xl bg-white p-6 text-slate-700 shadow-sm">
              هذه اللوحة للمشرف (مهام السكرتارية) ومدير النظام فقط — حسابك الحالي لا يحمل هذا الدور.
            </p>
          ) : null}

          {state.kind === "error" ? (
            <p className="mt-10 rounded-2xl bg-white p-6 text-red-700 shadow-sm">{state.message}</p>
          ) : null}

          {data ? (
            <>
              <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <p className="text-sm text-slate-500">الطلبات الواردة اليوم</p>
                  <p className="mt-2 text-3xl font-bold">
                    {statValue(data.requests?.incomingToday)}
                  </p>
                  {data.requests ? (
                    <p className="mt-1 text-sm text-slate-500">
                      متبقية بلا معالجة: {data.requests.pending} (أعذار غياب{" "}
                      {data.requests.pendingByType.absenceExcuses} · اعتراضات حضور{" "}
                      {data.requests.pendingByType.attendanceAppeals})
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-slate-500">بيانات الطلبات غير متاحة بعد</p>
                  )}
                </div>
                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <p className="text-sm text-slate-500">محاضرات اليوم</p>
                  <p className="mt-2 text-3xl font-bold">{statValue(data.lectures?.today)}</p>
                  {data.lectures ? (
                    <p className="mt-1 text-sm text-slate-500">
                      سُجّل حضور {data.lectures.attendanceRecorded} منها
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-slate-500">بيانات المحاضرات غير متاحة بعد</p>
                  )}
                </div>
                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <p className="text-sm text-slate-500">تنبيهات تشغيلية</p>
                  <p className="mt-2 text-3xl font-bold">{statValue(data.alerts?.total)}</p>
                  {data.alerts ? (
                    data.alerts.total === 0 ? (
                      <p className="mt-1 text-sm text-slate-500">لا تنبيهات اليوم — يوم هادئ</p>
                    ) : (
                      <p className="mt-1 text-sm text-slate-500">
                        بلا قاعة {data.alerts.withoutRoom.length} · تعارض قاعات{" "}
                        {data.alerts.roomConflicts.length} · لم تُسجّل {data.alerts.unrecorded.length}
                      </p>
                    )
                  ) : (
                    <p className="mt-1 text-sm text-slate-500">بيانات التنبيهات غير متاحة بعد</p>
                  )}
                </div>
                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <p className="text-sm text-slate-500">أعداد سريعة</p>
                  <p className="mt-2 text-sm leading-7 text-slate-700">
                    طلاب: {statValue(data.counts.students)}
                    <br />
                    دكاترة: {statValue(data.counts.instructors)}
                    <br />
                    {data.counts.termResolved ? "شعب نشطة هذا الفصل" : "شعب مسجلة"}:{" "}
                    {statValue(data.counts.activeSections)}
                  </p>
                </div>
              </section>

              {data.alerts && data.alerts.total > 0 ? (
                <section className="mt-6 rounded-2xl bg-amber-50 p-5 shadow-sm">
                  <h2 className="text-xl font-bold text-amber-900">تنبيهات تحتاج معالجة</h2>
                  <ul className="mt-3 list-disc space-y-1 ps-5 text-sm text-amber-900">
                    {data.alerts.withoutRoom.map((lecture, index) => (
                      <li key={`room-${index}`}>
                        محاضرة بلا قاعة: {lecture.courseName ?? "—"}{" "}
                        <span dir="ltr">{lecture.timeLabel ?? ""}</span>
                      </li>
                    ))}
                    {data.alerts.roomConflicts.map((conflict, index) => (
                      <li key={`conflict-${index}`}>
                        تعارض قاعة {conflict.roomLabel ?? "—"}:{" "}
                        <span dir="ltr">{conflict.timeLabel ?? ""}</span>
                      </li>
                    ))}
                    {data.alerts.unrecorded.map((lecture, index) => (
                      <li key={`unrecorded-${index}`}>
                        محاضرة انتهت ولم يُسجّل حضورها: {lecture.courseName ?? "—"}{" "}
                        <span dir="ltr">{lecture.timeLabel ?? ""}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              <section className="mt-6 rounded-2xl bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-xl font-bold">أحدث الطلبات</h2>
                  <Link
                    href="/secretary/requests?status=pending"
                    className="text-sm font-semibold text-blue-600"
                  >
                    كل الطلبات بلا معالجة
                  </Link>
                </div>
                {data.requests === null ? (
                  <p className="mt-4 text-slate-500">
                    بيانات الطلبات غير متاحة بعد من قاعدة البيانات.
                  </p>
                ) : data.requests.recent.length === 0 ? (
                  <p className="mt-4 text-slate-500">لا طلبات واردة بعد.</p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100">
                    {data.requests.recent.map((item, index) => (
                      <li
                        key={item.id ?? index}
                        className="flex items-center justify-between py-2.5"
                      >
                        <Link href={item.href} className="font-semibold text-blue-700">
                          {item.typeLabel}
                        </Link>
                        <span className="text-sm text-slate-500">
                          {item.statusLabel ?? "قيد المعالجة"}
                          {item.createdAt ? ` · ${item.createdAt.slice(0, 10)}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="mt-6 rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="text-xl font-bold">محاضرات تحتاج متابعة</h2>
                {data.lectures === null ? (
                  <p className="mt-4 text-slate-500">
                    بيانات المحاضرات غير متاحة بعد من قاعدة البيانات.
                  </p>
                ) : data.lectures.followUp.length === 0 ? (
                  <p className="mt-4 text-slate-500">
                    لا محاضرات منتهية بلا تسجيل حضور — كل شيء مسجّل أو لم ينتهِ بعد.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100">
                    {data.lectures.followUp.map((lecture, index) => (
                      <li
                        key={lecture.id ?? index}
                        className="flex items-center justify-between py-2.5"
                      >
                        <Link href={lecture.href} className="font-semibold text-blue-700">
                          {lecture.courseName ?? "محاضرة"}
                        </Link>
                        <span className="text-sm text-slate-500">
                          <span dir="ltr">{lecture.timeLabel ?? "—"}</span>
                          {lecture.roomLabel ? ` · ${lecture.roomLabel}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}

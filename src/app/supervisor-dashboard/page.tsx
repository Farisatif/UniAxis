"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getSession } from "@/lib/auth/session";

/**
 * لوحة المشرف (مهمة «لوحة المشرف»، 26 ديسمبر 2026): مؤشرات القسم
 * (طلاب/شعب/مقررات، نسبة الحضور، اختبارات قادمة/حجوزات
 * معلّقة/اعتراضات مفتوحة)، رسوم من القيم الحقيقية، تنبيهات،
 * واختصارات — ببيانات حية مقيّدة بقسم المشرف فقط، بلا أي بيانات
 * تجريبية وفق نص المهمة. التصميم بنفس لغة لوحتي السكرتارية والطالب
 * البصرية القائمة في المشروع (مرجع فيجما للوحة المشرف مذكور في نص
 * المهمة؛ لا إطار فيجما مرفق في المستودع، فلا يُخترع تصميم خارج
 * لغة المشروع).
 *
 * البيانات من GET /api/supervisor-dashboard برمز الدخول الحقيقي
 * وبوابة دور (supervisor/admin). كل بطاقة لها حالة تحميل وفراغ
 * و«غير متاح بعد» — لا رقم مختلق. اللوحة للقراءة والتنقل فقط.
 */

interface ChartBar {
  label: string;
  value: number;
}

interface SupervisorData {
  date: string;
  scope: { departmentIds: string[] | null; departmentNames: string[] };
  indicators: {
    students: number | null;
    sections: number | null;
    courses: number | null;
    attendancePercent: number | null;
    upcomingExams: number | null;
    pendingBookings: number | null;
    openObjections: number | null;
  };
  exams: {
    upcoming: Array<{
      id: string | null;
      courseName: string | null;
      examType: string | null;
      startsAt: string | null;
    }>;
  } | null;
  bookings: {
    pending: Array<{
      id: string | null;
      roomLabel: string | null;
      startsAt: string | null;
      statusLabel: string | null;
    }>;
  } | null;
  charts: {
    attendanceByCourse: ChartBar[] | null;
    studentsByLevel: ChartBar[] | null;
    sectionsByStatus: ChartBar[] | null;
  };
  alerts: {
    lowAttendanceCourses: Array<{ courseName: string; percent: number }>;
    pendingBookings: number | null;
    openObjections: number | null;
    pendingExcuses: number | null;
    total: number;
  } | null;
  sections: Record<string, "ok" | "empty" | "unavailable">;
}

const QUICK_LINKS = [
  { label: "الطلاب", href: "/students" },
  { label: "الدكاترة", href: "/doctors" },
  { label: "لوحة السكرتارية", href: "/secretary" },
];

type LoadState =
  | { kind: "loading" }
  | { kind: "no-session" }
  | { kind: "forbidden" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: SupervisorData; userName: string | null };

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

function IndicatorCard({ title, value, hint }: { title: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <p className="text-sm text-slate-500">{title}</p>
      <p className="mt-2 text-3xl font-bold">{value}</p>
      <p className="mt-1 text-sm text-slate-500">{hint}</p>
    </div>
  );
}

/** رسم أعمدة CSS من قيم حقيقية؛ النسبة من أكبر قيمة في المجموعة. */
function BarChart({
  title,
  bars,
  suffix,
  emptyText,
}: {
  title: string;
  bars: ChartBar[] | null;
  suffix: string;
  emptyText: string;
}) {
  const max = bars === null ? 0 : Math.max(0, ...bars.map((bar) => bar.value));
  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="text-xl font-bold">{title}</h2>
      {bars === null ? (
        <p className="mt-4 text-slate-500">بيانات هذا الرسم غير متاحة بعد من قاعدة البيانات.</p>
      ) : bars.length === 0 ? (
        <p className="mt-4 text-slate-500">{emptyText}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {bars.map((bar) => (
            <li key={bar.label}>
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-slate-700">{bar.label}</span>
                <span dir="ltr" className="text-slate-500">
                  {bar.value}
                  {suffix}
                </span>
              </div>
              <div
                className="mt-1 h-3 overflow-hidden rounded-full bg-slate-100"
                role="img"
                aria-label={`${bar.label}: ${bar.value}${suffix}`}
              >
                <div
                  className="h-full rounded-full bg-blue-600"
                  style={{ width: `${max === 0 ? 0 : Math.round((bar.value / max) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function dateTimeLabel(iso: string | null): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 16);
  return new Intl.DateTimeFormat("ar-YE", {
    timeZone: "Asia/Aden",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(parsed);
}

export default function SupervisorDashboardPage() {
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
      const response = await fetch("/api/supervisor-dashboard", {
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
      const data = (await response.json()) as SupervisorData;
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
  const scopeLabel =
    data === null
      ? ""
      : data.scope.departmentIds === null
        ? "كل الأقسام (مدير النظام)"
        : data.scope.departmentNames.length > 0
          ? data.scope.departmentNames.join("، ")
          : "لا قسم مرتبط بحسابك بعد";

  return (
    <div dir="rtl" className="min-h-screen bg-[#f3f1fa] text-slate-900">
      <div className="mx-auto flex max-w-7xl">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-[#ece9f7] px-5 py-6 md:flex">
          <p className="text-2xl font-bold text-blue-600">UniAxis</p>
          <p className="mt-3 text-sm text-slate-600">جامعة الناصر</p>
          <p className="mt-5 font-semibold">المشرف الأكاديمي</p>
          <nav className="mt-3 flex flex-col gap-1">
            <span
              className="rounded-lg bg-blue-600 px-4 py-2.5 font-semibold text-white"
              aria-current="page"
            >
              لوحة المشرف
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
            {state.kind === "ready" ? <p>{state.userName ?? "المشرف"}</p> : <p>المشرف</p>}
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-5 sm:px-8">
          <header className="flex items-center justify-between gap-4">
            <p className="font-semibold">جامعة الناصر / المشرف الأكاديمي</p>
            <button
              type="button"
              onClick={() => void load(true)}
              disabled={refreshing}
              className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm disabled:opacity-60"
            >
              {refreshing ? "جارٍ التحديث…" : "تحديث المؤشرات"}
            </button>
          </header>

          <h1 className="mt-8 text-3xl font-bold">لوحة المشرف</h1>
          <p className="mt-2 text-sm text-slate-500">
            {todayLabel}
            {data ? ` — مؤشرات قسمك فقط: ${scopeLabel}` : ""}
          </p>

          <nav className="mt-5 flex flex-wrap gap-2 md:hidden" aria-label="اختصارات">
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
              <CardSkeleton title="طلاب القسم" />
              <CardSkeleton title="شعب القسم" />
              <CardSkeleton title="مقررات القسم" />
              <CardSkeleton title="نسبة الحضور" />
            </section>
          ) : null}

          {state.kind === "no-session" ? (
            <div className="mt-10 rounded-2xl bg-white p-6 shadow-sm">
              <p className="font-semibold">يلزم تسجيل الدخول لعرض لوحة المشرف.</p>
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
              هذه اللوحة للمشرف ومدير النظام فقط — حسابك الحالي لا يحمل هذا الدور.
            </p>
          ) : null}

          {state.kind === "error" ? (
            <p className="mt-10 rounded-2xl bg-white p-6 text-red-700 shadow-sm">{state.message}</p>
          ) : null}

          {data ? (
            <>
              {data.scope.departmentIds !== null && data.scope.departmentIds.length === 0 ? (
                <p className="mt-6 rounded-2xl bg-amber-50 p-5 text-amber-900 shadow-sm">
                  حسابك غير مرتبط بقسم بعد، فلا تظهر بيانات أي قسم. اطلب من مدير النظام ربط حسابك
                  بقسمك لتظهر مؤشراته هنا.
                </p>
              ) : null}

              <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <IndicatorCard
                  title="طلاب القسم"
                  value={statValue(data.indicators.students)}
                  hint="مرتبطون بقسمك في سجل ربط المستخدمين بالأقسام"
                />
                <IndicatorCard
                  title="شعب القسم"
                  value={statValue(data.indicators.sections)}
                  hint="شعب مقررات قسمك المسجلة"
                />
                <IndicatorCard
                  title="مقررات القسم"
                  value={statValue(data.indicators.courses)}
                  hint="مقررات قسمك المسجلة"
                />
                <IndicatorCard
                  title="نسبة الحضور"
                  value={
                    data.indicators.attendancePercent === null
                      ? "غير متاح بعد"
                      : `${data.indicators.attendancePercent}%`
                  }
                  hint="حاضر ومتأخر من كل سجلات حضور قسمك"
                />
                <IndicatorCard
                  title="اختبارات قادمة"
                  value={statValue(data.indicators.upcomingExams)}
                  hint="اختبارات شعب قسمك من الآن فصاعدًا"
                />
                <IndicatorCard
                  title="حجوزات معلّقة"
                  value={statValue(data.indicators.pendingBookings)}
                  hint="حجوزات قاعات قسمك بانتظار الاعتماد"
                />
                <IndicatorCard
                  title="اعتراضات مفتوحة"
                  value={statValue(data.indicators.openObjections)}
                  hint="اعتراضات حضور قسمك بلا قرار بعد"
                />
                <IndicatorCard
                  title="تنبيهات"
                  value={statValue(data.alerts?.total)}
                  hint={
                    data.alerts === null
                      ? "بيانات التنبيهات غير متاحة بعد"
                      : data.alerts.total === 0
                        ? "لا تنبيهات — كل شيء مستقر"
                        : "تحتاج متابعة أدناه"
                  }
                />
              </section>

              {data.alerts && data.alerts.total > 0 ? (
                <section className="mt-6 rounded-2xl bg-amber-50 p-5 shadow-sm">
                  <h2 className="text-xl font-bold text-amber-900">تنبيهات تحتاج متابعة</h2>
                  <ul className="mt-3 list-disc space-y-1 ps-5 text-sm text-amber-900">
                    {data.alerts.lowAttendanceCourses.map((course) => (
                      <li key={course.courseName}>
                        حضور منخفض في {course.courseName}: {course.percent}% (دون عتبة 75%)
                      </li>
                    ))}
                    {data.alerts.pendingBookings ? (
                      <li>حجوزات قاعات معلّقة: {data.alerts.pendingBookings}</li>
                    ) : null}
                    {data.alerts.openObjections ? (
                      <li>اعتراضات حضور مفتوحة: {data.alerts.openObjections}</li>
                    ) : null}
                    {data.alerts.pendingExcuses ? (
                      <li>أعذار غياب بانتظار المعالجة: {data.alerts.pendingExcuses}</li>
                    ) : null}
                  </ul>
                </section>
              ) : null}

              <div className="mt-6 grid gap-4 lg:grid-cols-3">
                <BarChart
                  title="نسبة الحضور حسب المقرر"
                  bars={data.charts.attendanceByCourse}
                  suffix="%"
                  emptyText="لا سجلات حضور بعد في قسمك لحساب النسب."
                />
                <BarChart
                  title="طلاب القسم حسب المستوى"
                  bars={data.charts.studentsByLevel}
                  suffix=""
                  emptyText="لا مستويات دراسية مسجلة لطلاب قسمك بعد."
                />
                <BarChart
                  title="شعب القسم حسب الحالة"
                  bars={data.charts.sectionsByStatus}
                  suffix=""
                  emptyText="لا شعب مسجلة في قسمك بعد."
                />
              </div>

              <section className="mt-6 rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="text-xl font-bold">الاختبارات القادمة</h2>
                {data.exams === null ? (
                  <p className="mt-4 text-slate-500">
                    بيانات الاختبارات غير متاحة بعد من قاعدة البيانات.
                  </p>
                ) : data.exams.upcoming.length === 0 ? (
                  <p className="mt-4 text-slate-500">لا اختبارات قادمة مسجلة لشعب قسمك.</p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100">
                    {data.exams.upcoming.map((exam, index) => (
                      <li
                        key={exam.id ?? index}
                        className="flex items-center justify-between py-2.5"
                      >
                        <span className="font-semibold text-slate-800">
                          {exam.courseName ?? "مقرر"}
                          {exam.examType ? ` — ${exam.examType}` : ""}
                        </span>
                        <span className="text-sm text-slate-500">
                          {dateTimeLabel(exam.startsAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="mt-6 rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="text-xl font-bold">حجوزات القاعات المعلّقة</h2>
                {data.bookings === null ? (
                  <p className="mt-4 text-slate-500">
                    بيانات الحجوزات غير متاحة بعد من قاعدة البيانات.
                  </p>
                ) : data.bookings.pending.length === 0 ? (
                  <p className="mt-4 text-slate-500">لا حجوزات معلّقة لقاعات قسمك.</p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100">
                    {data.bookings.pending.map((booking, index) => (
                      <li
                        key={booking.id ?? index}
                        className="flex items-center justify-between py-2.5"
                      >
                        <span className="font-semibold text-slate-800">
                          {booking.roomLabel ?? "قاعة"}
                        </span>
                        <span className="text-sm text-slate-500">
                          {dateTimeLabel(booking.startsAt)}
                          {booking.statusLabel ? ` · ${booking.statusLabel}` : ""}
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

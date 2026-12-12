"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSession } from "@/lib/auth/session";

/**
 * لوحة الطالب — مبنية على إطار فيجما «بوابة الطالب / الرئيسية» في ملف فارس
 * (vPZHTapzctGevunng6uCiY): شريط جانبي يمينًا، بطاقات مؤشرات ثلاث، جدول
 * محاضرات اليوم، وقسم ما يحتاج انتباهك. البيانات من GET
 * /api/student/dashboard برمز الدخول الحقيقي؛ أي قسم غير متاح يُوسم
 * «غير متاح بعد» ولا يُعرض برقم مختلق (قانون مطابقة فيجما + صدق البيانات).
 */

interface LectureToday {
  courseName: string | null;
  timeLabel: string | null;
  roomLabel: string | null;
  statusLabel: string | null;
}

interface StudentDashboardData {
  student: {
    id: string | null;
    studentNumber: string | null;
    level: string | null;
  } | null;
  stats: {
    lecturesToday: number | null;
    attendancePercent: number | null;
    pendingRequests: number | null;
  };
  lecturesToday: LectureToday[] | null;
  sections: Record<string, "ok" | "empty" | "unavailable">;
}

const NAV_ITEMS = [
  "الرئيسية",
  "بياناتي ومقرراتي",
  "الجدول الأسبوعي",
  "الحضور والغياب",
  "الأعذار والاعتراضات",
  "متابعة الطلبات",
  "الاختبارات",
  "التصويت",
  "التكليفات والإشعارات",
];

type LoadState =
  | { kind: "loading" }
  | { kind: "no-session" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: StudentDashboardData; userName: string | null };

function statValue(value: number | null, suffix = ""): string {
  return value === null ? "غير متاح بعد" : `${value}${suffix}`;
}

export default function StudentDashboardPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });

  useEffect(() => {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    let cancelled = false;
    fetch("/api/student/dashboard", {
      headers: { authorization: `Bearer ${session.token}` },
    })
      .then(async (response) => {
        if (response.status === 401) {
          if (!cancelled) setState({ kind: "no-session" });
          return;
        }
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = (await response.json()) as StudentDashboardData;
        if (!cancelled) {
          setState({
            kind: "ready",
            data,
            userName: session.user.name ?? null,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: "تعذّر تحميل بيانات اللوحة. تحقق من الاتصال ثم أعد المحاولة.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const todayLabel = new Intl.DateTimeFormat("ar-YE", {
    timeZone: "Asia/Aden",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  return (
    <div dir="rtl" className="min-h-screen bg-[#f3f1fa] text-slate-900">
      <div className="mx-auto flex max-w-7xl">
        {/* الشريط الجانبي — يختفي على الهاتف ويبقى الشريط العلوي */}
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-[#ece9f7] px-5 py-6 md:flex">
          <p className="text-2xl font-bold text-blue-600">UniAxis</p>
          <p className="mt-3 text-sm text-slate-600">جامعة الناصر</p>
          <p className="text-sm text-slate-500">قسم تقنية المعلومات</p>
          <p className="mt-5 font-semibold">بوابة الطالب</p>
          <nav className="mt-3 flex flex-col gap-1">
            {NAV_ITEMS.map((item, index) => (
              <span
                key={item}
                className={
                  index === 0
                    ? "rounded-lg bg-blue-600 px-4 py-2.5 font-semibold text-white"
                    : "rounded-lg px-4 py-2.5 text-slate-700"
                }
                aria-current={index === 0 ? "page" : undefined}
              >
                {item}
              </span>
            ))}
          </nav>
          <div className="mt-auto text-sm text-slate-500">
            {state.kind === "ready" && state.data.student ? (
              <>
                <p>
                  {state.userName ?? "الطالب"}
                  {state.data.student.studentNumber ? ` · ${state.data.student.studentNumber}` : ""}
                </p>
                {state.data.student.level ? <p>المستوى {state.data.student.level}</p> : null}
              </>
            ) : (
              <p>بوابة الطالب</p>
            )}
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-5 sm:px-8">
          <header className="flex items-center justify-between gap-4">
            <p className="font-semibold">جامعة الناصر / الطالب</p>
            <p className="text-sm text-slate-500">مساعدة · الحساب · الإشعارات</p>
          </header>

          <h1 className="mt-8 text-3xl font-bold">مرحبًا، يومك الأكاديمي يبدأ هنا</h1>
          <p className="mt-2 text-sm text-slate-500">{todayLabel}</p>

          {state.kind === "loading" ? (
            <p className="mt-10 text-slate-600">جارٍ تحميل بياناتك…</p>
          ) : null}

          {state.kind === "no-session" ? (
            <div className="mt-10 rounded-2xl bg-white p-6 shadow-sm">
              <p className="font-semibold">يلزم تسجيل الدخول لعرض لوحتك.</p>
              <Link
                href="/login"
                className="mt-4 inline-block rounded-lg bg-blue-600 px-5 py-2.5 font-semibold text-white"
              >
                تسجيل الدخول
              </Link>
            </div>
          ) : null}

          {state.kind === "error" ? (
            <p className="mt-10 rounded-2xl bg-white p-6 text-red-700 shadow-sm">{state.message}</p>
          ) : null}

          {state.kind === "ready" ? (
            <>
              <section className="mt-6 grid gap-4 sm:grid-cols-3">
                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <p className="text-sm text-slate-500">محاضرات اليوم</p>
                  <p className="mt-2 text-3xl font-bold">
                    {statValue(state.data.stats.lecturesToday)}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">من جدولك المسجّل فعليًا</p>
                </div>
                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <p className="text-sm text-slate-500">الحضور هذا الفصل</p>
                  <p className="mt-2 text-3xl font-bold">
                    {statValue(state.data.stats.attendancePercent, "٪")}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">النسب وفق السجلات المنشورة</p>
                </div>
                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <p className="text-sm text-slate-500">طلبات قيد المراجعة</p>
                  <p className="mt-2 text-3xl font-bold">
                    {statValue(state.data.stats.pendingRequests)}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">ستصلك نتيجة المراجعة هنا</p>
                </div>
              </section>

              <section className="mt-6 rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="text-xl font-bold">محاضرات اليوم</h2>
                {state.data.lecturesToday === null ? (
                  <p className="mt-4 text-slate-500">
                    بيانات المحاضرات غير متاحة بعد من قاعدة البيانات.
                  </p>
                ) : state.data.lecturesToday.length === 0 ? (
                  <p className="mt-4 text-slate-500">لا محاضرات مسجّلة لك اليوم.</p>
                ) : (
                  <div className="mt-4">
                    <table className="w-full text-right text-xs sm:text-sm">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600">
                          <th className="px-3 py-2 font-semibold">المقرر</th>
                          <th className="px-3 py-2 font-semibold">الوقت</th>
                          <th className="px-3 py-2 font-semibold">المكان</th>
                          <th className="px-3 py-2 font-semibold">الحالة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {state.data.lecturesToday.map((lecture, index) => (
                          <tr key={index} className="border-t border-slate-100">
                            <td className="px-3 py-2.5">{lecture.courseName ?? "—"}</td>
                            <td className="px-3 py-2.5" dir="ltr">
                              {lecture.timeLabel ?? "—"}
                            </td>
                            <td className="px-3 py-2.5">{lecture.roomLabel ?? "—"}</td>
                            <td className="px-3 py-2.5">{lecture.statusLabel ?? "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="mt-6 rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="text-xl font-bold">ما يحتاج انتباهك</h2>
                {state.data.stats.pendingRequests === null ? (
                  <p className="mt-4 text-slate-500">
                    بيانات الطلبات غير متاحة بعد من قاعدة البيانات.
                  </p>
                ) : state.data.stats.pendingRequests === 0 ? (
                  <p className="mt-4 text-slate-500">لا طلبات معلّقة تحتاج انتباهك الآن.</p>
                ) : (
                  <p className="mt-4 text-slate-700">
                    لديك {state.data.stats.pendingRequests} طلب قيد المراجعة — تابع حالته من «متابعة
                    الطلبات».
                  </p>
                )}
              </section>

              <p className="mt-6 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-700">
                الإعلانات وتغييرات القاعات تظهر في مركز الإشعارات.
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                <span className="rounded-lg bg-blue-600 px-5 py-2.5 font-semibold text-white">
                  عرض الجدول
                </span>
                <span className="rounded-lg bg-white px-5 py-2.5 font-semibold text-slate-700 shadow-sm">
                  متابعة طلباتي
                </span>
              </div>
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}

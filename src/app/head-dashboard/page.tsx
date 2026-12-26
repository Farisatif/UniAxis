"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

/**
 * /head-dashboard — لوحة رئيس القسم (مهمة Zeref «لوحة رئيس القسم»).
 * عرض تنفيذي وروابط فقط فوق /api/head-dashboard: لا إصدار اعتمادات
 * من اللوحة (الاعتماد من شاشة الطلبات)، ولا تقارير تفصيلية ولا
 * تصدير. حدود الربط الحي موثقة في headDashboardStore.ts، وبيانات
 * العرض المحلية موسومة في الشاشة.
 */

interface PendingRequest {
  id: string;
  typeLabel: string;
  title: string | null;
  ageLabel: string;
  overdue: boolean;
  href: string;
}

interface Dashboard {
  departmentId: string;
  isEmpty: boolean;
  emptyMessage: string | null;
  cards: { students: number; doctors: number; courses: number; termSections: number };
  attendance: { studentsRate: number | null; doctorsRate: number | null };
  pendingRequests: { total: number; byType: Record<string, number>; items: PendingRequest[] };
  schedules: { executed: number; scheduledWeekly: number };
  distribution: {
    bySection: Array<{
      sectionId: string;
      name: string;
      level: number | null;
      studentCount: number;
    }>;
    byLevel: Record<string, number>;
  };
  recentDecisions: Array<{
    id: string;
    title: string | null;
    decidedAt: string | null;
    href: string;
  }>;
  alerts: Array<{ kind: string; title: string; href: string }>;
  quickLinks: Array<{ key: string; label: string; href: string }>;
}

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; dashboard: Dashboard; note: string | null };

function rate(value: number | null): string {
  return value === null ? "غير متاح بعد" : `${value}٪`;
}

const cardStyle: React.CSSProperties = {
  background: "#fff",
  borderRadius: 16,
  padding: 16,
  boxShadow: "0 2px 10px #0001",
};

export default function HeadDashboardPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/head-dashboard");
      const data = await response.json();
      if (!response.ok || !data.success) {
        setState({ kind: "error", message: data.message ?? "تعذّر تحميل بيانات اللوحة" });
        return;
      }
      setState({ kind: "ready", dashboard: data.dashboard, note: data.note ?? null });
    } catch {
      setState({
        kind: "error",
        message: "تعذّر تحميل بيانات اللوحة. تحقق من الاتصال ثم أعد المحاولة.",
      });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const d = state.kind === "ready" ? state.dashboard : null;
  const cards = d
    ? [
        { label: "الطلاب", value: String(d.cards.students) },
        { label: "الدكاترة", value: String(d.cards.doctors) },
        { label: "المقررات", value: String(d.cards.courses) },
        { label: "شعب الفصل", value: String(d.cards.termSections) },
        { label: "حضور الطلاب", value: rate(d.attendance.studentsRate) },
        { label: "حضور الدكاترة", value: rate(d.attendance.doctorsRate) },
      ]
    : [];

  return (
    <div
      dir="rtl"
      style={{
        fontFamily: "system-ui, sans-serif",
        background: "#f4f6fb",
        color: "#17233f",
        minHeight: "100vh",
      }}
    >
      <header
        style={{
          background: "linear-gradient(135deg, #17233f, #5b3df0)",
          color: "#fff",
          padding: 20,
        }}
      >
        <h1 style={{ margin: 0 }}>لوحة رئيس القسم</h1>
        <p>قسم تقنية المعلومات — قراءة وتنقّل فقط، الاعتماد من شاشة الطلبات</p>
      </header>
      <main
        style={{
          maxWidth: 1100,
          margin: "0 auto",
          padding: 16,
          display: "grid",
          gap: 16,
        }}
      >
        {state.kind === "loading" ? <p style={{ color: "#667" }}>جارٍ تحميل البيانات…</p> : null}
        {state.kind === "error" ? (
          <section style={cardStyle}>
            <p style={{ color: "#b00020" }}>{state.message}</p>
            <button type="button" onClick={() => void load()}>
              إعادة المحاولة
            </button>
          </section>
        ) : null}
        {d ? (
          <>
            <p
              role="note"
              style={{
                borderInlineStart: "4px solid #d97706",
                padding: "8px 12px",
                background: "#fffbeb",
                borderRadius: 8,
                margin: 0,
              }}
            >
              بيانات عرض محلية لتوضيح اللوحة — ليست أرقام القسم الحقيقية، والربط الحي بقاعدة
              البيانات دين موثق عند تجهيز البيئة.
            </p>
            {d.isEmpty && d.emptyMessage ? (
              <section style={cardStyle}>{d.emptyMessage}</section>
            ) : null}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: 12,
              }}
            >
              {cards.map((card) => (
                <div key={card.label} style={cardStyle}>
                  {card.label}
                  <b style={{ fontSize: 32, display: "block" }}>{card.value}</b>
                </div>
              ))}
            </div>
            <section style={cardStyle}>
              <h2>طلبات بانتظار اعتمادك ({d.pendingRequests.total})</h2>
              {d.pendingRequests.items.length ? (
                d.pendingRequests.items.map((r) => (
                  <p key={r.id}>
                    <Link href={r.href} style={{ color: "#5b3df0" }}>
                      {r.title ?? r.typeLabel}
                    </Link>{" "}
                    — {r.typeLabel}، منذ {r.ageLabel}
                    {r.overdue ? " (تجاوز الانتظار)" : ""}
                  </p>
                ))
              ) : (
                <p>لا طلبات معلقة.</p>
              )}
              <p style={{ color: "#667" }}>الاعتماد نفسه من شاشة الطلبات، لا من هذه اللوحة.</p>
            </section>
            <section style={cardStyle}>
              <h2>الجداول</h2>
              <p>
                منفذة: {d.schedules.executed} — مجدولة أسبوعيًا: {d.schedules.scheduledWeekly}
              </p>
            </section>
            <section style={cardStyle}>
              <h2>توزيع الطلاب</h2>
              {d.distribution.bySection.length ? (
                d.distribution.bySection.map((s) => (
                  <p key={s.sectionId}>
                    {s.name}
                    {s.level !== null ? ` — المستوى ${s.level}` : ""}: {s.studentCount} طالب
                  </p>
                ))
              ) : (
                <p>لا شعب في الفصل الحالي بعد.</p>
              )}
              {Object.entries(d.distribution.byLevel).map(([level, count]) => (
                <p key={level}>
                  المستوى {level}: {count} طالب
                </p>
              ))}
            </section>
            <section style={cardStyle}>
              <h2>أحدث قراراتك</h2>
              {d.recentDecisions.length ? (
                d.recentDecisions.map((decision) => (
                  <p key={decision.id}>
                    <Link href={decision.href} style={{ color: "#5b3df0" }}>
                      {decision.title ?? "قرار"}
                    </Link>
                    {decision.decidedAt ? ` — ${decision.decidedAt.slice(0, 10)}` : ""}
                  </p>
                ))
              ) : (
                <p>لا قرارات مسجلة بعد.</p>
              )}
            </section>
            <section style={cardStyle}>
              <h2>التنبيهات الإدارية</h2>
              {d.alerts.length ? (
                d.alerts.map((alert, index) => (
                  <p
                    key={`${alert.kind}-${index}`}
                    style={{
                      borderInlineStart: "4px solid #d97706",
                      padding: "8px 12px",
                      background: "#fffbeb",
                      borderRadius: 8,
                    }}
                  >
                    <Link href={alert.href} style={{ color: "#5b3df0" }}>
                      {alert.title}
                    </Link>
                  </p>
                ))
              ) : (
                <p>لا تنبيهات.</p>
              )}
            </section>
            <section style={cardStyle}>
              <h2>روابط سريعة</h2>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                {d.quickLinks.map((link) => (
                  <Link key={link.key} href={link.href} style={{ color: "#5b3df0" }}>
                    {link.label}
                  </Link>
                ))}
              </div>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}

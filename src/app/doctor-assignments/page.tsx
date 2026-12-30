"use client";

/**
 * شاشة تكليف الدكاترة — مهمة Zeref «تكليف الدكاترة» (30 ديسمبر 2026).
 * احتياج الشعب غير المغطاة مصنفًا بالقسم والتخصص وعددًا لكل مقرر،
 * ترشيح مطابق تخصصًا وخبرة وعبئًا، إسناد يدوي بسبب تجاوز موثق،
 * اعتماد رئيس القسم قبل التثبيت، إلغاء/استبدال بسبب محفوظ، جدول
 * دكتور بالفصل، توزيع قسم، تصدير CSV وطباعة. لا بيانات وهمية؛
 * غياب الجلسة أو 401/403 رسالة صريحة.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { getSession } from "@/lib/auth/session";
import {
  APPROVAL_LABELS,
  type AssignmentRow,
  type Candidate,
  type CourseRef,
  type DoctorRef,
  type JoinedAssignment,
  type SectionRef,
  type UncoveredSection,
  type Workload,
} from "@/lib/assignments/assignmentView";

interface Overview {
  terms: { id: string; name: string }[];
  doctors: DoctorRef[];
  courses: CourseRef[];
  sections: SectionRef[];
  assignments: JoinedAssignment[];
  uncovered: UncoveredSection[];
  needByCourse: {
    courseId: string;
    courseCode: string | null;
    courseTitle: string;
    departmentName: string | null;
    specialization: string | null;
    uncoveredCount: number;
  }[];
  distribution: {
    departmentId: string | null;
    departmentName: string;
    total: number;
    covered: number;
    uncovered: number;
    pending: number;
  }[];
  workloads: (Workload & { doctor: DoctorRef })[];
  counters: { uncovered: number; pending: number; approved: number };
  roles: string[];
}

type LoadState =
  | { kind: "loading" }
  | { kind: "no-session" }
  | { kind: "forbidden" }
  | { kind: "error" }
  | { kind: "ready"; data: Overview };

const inputClass = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900";
const btnClass =
  "rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50";
const ghostClass =
  "rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50";

async function api<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (res.status === 401) throw Object.assign(new Error("no-session"), { status: 401 });
  if (res.status === 403) throw Object.assign(new Error("forbidden"), { status: 403 });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? "تعذّر تنفيذ الطلب.");
  return (body?.data ?? body) as T;
}

export default function DoctorAssignmentsPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [termId, setTermId] = useState("");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedSection, setSelectedSection] = useState("");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [doctorId, setDoctorId] = useState("");
  const [weeklyHours, setWeeklyHours] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [scheduleDoctor, setScheduleDoctor] = useState("");

  const load = useCallback(async () => {
    const session = getSession();
    if (!session) return setState({ kind: "no-session" });
    try {
      const data = await api<Overview>(
        `/api/doctor-assignments${termId ? `?term_id=${encodeURIComponent(termId)}` : ""}`,
        session.token,
      );
      setState({ kind: "ready", data });
    } catch (e) {
      const s = (e as { status?: number }).status;
      setState(
        s === 401 ? { kind: "no-session" } : s === 403 ? { kind: "forbidden" } : { kind: "error" },
      );
    }
  }, [termId]);
  useEffect(() => {
    void load();
  }, [load]);

  const data = state.kind === "ready" ? state.data : null;
  const uncovered = useMemo(
    () =>
      (data?.uncovered ?? []).filter((u) =>
        `${u.course?.title ?? ""} ${u.course?.code ?? ""} ${u.section.section_code ?? ""} ${u.specialization ?? ""}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      ),
    [data, query],
  );
  const schedule = useMemo(
    () =>
      (data?.assignments ?? []).filter(
        (j) =>
          j.assignment.instructor_id === scheduleDoctor &&
          j.assignment.status === "active" &&
          (j.assignment.approval_status == null || j.assignment.approval_status === "approved"),
      ),
    [data, scheduleDoctor],
  );

  async function chooseSection(sectionId: string) {
    setSelectedSection(sectionId);
    setDoctorId("");
    setCandidates([]);
    const session = getSession();
    if (!session || !sectionId) return;
    try {
      const rows = await api<Candidate[]>(
        `/api/doctor-assignments?section_id=${encodeURIComponent(sectionId)}`,
        session.token,
      );
      setCandidates(rows);
      const top = rows.find((c) => c.eligible);
      if (top) setDoctorId(top.doctor.id);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذّر جلب الترشيحات.");
    }
  }

  async function propose() {
    const session = getSession();
    if (!session) return setState({ kind: "no-session" });
    if (!selectedSection || !doctorId) return setMessage("اختر شعبة غير مغطاة ودكتورًا أولًا.");
    setSaving(true);
    setMessage(null);
    try {
      const result = await api<{ warnings: string[] }>("/api/doctor-assignments", session.token, {
        method: "POST",
        body: JSON.stringify({
          instructor_id: doctorId,
          section_id: selectedSection,
          weekly_hours: weeklyHours ? Number(weeklyHours) : null,
          override_reason: overrideReason.trim() || null,
        }),
      });
      setMessage(
        "أُنشئ مقترح التكليف بانتظار اعتماد رئيس القسم — لا يثبت ولا يدخل العبء قبل الاعتماد." +
          (result.warnings.length ? ` تنبيهات موثقة: ${result.warnings.join("؛ ")}` : ""),
      );
      setOverrideReason("");
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذّر إنشاء المقترح.");
    } finally {
      setSaving(false);
    }
  }

  async function decide(
    assignment: AssignmentRow,
    action: "approve" | "reject" | "cancel" | "replace",
  ) {
    const session = getSession();
    if (!session || !data) return;
    let reason = "";
    let replacement: Record<string, unknown> | undefined;
    if (action !== "approve") {
      reason = window.prompt("سبب الرفض/الإلغاء/الاستبدال (يُحفظ في سجل المراجعة):") ?? "";
      if (!reason.trim()) return setMessage("السبب مطلوب ويُحفظ — أُلغي الإجراء.");
    }
    if (action === "replace") {
      const names = data.doctors.map((d, i) => `${i + 1}. ${d.name}`).join("\n");
      const pick = window.prompt(`رقم الدكتور البديل:\n${names}`);
      const alt = data.doctors[Number(pick) - 1];
      if (!alt) return setMessage("اختيار بديل غير صالح — أُلغي الاستبدال.");
      const override =
        window.prompt(
          "سبب تجاوز إن خالف البديل الترشيح أو الحد الأقصى (اتركه فارغًا إن لم يلزم):",
        ) ?? "";
      replacement = { instructor_id: alt.id, override_reason: override.trim() || null };
    }
    setSaving(true);
    setMessage(null);
    try {
      const result = await api<{ notified: boolean }>(
        `/api/doctor-assignments/${assignment.id}`,
        session.token,
        {
          method: "PATCH",
          body: JSON.stringify({ action, reason, replacement }),
        },
      );
      setMessage(
        action === "approve"
          ? result.notified
            ? "اعتُمد التكليف وثُبّت وأُخطر الدكتور فورًا."
            : "اعتُمد التكليف وثُبّت؛ تعذّر إخطار الدكتور داخليًا."
          : action === "replace"
            ? "أُنشئ مقترح الاستبدال بانتظار الاعتماد؛ القديم مثبت حتى اعتماد الجديد."
            : "تم وحُفظ السبب في سجل المراجعة وتحدّث العبء والاحتياج.",
      );
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذّر تنفيذ القرار.");
    } finally {
      setSaving(false);
    }
  }

  async function exportCsv() {
    const session = getSession();
    if (!session) return;
    const res = await fetch(
      `/api/doctor-assignments?format=csv${termId ? `&term_id=${encodeURIComponent(termId)}` : ""}`,
      { headers: { Authorization: `Bearer ${session.token}` } },
    );
    if (!res.ok) return setMessage("تعذّر تصدير القائمة.");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "doctor-assignments.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (state.kind !== "ready")
    return (
      <main dir="rtl" className="min-h-screen bg-slate-50 p-6 text-slate-900">
        <h1 className="text-2xl font-bold">تكليف الدكاترة</h1>
        <p className="mt-4 text-slate-600">
          {state.kind === "loading"
            ? "جارٍ تحميل الاحتياج والتكليفات…"
            : state.kind === "no-session"
              ? "سجّل الدخول أولًا لعرض تكليف الدكاترة."
              : state.kind === "forbidden"
                ? "لا صلاحية لك على تكليف الدكاترة في هذا القسم."
                : "تعذّر تحميل البيانات — أعد المحاولة."}
        </p>
      </main>
    );

  const ready = state.data;
  return (
    <main dir="rtl" className="min-h-screen bg-slate-50 p-4 text-slate-900 sm:p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div>
            <h1 className="text-2xl font-bold">تكليف الدكاترة</h1>
            <p className="text-sm text-slate-600">
              احتياج غير مغطى وترشيح وعبء واعتماد رئيس القسم قبل التثبيت
            </p>
          </div>
          <div className="flex gap-2">
            <button className={ghostClass} onClick={() => void exportCsv()}>
              تصدير CSV
            </button>
            <button className={ghostClass} onClick={() => window.print()}>
              طباعة
            </button>
          </div>
        </header>

        {message && (
          <p className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm print:hidden">
            {message}
          </p>
        )}

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            ["شعب غير مغطاة", ready.counters.uncovered],
            ["بانتظار الاعتماد", ready.counters.pending],
            ["تكليفات معتمدة", ready.counters.approved],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-1 text-3xl font-bold">{value}</p>
            </div>
          ))}
        </section>

        <section className="flex flex-wrap gap-3 print:hidden">
          <label className="min-w-52 flex-1 text-sm">
            الفصل الدراسي
            <select
              className={inputClass}
              value={termId}
              onChange={(e) => setTermId(e.target.value)}
            >
              <option value="">كل الفصول</option>
              {ready.terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-52 flex-1 text-sm">
            بحث في الاحتياج
            <input
              className={inputClass}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="مقرر أو شعبة أو تخصص"
            />
          </label>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-3 text-lg font-semibold">توزيع القسم والاحتياج لكل مقرر</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-right text-slate-500">
                  <th className="py-2">القسم</th>
                  <th>الشعب</th>
                  <th>المغطاة</th>
                  <th>غير المغطاة</th>
                  <th>بانتظار الاعتماد</th>
                </tr>
              </thead>
              <tbody>
                {ready.distribution.map((d) => (
                  <tr key={d.departmentId ?? d.departmentName} className="border-b last:border-0">
                    <td className="py-2">{d.departmentName}</td>
                    <td>{d.total}</td>
                    <td>{d.covered}</td>
                    <td className={d.uncovered ? "font-bold text-red-600" : ""}>{d.uncovered}</td>
                    <td>{d.pending}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {ready.needByCourse.length > 0 && (
            <p className="mt-3 text-sm text-slate-600">
              احتياج المقررات:{" "}
              {ready.needByCourse.map((n) => `${n.courseTitle} (${n.uncoveredCount})`).join("، ")}
            </p>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 print:hidden">
          <h2 className="mb-3 text-lg font-semibold">الشعب غير المغطاة والترشيح</h2>
          {uncovered.length === 0 ? (
            <p className="text-sm text-emerald-700">لا شعبة غير مغطاة في هذا النطاق.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-right text-slate-500">
                    <th className="py-2">المقرر</th>
                    <th>الشعبة</th>
                    <th>القسم / التخصص</th>
                    <th>الساعات</th>
                    <th>مقترحات معلقة</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {uncovered.map((u) => (
                    <tr key={u.section.id} className="border-b last:border-0">
                      <td className="py-2">
                        {u.course?.title} {u.course?.code ? `(${u.course.code})` : ""}
                      </td>
                      <td>{u.section.section_code}</td>
                      <td>
                        {u.departmentName ?? "—"} / {u.specialization ?? "بلا تخصص مقرر"}
                      </td>
                      <td>{u.weeklyHours}</td>
                      <td>{u.pendingCount}</td>
                      <td>
                        <button
                          className={ghostClass}
                          onClick={() => void chooseSection(u.section.id)}
                        >
                          ترشيح دكتور
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {selectedSection && (
            <div className="mt-4 space-y-3 rounded-lg bg-slate-50 p-4">
              <label className="block text-sm">
                الدكتور المرشح (الأول هو الترشيح الأقوى)
                <select
                  className={inputClass}
                  value={doctorId}
                  onChange={(e) => setDoctorId(e.target.value)}
                >
                  <option value="">اختر دكتورًا</option>
                  {candidates.map((c, i) => (
                    <option key={c.doctor.id} value={c.doctor.id} disabled={!c.eligible}>
                      {i + 1}. {c.doctor.name} — {c.reasons.join("؛ ")}
                      {c.blockers.length ? ` (${c.blockers.join("؛ ")})` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  ساعات أسبوعية (اختياري — وإلا ساعات المقرر)
                  <input
                    className={inputClass}
                    type="number"
                    min="1"
                    max="30"
                    value={weeklyHours}
                    onChange={(e) => setWeeklyHours(e.target.value)}
                  />
                </label>
                <label className="text-sm">
                  سبب تجاوز موثق (يلزم عند مخالفة الترشيح أو تجاوز الحد)
                  <input
                    className={inputClass}
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                  />
                </label>
              </div>
              <button className={btnClass} disabled={saving} onClick={() => void propose()}>
                إنشاء مقترح بانتظار اعتماد رئيس القسم
              </button>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-3 text-lg font-semibold">عبء الدكاترة وحدودهم</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-right text-slate-500">
                  <th className="py-2">الدكتور</th>
                  <th>التخصص / الدرجة</th>
                  <th>التعاقد</th>
                  <th>العبء</th>
                  <th>الحد الأقصى</th>
                  <th>المتبقي</th>
                </tr>
              </thead>
              <tbody>
                {ready.workloads.map((w) => (
                  <tr key={w.doctor.id} className="border-b last:border-0">
                    <td className="py-2">{w.doctor.name}</td>
                    <td>
                      {w.doctor.specialization ?? "—"} / {w.doctor.academic_degree ?? "—"}
                    </td>
                    <td>{w.doctor.contract_type ?? "full_time"}</td>
                    <td className={w.overMax ? "font-bold text-red-600" : ""}>{w.hours}</td>
                    <td>{w.maxHours}</td>
                    <td>{w.remaining}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-3 text-lg font-semibold">التكليفات وقراراتها</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-right text-slate-500">
                  <th className="py-2">الدكتور</th>
                  <th>المقرر / الشعبة</th>
                  <th>الفصل</th>
                  <th>الساعات</th>
                  <th>الحالة</th>
                  <th>الأسباب</th>
                  <th className="print:hidden" />
                </tr>
              </thead>
              <tbody>
                {ready.assignments.map((j) => (
                  <tr key={j.assignment.id} className="border-b last:border-0">
                    <td className="py-2">{j.doctor?.name ?? j.assignment.instructor_id}</td>
                    <td>
                      {j.course?.title} / {j.section?.section_code}
                    </td>
                    <td>{j.section?.term_name ?? "—"}</td>
                    <td>{j.weeklyHours}</td>
                    <td>
                      {APPROVAL_LABELS[j.assignment.approval_status ?? "approved"] ??
                        j.assignment.approval_status}
                    </td>
                    <td className="max-w-56 text-xs text-slate-600">
                      {[j.assignment.override_reason, j.assignment.change_reason]
                        .filter(Boolean)
                        .join("؛ ") || "—"}
                    </td>
                    <td className="print:hidden">
                      <div className="flex flex-wrap gap-1">
                        {j.assignment.approval_status === "pending" && (
                          <>
                            <button
                              className={btnClass}
                              disabled={saving}
                              onClick={() => void decide(j.assignment, "approve")}
                            >
                              اعتماد
                            </button>
                            <button
                              className={ghostClass}
                              disabled={saving}
                              onClick={() => void decide(j.assignment, "reject")}
                            >
                              رفض
                            </button>
                          </>
                        )}
                        {j.assignment.status === "active" &&
                          j.assignment.approval_status !== "pending" && (
                            <>
                              <button
                                className={ghostClass}
                                disabled={saving}
                                onClick={() => void decide(j.assignment, "replace")}
                              >
                                استبدال
                              </button>
                              <button
                                className={ghostClass}
                                disabled={saving}
                                onClick={() => void decide(j.assignment, "cancel")}
                              >
                                إلغاء
                              </button>
                            </>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-3 text-lg font-semibold">جدول دكتور</h2>
          <label className="block max-w-md text-sm print:hidden">
            الدكتور
            <select
              className={inputClass}
              value={scheduleDoctor}
              onChange={(e) => setScheduleDoctor(e.target.value)}
            >
              <option value="">اختر دكتورًا لعرض جدوله المعتمد</option>
              {ready.doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          {scheduleDoctor &&
            (schedule.length === 0 ? (
              <p className="mt-3 text-sm text-slate-600">
                لا تكليف معتمد لهذا الدكتور في هذا الفصل.
              </p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm">
                {schedule.map((j) => (
                  <li key={j.assignment.id} className="rounded-lg bg-slate-50 px-3 py-2">
                    {j.course?.title} — شعبة {j.section?.section_code} (
                    {j.section?.term_name ?? "—"}) — {j.weeklyHours} ساعة أسبوعيًا
                    {j.lectures.length > 0 && (
                      <span className="block text-slate-600">
                        المواعيد:{" "}
                        {j.lectures.map((l) => `${l.starts_at} إلى ${l.ends_at}`).join("، ")}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ))}
        </section>
      </div>
    </main>
  );
}

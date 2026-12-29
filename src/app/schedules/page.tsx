"use client";

/**
 * شاشة الجداول الدراسية — مهمة Zeref «الجداول» (29 ديسمبر 2026).
 * الربط حي: /api/schedules فوق lectures القائم في Supabase، وأسماء
 * الشعب والمقررات والقاعات والدكاترة من مساراتها، وكلها مقيدة
 * بنطاق قسم المستخدم خادميًا. عرض أسبوعي/يومي، تصفية بالقاعة
 * والدكتور والشعبة والفصل، بحث فوري بلا إعادة تحميل، إبراز
 * تعارضي القاعة والدكتور، طباعة نظيفة، وإنشاء/تعديل/حذف مدقّق.
 * لا بيانات تجريبية؛ غياب الجلسة أو الصلاحية رسالة صريحة.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { getSession } from "@/lib/auth/session";
import {
  filterSchedules,
  formConflicts,
  joinSchedules,
  schedulesOverview,
  validateScheduleForm,
  SCHEDULE_STATUS_LABELS,
  type ApiCourseRef,
  type ApiDoctorRef,
  type ApiRoomRef,
  type ApiSchedule,
  type ApiSectionRef,
  type ScheduleForm,
  type ScheduleRow,
} from "@/lib/schedules/scheduleView";

type LoadState =
  | { kind: "loading" }
  | { kind: "no-session" }
  | { kind: "forbidden" }
  | { kind: "error" }
  | {
      kind: "ready";
      schedules: ApiSchedule[];
      rows: ScheduleRow[];
      sections: ApiSectionRef[];
      rooms: ApiRoomRef[];
      doctors: ApiDoctorRef[];
    };

const EMPTY: ScheduleForm = {
  section_id: "",
  instructor_id: "",
  room_id: "",
  starts_at: "",
  ends_at: "",
  status: "scheduled",
};
const inputClass = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
const DAY_NAMES = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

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

export default function SchedulesPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [query, setQuery] = useState("");
  const [room, setRoom] = useState("");
  const [doctor, setDoctor] = useState("");
  const [section, setSection] = useState("");
  const [term, setTerm] = useState("");
  const [view, setView] = useState<"week" | "day">("week");
  const [weekday, setWeekday] = useState<number>(new Date().getDay());
  const [form, setForm] = useState<ScheduleForm>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    try {
      const [schedules, sections, courses, rooms] = await Promise.all([
        api<ApiSchedule[]>("/api/schedules", session.token),
        api<ApiSectionRef[]>("/api/sections", session.token),
        api<ApiCourseRef[]>("/api/courses", session.token),
        api<ApiRoomRef[]>("/api/rooms", session.token),
      ]);
      // أسماء الدكاترة أفضل جهد: غياب صلاحيتها لا يعطّل الجدول.
      const doctorsBody = await api<{ doctors?: ApiDoctorRef[] }>(
        "/api/doctors",
        session.token,
      ).catch(() => ({ doctors: [] as ApiDoctorRef[] }));
      const doctors = doctorsBody.doctors ?? [];
      setState({
        kind: "ready",
        schedules,
        rows: joinSchedules(schedules, sections, courses, rooms, doctors),
        sections,
        rooms,
        doctors,
      });
    } catch (e) {
      const s = (e as { status?: number }).status;
      setState(
        s === 401 ? { kind: "no-session" } : s === 403 ? { kind: "forbidden" } : { kind: "error" },
      );
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => (state.kind === "ready" ? state.rows : []), [state]);
  const visible = useMemo(
    () =>
      filterSchedules(rows, {
        query,
        roomId: room || null,
        instructorId: doctor || null,
        sectionId: section || null,
        termId: term || null,
        weekday: view === "day" ? weekday : null,
      }),
    [rows, query, room, doctor, section, term, view, weekday],
  );
  const overview = schedulesOverview(rows);
  const terms = useMemo(
    () => [...new Set(rows.map((r) => r.termId).filter(Boolean))] as string[],
    [rows],
  );
  const candidateConflicts =
    state.kind === "ready" && form.starts_at && form.ends_at
      ? formConflicts(state.schedules, form, editingId ?? undefined)
      : { room: false, doctor: false };

  async function save() {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    const errs = validateScheduleForm(form);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    setMessage(null);
    try {
      const payload: Record<string, unknown> = {
        section_id: form.section_id,
        starts_at: new Date(form.starts_at).toISOString(),
        ends_at: new Date(form.ends_at).toISOString(),
        status: form.status,
      };
      if (form.instructor_id) payload.instructor_id = form.instructor_id;
      if (form.room_id) payload.room_id = form.room_id;
      if (editingId)
        await api(`/api/schedules/${editingId}`, session.token, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      else
        await api("/api/schedules", session.token, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      setForm(EMPTY);
      setEditingId(null);
      setMessage(editingId ? "حُفظ تعديل المحاضرة في الجدول." : "أُضيفت المحاضرة إلى الجدول.");
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذّر الحفظ.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(row: ScheduleRow) {
    const session = getSession();
    if (!session) return;
    if (!window.confirm(`حذف محاضرة ${row.courseLabel} يوم ${row.dayLabel} ${row.timeLabel}؟`))
      return;
    try {
      await api(`/api/schedules/${row.id}`, session.token, { method: "DELETE" });
      setMessage("حُذفت المحاضرة من الجدول.");
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذّر الحذف.");
    }
  }

  if (state.kind === "loading")
    return (
      <main className="p-6" dir="rtl">
        جارٍ تحميل الجداول…
      </main>
    );
  if (state.kind === "no-session")
    return (
      <main className="p-6" dir="rtl">
        سجّل الدخول أولًا لعرض الجداول الدراسية.
      </main>
    );
  if (state.kind === "forbidden")
    return (
      <main className="p-6" dir="rtl">
        لا صلاحية لعرض جداول هذا القسم.
      </main>
    );
  if (state.kind === "error")
    return (
      <main className="p-6" dir="rtl">
        تعذّر تحميل الجداول من الخدمة. تحقق من الاتصال ثم أعد المحاولة.
      </main>
    );

  const byDay = DAY_NAMES.map((name, day) => ({
    name,
    rows: visible.filter((r) => new Date(r.starts_at).getDay() === day),
  })).filter((g) => view === "week" || g.rows.length > 0);

  return (
    <main className="mx-auto max-w-6xl p-4" dir="rtl">
      <style>{`@media print { .no-print { display: none !important; } main { max-width: 100% !important; } }`}</style>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">الجداول الدراسية</h1>
        <div className="no-print flex gap-2">
          <button
            type="button"
            className={`rounded-lg px-4 py-2 text-sm ${view === "week" ? "bg-blue-700 text-white" : "bg-slate-100"}`}
            onClick={() => setView("week")}
          >
            أسبوعي
          </button>
          <button
            type="button"
            className={`rounded-lg px-4 py-2 text-sm ${view === "day" ? "bg-blue-700 text-white" : "bg-slate-100"}`}
            onClick={() => setView("day")}
          >
            يومي
          </button>
          <button
            type="button"
            className="rounded-lg bg-slate-800 px-4 py-2 text-sm text-white"
            onClick={() => window.print()}
          >
            طباعة
          </button>
        </div>
      </div>

      <section className="mt-4 grid grid-cols-3 gap-3">
        {[
          ["محاضرات الجدول", overview.total],
          ["تعارضات قاعة", overview.roomConflicts],
          ["تعارضات دكتور", overview.doctorConflicts],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-white p-4 shadow-sm">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="text-xl font-bold">{value}</p>
          </div>
        ))}
      </section>

      <section className="no-print mt-6 rounded-xl bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-5">
          <input
            className={inputClass}
            type="search"
            placeholder="بحث بالمقرر أو الدكتور أو القاعة"
            aria-label="بحث"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className={inputClass}
            aria-label="فلتر القاعة"
            value={room}
            onChange={(e) => setRoom(e.target.value)}
          >
            <option value="">كل القاعات</option>
            {state.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name ?? r.code ?? r.id}
              </option>
            ))}
          </select>
          <select
            className={inputClass}
            aria-label="فلتر الدكتور"
            value={doctor}
            onChange={(e) => setDoctor(e.target.value)}
          >
            <option value="">كل الدكاترة</option>
            {state.doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.full_name ?? d.name ?? d.id}
              </option>
            ))}
          </select>
          <select
            className={inputClass}
            aria-label="فلتر الشعبة"
            value={section}
            onChange={(e) => setSection(e.target.value)}
          >
            <option value="">كل الشعب</option>
            {state.sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.section_code}
              </option>
            ))}
          </select>
          <select
            className={inputClass}
            aria-label="فلتر الفصل"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          >
            <option value="">كل الفصول</option>
            {terms.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        {view === "day" && (
          <div className="mt-3 flex flex-wrap gap-2">
            {DAY_NAMES.map((name, day) => (
              <button
                key={name}
                type="button"
                className={`rounded-lg px-3 py-1 text-sm ${weekday === day ? "bg-blue-700 text-white" : "bg-slate-100"}`}
                onClick={() => setWeekday(day)}
              >
                {name}
              </button>
            ))}
          </div>
        )}
      </section>

      {visible.length === 0 && (
        <p className="mt-6 rounded-xl bg-white p-6 text-center text-slate-500 shadow-sm">
          {rows.length === 0
            ? "لا محاضرات في جدول نطاق قسمك بعد — أضف أول محاضرة من النموذج أسفله"
            : "لا محاضرات مطابقة للبحث والفلاتر"}
        </p>
      )}

      {byDay.map((group) => (
        <section key={group.name} className="mt-6 rounded-xl bg-white p-4 shadow-sm">
          <h2 className="font-bold">{group.name}</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2">الوقت</th>
                  <th className="py-2">المقرر</th>
                  <th className="py-2">الشعبة</th>
                  <th className="py-2">الدكتور</th>
                  <th className="py-2">القاعة</th>
                  <th className="py-2">الحالة</th>
                  <th className="no-print py-2">إجراء</th>
                </tr>
              </thead>
              <tbody>
                {group.rows.map((row) => (
                  <tr
                    key={row.id}
                    className={`border-b border-slate-100 ${row.roomConflict || row.doctorConflict ? "bg-red-50" : ""}`}
                  >
                    <td className="py-2 font-medium">{row.timeLabel}</td>
                    <td className="py-2">{row.courseLabel}</td>
                    <td className="py-2">{row.sectionLabel}</td>
                    <td className="py-2">
                      {row.doctorLabel}
                      {row.doctorConflict && (
                        <span className="font-bold text-red-700"> ⚠ تعارض دكتور</span>
                      )}
                    </td>
                    <td className="py-2">
                      {row.roomLabel}
                      {row.roomConflict && (
                        <span className="font-bold text-red-700"> ⚠ تعارض قاعة</span>
                      )}
                    </td>
                    <td className="py-2">
                      {SCHEDULE_STATUS_LABELS[row.status ?? "scheduled"] ?? row.status}
                    </td>
                    <td className="no-print py-2">
                      <button
                        type="button"
                        className="rounded-lg bg-slate-100 px-3 py-1"
                        onClick={() => {
                          setEditingId(row.id);
                          setForm({
                            section_id: row.section_id,
                            instructor_id: row.instructor_id ?? "",
                            room_id: row.room_id ?? "",
                            starts_at: row.starts_at.slice(0, 16),
                            ends_at: row.ends_at.slice(0, 16),
                            status: row.status ?? "scheduled",
                          });
                        }}
                      >
                        تعديل
                      </button>{" "}
                      <button
                        type="button"
                        className="rounded-lg bg-red-50 px-3 py-1 text-red-700"
                        onClick={() => void remove(row)}
                      >
                        حذف
                      </button>
                    </td>
                  </tr>
                ))}
                {group.rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-4 text-center text-slate-400">
                      لا محاضرات
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <section className="no-print mt-6 rounded-xl bg-white p-4 shadow-sm">
        <h2 className="font-bold">
          {editingId ? "تعديل محاضرة في الجدول" : "إضافة محاضرة للجدول"}
        </h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="text-sm">
            الشعبة
            <select
              className={inputClass}
              value={form.section_id}
              onChange={(e) => setForm({ ...form, section_id: e.target.value })}
            >
              <option value="">اختر شعبة من قسمك</option>
              {state.sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.section_code}
                </option>
              ))}
            </select>
            {errors.section_id && <span className="text-red-600">{errors.section_id}</span>}
          </label>
          <label className="text-sm">
            الدكتور
            <select
              className={inputClass}
              value={form.instructor_id}
              onChange={(e) => setForm({ ...form, instructor_id: e.target.value })}
            >
              <option value="">بلا دكتور محدد</option>
              {state.doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name ?? d.name ?? d.id}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            القاعة
            <select
              className={inputClass}
              value={form.room_id}
              onChange={(e) => setForm({ ...form, room_id: e.target.value })}
            >
              <option value="">بلا قاعة محددة</option>
              {state.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name ?? r.code ?? r.id}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            الحالة
            <select
              className={inputClass}
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              {Object.entries(SCHEDULE_STATUS_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            وقت البدء
            <input
              className={inputClass}
              type="datetime-local"
              value={form.starts_at}
              onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
            />
            {errors.starts_at && <span className="text-red-600">{errors.starts_at}</span>}
          </label>
          <label className="text-sm">
            وقت الانتهاء
            <input
              className={inputClass}
              type="datetime-local"
              value={form.ends_at}
              onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
            />
            {errors.ends_at && <span className="text-red-600">{errors.ends_at}</span>}
          </label>
        </div>
        {(candidateConflicts.room || candidateConflicts.doctor) && (
          <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm font-bold text-red-700">
            تحذير: هذا الموعد يتعارض مع محاضرة قائمة
            {candidateConflicts.room ? " في القاعة نفسها" : ""}
            {candidateConflicts.room && candidateConflicts.doctor ? " و" : ""}
            {candidateConflicts.doctor ? " للدكتور نفسه" : ""}.
          </p>
        )}
        {message && <p className="mt-3 text-sm">{message}</p>}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void save()}
            className="rounded-lg bg-blue-700 px-5 py-2 text-white disabled:opacity-50"
          >
            {saving ? "جارٍ الحفظ…" : editingId ? "حفظ التعديل" : "إضافة المحاضرة"}
          </button>
          {editingId && (
            <button
              type="button"
              className="rounded-lg bg-slate-100 px-5 py-2"
              onClick={() => {
                setEditingId(null);
                setForm(EMPTY);
              }}
            >
              إلغاء التعديل
            </button>
          )}
        </div>
      </section>
    </main>
  );
}

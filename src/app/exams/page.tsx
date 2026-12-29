"use client";

/**
 * شاشة الاختبارات — مهمة Zeref «الاختبارات».
 * ربط حي بـ /api/exams و/api/sections و/api/courses مقيدة بنطاق
 * القسم والدور خادميًا (طالب: شعب تسجيلاته، دكتور: شعبه المسندة).
 * لا بيانات وهمية؛ غياب الجلسة أو 401/403 رسالة صريحة، والتعارضات
 * (قاعة/طالب/دكتور) مبرزة ومحذّر منها قبل الحفظ.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { getSession } from "@/lib/auth/session";
import {
  CONFLICT_LABELS,
  EXAM_STATUS_LABELS,
  EXAM_TYPE_LABELS,
  examsOverview,
  filterExams,
  isDuplicateExam,
  joinExams,
  proposedConflicts,
  validateExamForm,
  type ApiCourseRef,
  type ApiExam,
  type ApiSectionRef,
  type ExamForm,
  type ExamRow,
} from "@/lib/exams/examView";

type LoadState =
  | { kind: "loading" }
  | { kind: "no-session" }
  | { kind: "forbidden" }
  | { kind: "error" }
  | { kind: "ready"; exams: ApiExam[]; sections: ApiSectionRef[]; courses: ApiCourseRef[] };

const EMPTY: ExamForm = {
  section_id: "",
  exam_type: "midterm",
  starts_at: "",
  ends_at: "",
  status: "scheduled",
  room_id: "",
  instructor_id: "",
  total_score: "",
  instructions: "",
};
const inputClass = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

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

export default function ExamsPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [onlyConflicts, setOnlyConflicts] = useState(false);
  const [form, setForm] = useState<ExamForm>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const session = getSession();
    if (!session) return setState({ kind: "no-session" });
    try {
      const [exams, sections, courses] = await Promise.all([
        api<ApiExam[]>("/api/exams", session.token),
        api<ApiSectionRef[]>("/api/sections", session.token),
        api<ApiCourseRef[]>("/api/courses", session.token),
      ]);
      setState({ kind: "ready", exams, sections, courses });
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

  const rows = useMemo(
    () => (state.kind === "ready" ? joinExams(state.exams, state.sections, state.courses) : []),
    [state],
  );
  const visible = useMemo(
    () =>
      filterExams(rows, {
        query,
        examType: type || null,
        status: status || null,
        onlyConflicts,
      }),
    [rows, query, type, status, onlyConflicts],
  );
  const overview = examsOverview(rows);

  async function save() {
    const session = getSession();
    if (!session) return setState({ kind: "no-session" });
    const errs = validateExamForm(form);
    if (state.kind === "ready" && isDuplicateExam(state.exams, form, editingId ?? undefined))
      errs.starts_at = "يوجد اختبار مكرر للشعبة نفسها بالنوع والوقت نفسهما.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    if (state.kind === "ready") {
      const conflicts = proposedConflicts(state.exams, {
        id: editingId ?? "proposed",
        section_id: form.section_id,
        exam_type: form.exam_type as ApiExam["exam_type"],
        starts_at: new Date(form.starts_at).toISOString(),
        ends_at: new Date(form.ends_at).toISOString(),
        status: form.status as ApiExam["status"],
        room_id: form.room_id || null,
        instructor_id: form.instructor_id || null,
      });
      if (
        conflicts.length &&
        !window.confirm(
          `تنبيه: ${conflicts.map((c) => CONFLICT_LABELS[c]).join("، ")}. الحفظ رغم ذلك؟`,
        )
      )
        return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const payload: Record<string, unknown> = {
        section_id: form.section_id,
        exam_type: form.exam_type,
        starts_at: new Date(form.starts_at).toISOString(),
        ends_at: new Date(form.ends_at).toISOString(),
        status: form.status,
      };
      if (form.room_id.trim()) payload.room_id = form.room_id.trim();
      if (form.instructor_id.trim()) payload.instructor_id = form.instructor_id.trim();
      if (form.total_score.trim()) payload.total_score = Number(form.total_score);
      if (form.instructions.trim()) payload.instructions = form.instructions.trim();
      await api(editingId ? `/api/exams/${editingId}` : "/api/exams", session.token, {
        method: editingId ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      setForm(EMPTY);
      setEditingId(null);
      setMessage(editingId ? "حُفظ تعديل الاختبار دون تكرار." : "أُنشئ الاختبار وظهر في الجدول.");
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذّر الحفظ.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(row: ExamRow) {
    const session = getSession();
    if (!session || !window.confirm(`حذف اختبار ${row.courseLabel}؟`)) return;
    try {
      await api(`/api/exams/${row.id}`, session.token, { method: "DELETE" });
      setMessage("حُذف الاختبار.");
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذّر الحذف.");
    }
  }

  if (state.kind === "loading")
    return (
      <main className="p-6" dir="rtl">
        جارٍ تحميل الاختبارات…
      </main>
    );
  if (state.kind === "no-session")
    return (
      <main className="p-6" dir="rtl">
        سجّل الدخول أولًا لعرض الاختبارات.
      </main>
    );
  if (state.kind === "forbidden")
    return (
      <main className="p-6" dir="rtl">
        لا صلاحية لعرض اختبارات هذا القسم.
      </main>
    );
  if (state.kind === "error")
    return (
      <main className="p-6" dir="rtl">
        تعذّر تحميل الاختبارات من الخدمة. أعد المحاولة.
      </main>
    );

  const field = (label: string, key: keyof ExamForm, node: React.ReactNode) => (
    <label className="block text-sm">
      {label}
      {node}
      {errors[key] && <span className="text-red-600">{errors[key]}</span>}
    </label>
  );
  const set =
    (key: keyof ExamForm) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setForm({ ...form, [key]: e.target.value });

  return (
    <main className="mx-auto max-w-6xl p-4" dir="rtl">
      <h1 className="text-2xl font-bold">الاختبارات</h1>
      <section className="mt-4 grid grid-cols-3 gap-3">
        {[
          ["كل الاختبارات", overview.total],
          ["مجدولة", overview.scheduled],
          ["فيها تعارض", overview.conflicted],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-white p-4 shadow-sm">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="text-xl font-bold">{value}</p>
          </div>
        ))}
      </section>

      <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-4">
          <input
            className={inputClass}
            type="search"
            placeholder="بحث بالمقرر أو الشعبة"
            aria-label="بحث"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className={inputClass}
            aria-label="فلتر النوع"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="">كل الأنواع</option>
            {Object.entries(EXAM_TYPE_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <select
            className={inputClass}
            aria-label="فلتر الحالة"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">كل الحالات</option>
            {Object.entries(EXAM_STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={onlyConflicts}
              onChange={(e) => setOnlyConflicts(e.target.checked)}
            />
            المتعارضة فقط
          </label>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-right text-slate-500">
                <th className="p-2">المقرر</th>
                <th className="p-2">الشعبة</th>
                <th className="p-2">النوع</th>
                <th className="p-2">الوقت</th>
                <th className="p-2">المدة</th>
                <th className="p-2">القاعة</th>
                <th className="p-2">الدرجة</th>
                <th className="p-2">الحالة</th>
                <th className="p-2">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id} className={row.conflicts.length ? "bg-red-50" : ""}>
                  <td className="p-2">{row.courseLabel}</td>
                  <td className="p-2">{row.sectionLabel}</td>
                  <td className="p-2">{EXAM_TYPE_LABELS[row.exam_type]}</td>
                  <td className="p-2">{new Date(row.starts_at).toLocaleString("ar")}</td>
                  <td className="p-2">
                    {row.durationMinutes ? `${row.durationMinutes} دقيقة` : "—"}
                  </td>
                  <td className="p-2">{row.room_id ?? "—"}</td>
                  <td className="p-2">{row.total_score ?? "—"}</td>
                  <td className="p-2">
                    {row.status ? EXAM_STATUS_LABELS[row.status] : "—"}
                    {row.conflicts.map((c) => (
                      <span key={c} className="mr-1 rounded bg-red-100 px-1 text-red-700">
                        {CONFLICT_LABELS[c]}
                      </span>
                    ))}
                  </td>
                  <td className="p-2">
                    <button
                      className="text-blue-600"
                      onClick={() => {
                        setEditingId(row.id);
                        setForm({
                          section_id: row.section_id,
                          exam_type: row.exam_type,
                          starts_at: row.starts_at.slice(0, 16),
                          ends_at: row.ends_at.slice(0, 16),
                          status: row.status ?? "scheduled",
                          room_id: row.room_id ?? "",
                          instructor_id: row.instructor_id ?? "",
                          total_score: row.total_score ? String(row.total_score) : "",
                          instructions: row.instructions ?? "",
                        });
                      }}
                    >
                      تعديل
                    </button>
                    <button className="mr-2 text-red-600" onClick={() => void remove(row)}>
                      حذف
                    </button>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td className="p-4 text-slate-500" colSpan={9}>
                    لا اختبارات مطابقة.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
        <h2 className="font-semibold">{editingId ? "تعديل اختبار" : "إضافة اختبار"}</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {field(
            "الشعبة",
            "section_id",
            <select className={inputClass} value={form.section_id} onChange={set("section_id")}>
              <option value="">اختر الشعبة</option>
              {state.sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.section_code}
                </option>
              ))}
            </select>,
          )}
          {field(
            "النوع",
            "exam_type",
            <select className={inputClass} value={form.exam_type} onChange={set("exam_type")}>
              {Object.entries(EXAM_TYPE_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>,
          )}
          {field(
            "الحالة",
            "status",
            <select className={inputClass} value={form.status} onChange={set("status")}>
              {Object.entries(EXAM_STATUS_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>,
          )}
          {field(
            "وقت البدء",
            "starts_at",
            <input
              className={inputClass}
              type="datetime-local"
              value={form.starts_at}
              onChange={set("starts_at")}
            />,
          )}
          {field(
            "وقت الانتهاء",
            "ends_at",
            <input
              className={inputClass}
              type="datetime-local"
              value={form.ends_at}
              onChange={set("ends_at")}
            />,
          )}
          {field(
            "الدرجة الكلية",
            "total_score",
            <input
              className={inputClass}
              type="number"
              value={form.total_score}
              onChange={set("total_score")}
            />,
          )}
          {field(
            "القاعة (معرّف)",
            "room_id",
            <input className={inputClass} value={form.room_id} onChange={set("room_id")} />,
          )}
          {field(
            "الدكتور (معرّف)",
            "instructor_id",
            <input
              className={inputClass}
              value={form.instructor_id}
              onChange={set("instructor_id")}
            />,
          )}
          {field(
            "التعليمات",
            "instructions",
            <textarea
              className={inputClass}
              value={form.instructions}
              onChange={set("instructions")}
            />,
          )}
        </div>
        {message && <p className="mt-3 text-sm">{message}</p>}
        <button
          className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
          disabled={saving}
          onClick={() => void save()}
        >
          {editingId ? "حفظ التعديل" : "إنشاء الاختبار"}
        </button>
        {editingId && (
          <button
            className="mr-2 rounded-lg border px-4 py-2"
            onClick={() => {
              setEditingId(null);
              setForm(EMPTY);
            }}
          >
            إلغاء التعديل
          </button>
        )}
      </section>
    </main>
  );
}

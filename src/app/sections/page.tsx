"use client";

/**
 * شاشة إدارة الشعب — مهمة Zeref «الشعب» (تنفيذ إداري 28 ديسمبر 2026).
 * الربط حي: GET/POST/PATCH على /api/sections، والمقررات والأقسام من
 * /api/courses و/api/departments، وكلها مقيدة بنطاق قسم المستخدم
 * خادميًا. لا بيانات تجريبية؛ غياب الجلسة أو 401/403 رسالة صريحة.
 * حد صادق: عدد الطلاب المسجلين والدكتور المسند لا يصلان من API
 * الشعب الحالي، فيظهر الإشغال فقط حين تتوفر الطاقة والعدد، وروابط
 * الجدول والحضور تشير لشاشاتهما القائمة.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { getSession } from "@/lib/auth/session";
import {
  filterSections,
  isDuplicateSection,
  joinSections,
  occupancy,
  sectionsOverview,
  validateSectionForm,
  SECTION_STATUS_LABELS,
  type ApiCourse,
  type ApiDepartment,
  type ApiSection,
  type SectionRow,
} from "@/lib/sections/sectionView";

type LoadState =
  | { kind: "loading" }
  | { kind: "no-session" }
  | { kind: "forbidden" }
  | { kind: "error"; message: string }
  | { kind: "ready"; rows: SectionRow[]; courses: ApiCourse[]; departments: ApiDepartment[] };

const EMPTY = { course_id: "", term_id: "", section_code: "", status: "active", capacity: "" };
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

export default function SectionsPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("");
  const [course, setCourse] = useState("");
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<SectionRow | null>(null);

  const load = useCallback(async () => {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    try {
      const [sections, courses, departments] = await Promise.all([
        api<ApiSection[]>("/api/sections", session.token),
        api<ApiCourse[]>("/api/courses", session.token),
        api<ApiDepartment[]>("/api/departments", session.token),
      ]);
      setState({
        kind: "ready",
        rows: joinSections(sections, courses, departments),
        courses,
        departments,
      });
    } catch (e) {
      const s = (e as { status?: number }).status;
      setState(
        s === 401
          ? { kind: "no-session" }
          : s === 403
            ? { kind: "forbidden" }
            : {
                kind: "error",
                message: "تعذّر تحميل الشعب من الخدمة. تحقق من الاتصال ثم أعد المحاولة.",
              },
      );
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => (state.kind === "ready" ? state.rows : []), [state]);
  const visible = useMemo(
    () =>
      filterSections(rows, {
        query,
        departmentId: dept || null,
        courseId: course || null,
        termId: term || null,
        status: status || null,
      }),
    [rows, query, dept, course, term, status],
  );
  const overview = sectionsOverview(rows);
  const terms = useMemo(
    () => [...new Set(rows.map((r) => r.term_id).filter(Boolean))] as string[],
    [rows],
  );

  async function save() {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    const errs = validateSectionForm(form);
    if (isDuplicateSection(rows, form, editingId ?? undefined)) {
      errs.section_code = "يوجد رمز شعبة مكرر لنفس المقرر والفصل.";
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    setMessage(null);
    try {
      const payload: Record<string, unknown> = {
        course_id: form.course_id,
        section_code: form.section_code.trim(),
        status: form.status,
      };
      if (form.term_id) payload.term_id = form.term_id;
      if (form.capacity.trim()) payload.capacity = Number(form.capacity);
      if (editingId)
        await api(`/api/sections/${editingId}`, session.token, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      else
        await api("/api/sections", session.token, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      setForm(EMPTY);
      setEditingId(null);
      setMessage(editingId ? "حُفظ تعديل الشعبة." : "أُنشئت الشعبة وربطت بمقررها.");
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذّر الحفظ.");
    } finally {
      setSaving(false);
    }
  }

  if (state.kind === "loading")
    return (
      <main className="p-6" dir="rtl">
        جارٍ تحميل الشعب…
      </main>
    );
  if (state.kind === "no-session")
    return (
      <main className="p-6" dir="rtl">
        سجّل الدخول أولًا لعرض الشعب.
      </main>
    );
  if (state.kind === "forbidden")
    return (
      <main className="p-6" dir="rtl">
        لا صلاحية لعرض شعب هذا القسم.
      </main>
    );
  if (state.kind === "error")
    return (
      <main className="p-6" dir="rtl">
        {state.message}
      </main>
    );

  return (
    <main className="mx-auto max-w-6xl p-4" dir="rtl">
      <h1 className="text-2xl font-bold">إدارة الشعب</h1>
      <section className="mt-4 grid grid-cols-3 gap-3">
        {[
          [`الشعب`, overview.total],
          ["نشطة", overview.active],
          ["قاربت/تجاوزت الطاقة", overview.nearOrOver],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-white p-4 shadow-sm">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="text-xl font-bold">{value}</p>
          </div>
        ))}
      </section>

      <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-5">
          <input
            className={inputClass}
            type="search"
            placeholder="بحث بالرمز أو المقرر أو القسم"
            aria-label="بحث"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className={inputClass}
            aria-label="فلتر القسم"
            value={dept}
            onChange={(e) => setDept(e.target.value)}
          >
            <option value="">كل الأقسام</option>
            {state.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name ?? d.code ?? d.id}
              </option>
            ))}
          </select>
          <select
            className={inputClass}
            aria-label="فلتر المقرر"
            value={course}
            onChange={(e) => setCourse(e.target.value)}
          >
            <option value="">كل المقررات</option>
            {state.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.course_code ?? c.code} {c.title ?? c.name}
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
          <select
            className={inputClass}
            aria-label="فلتر الحالة"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">كل الحالات</option>
            {Object.entries(SECTION_STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2">الشعبة</th>
                <th className="py-2">المقرر</th>
                <th className="py-2">القسم</th>
                <th className="py-2">الطلاب/الطاقة</th>
                <th className="py-2">الحالة</th>
                <th className="py-2">إجراء</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const occ = occupancy(row.enrolled_count, row.capacity);
                return (
                  <tr
                    key={row.id}
                    className={`border-b border-slate-100 ${occ.level === "over" ? "bg-red-50" : occ.level === "near" ? "bg-amber-50" : ""}`}
                  >
                    <td className="py-2 font-medium">{row.section_code}</td>
                    <td className="py-2">{row.courseLabel}</td>
                    <td className="py-2">{row.departmentLabel}</td>
                    <td className="py-2">
                      {occ.level === "unknown"
                        ? "—"
                        : `${row.enrolled_count}/${row.capacity} (${occ.percent}٪، متبقٍ ${occ.remaining})`}
                      {occ.level === "over" && <span className="text-red-700"> تجاوزت الطاقة</span>}
                      {occ.level === "near" && (
                        <span className="text-amber-700"> قاربت الطاقة</span>
                      )}
                    </td>
                    <td className="py-2">
                      {SECTION_STATUS_LABELS[row.status ?? "active"] ?? row.status}
                    </td>
                    <td className="py-2">
                      <button
                        type="button"
                        className="rounded-lg bg-blue-50 px-3 py-1 text-blue-700"
                        onClick={() => setDetail(row)}
                      >
                        عرض
                      </button>{" "}
                      <button
                        type="button"
                        className="rounded-lg bg-slate-100 px-3 py-1"
                        onClick={() => {
                          setEditingId(row.id);
                          setForm({
                            course_id: row.course_id,
                            term_id: row.term_id ?? "",
                            section_code: row.section_code,
                            status: row.status ?? "active",
                            capacity: row.capacity?.toString() ?? "",
                          });
                        }}
                      >
                        تعديل
                      </button>
                    </td>
                  </tr>
                );
              })}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    {rows.length === 0
                      ? "لا شعب في نطاق قسمك بعد — أنشئ أول شعبة من النموذج أسفله"
                      : "لا شعب مطابقة للبحث والفلاتر"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {detail && (
          <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm">
            <p className="font-bold">
              شعبة {detail.section_code} — {detail.courseLabel} ({detail.departmentLabel})
            </p>
            <p className="mt-1 text-slate-600">
              {(() => {
                const o = occupancy(detail.enrolled_count, detail.capacity);
                return o.level === "unknown"
                  ? "عدد الطلاب والطاقة لا يصلان من خدمة الشعب بعد."
                  : `المسجلون ${detail.enrolled_count} من ${detail.capacity}، الإشغال ${o.percent}٪، المقاعد المتبقية ${o.remaining}.`;
              })()}
            </p>
            <p className="mt-2">
              <a className="text-blue-700 underline" href="/students">
                طلاب الشعبة
              </a>
              {" · "}
              <a className="text-blue-700 underline" href="/dashboard">
                جدول الشعبة وحضورها
              </a>
            </p>
          </div>
        )}
      </section>

      <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
        <h2 className="font-bold">{editingId ? "تعديل شعبة" : "إنشاء شعبة"}</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="text-sm">
            المقرر
            <select
              className={inputClass}
              value={form.course_id}
              onChange={(e) => setForm({ ...form, course_id: e.target.value })}
            >
              <option value="">اختر مقررًا من قسمك</option>
              {state.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.course_code ?? c.code} {c.title ?? c.name}
                </option>
              ))}
            </select>
            {errors.course_id && <span className="text-red-600">{errors.course_id}</span>}
          </label>
          <label className="text-sm">
            رمز الشعبة
            <input
              className={inputClass}
              value={form.section_code}
              onChange={(e) => setForm({ ...form, section_code: e.target.value })}
            />
            {errors.section_code && <span className="text-red-600">{errors.section_code}</span>}
          </label>
          <label className="text-sm">
            معرّف الفصل الدراسي (اختياري)
            <input
              className={inputClass}
              value={form.term_id}
              onChange={(e) => setForm({ ...form, term_id: e.target.value })}
            />
          </label>
          <label className="text-sm">
            الطاقة الاستيعابية (اختياري)
            <input
              className={inputClass}
              type="number"
              min={1}
              value={form.capacity}
              onChange={(e) => setForm({ ...form, capacity: e.target.value })}
            />
            {errors.capacity && <span className="text-red-600">{errors.capacity}</span>}
          </label>
          <label className="text-sm">
            الحالة
            <select
              className={inputClass}
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              {Object.entries(SECTION_STATUS_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        {message && <p className="mt-3 text-sm">{message}</p>}
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="mt-4 rounded-lg bg-blue-700 px-5 py-2 text-white disabled:opacity-50"
        >
          {saving ? "جارٍ الحفظ…" : editingId ? "حفظ التعديل" : "إنشاء الشعبة"}
        </button>
      </section>
    </main>
  );
}

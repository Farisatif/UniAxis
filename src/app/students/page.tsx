"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getSession } from "@/lib/auth/session";
import { createStudentApi, StudentApiError, type ApiUser } from "@/lib/students/studentApi";
import {
  filterLiveStudents,
  joinStudentsWithUsers,
  liveStudentsOverview,
  type LiveStudentRow,
} from "@/lib/students/studentLiveView";
import { ACADEMIC_STATUSES, STATUS_LABELS } from "@/lib/students/studentService";

/**
 * شاشة إدارة الطلاب — مهمة Zeref «الطلاب» (إعادة تقديم 26 ديسمبر
 * 2026 بعد إرجاع 25 ديسمبر: «اربط الشاشة حيًا بخدمة الطلاب لا
 * بيانات تجريبية، مع إثبات حي من بيئة الفريق»).
 *
 * الربط الحي: القائمة من GET /api/students، الإنشاء POST
 * /api/students، التعديل PATCH /api/students/[id] — وكلها فوق
 * جدول students في Supabase الفريق (SupabaseResourceRepository)،
 * والاسم والبريد من GET /api/users عبر user_id. لا بيانات
 * تجريبية ولا مخزن محلي في هذه الشاشة؛ عند غياب الجلسة أو 401
 * تظهر رسالة صريحة بدل أي بيانات وهمية.
 *
 * حد صادق: خدمة الطلاب الحية لا تحمل حقول قسم/شعبة/مقررات
 * (حقولها حسب SRS §5.3.2: user_id, student_number,
 * academic_status) فلا تُعرض في الشاشة — ربطها دين موثق حتى
 * تتوفر نقاط تسجيل الشعب.
 */

type LoadState =
  | { kind: "loading" }
  | { kind: "no-session" }
  | { kind: "forbidden" }
  | { kind: "error"; message: string }
  | { kind: "ready"; rows: LiveStudentRow[]; users: ApiUser[] };

const EMPTY_FORM = { student_number: "", academic_status: "active", user_id: "" };

export default function StudentsPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState<LiveStudentRow | null>(null);

  const load = useCallback(async () => {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    try {
      const api = createStudentApi();
      const [students, users] = await Promise.all([
        api.list(session.token),
        api.listUsers(session.token),
      ]);
      setState({ kind: "ready", rows: joinStudentsWithUsers(students, users), users });
    } catch (error) {
      if (error instanceof StudentApiError && error.httpStatus === 401) {
        setState({ kind: "no-session" });
      } else if (error instanceof StudentApiError && error.httpStatus === 403) {
        setState({ kind: "forbidden" });
      } else {
        setState({
          kind: "error",
          message: "تعذّر تحميل قائمة الطلاب من خدمة الطلاب. تحقق من الاتصال ثم أعد المحاولة.",
        });
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => (state.kind === "ready" ? state.rows : []), [state]);
  const users = state.kind === "ready" ? state.users : [];
  const visibleRows = useMemo(
    () => filterLiveStudents(rows, { query, academic_status: statusFilter || null }),
    [rows, query, statusFilter],
  );
  const overview = liveStudentsOverview(rows);

  function startEdit(student: LiveStudentRow) {
    setEditingId(student.id);
    setFieldErrors({});
    setFormMessage(null);
    setForm({
      student_number: student.student_number,
      academic_status: student.academic_status,
      user_id: student.user_id ?? "",
    });
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
  }

  async function handleSave() {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    setSaving(true);
    setFieldErrors({});
    setFormMessage(null);
    try {
      const api = createStudentApi();
      const saved = editingId
        ? await api.update(session.token, editingId, {
            student_number: form.student_number.trim(),
            academic_status: form.academic_status,
          })
        : await api.create(session.token, {
            student_number: form.student_number.trim(),
            academic_status: form.academic_status,
            ...(form.user_id ? { user_id: form.user_id } : {}),
          });
      setSummary(joinStudentsWithUsers([saved], users)[0]);
      resetForm();
      await load();
    } catch (error) {
      if (error instanceof StudentApiError) {
        if (error.httpStatus === 401) {
          setState({ kind: "no-session" });
          return;
        }
        setFieldErrors(error.fieldErrors);
        if (Object.keys(error.fieldErrors).length === 0) setFormMessage(error.message);
      } else {
        setFormMessage("حدث خطأ غير متوقع أثناء الحفظ. أعد المحاولة.");
      }
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none";
  const errorText = (field: string) =>
    fieldErrors[field] ? (
      <span className="mt-1 block text-xs text-red-600">{fieldErrors[field]}</span>
    ) : null;

  return (
    <div dir="rtl" className="min-h-screen bg-[#f3f1fa] text-slate-900">
      <main className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="text-2xl font-bold">إدارة الطلاب</h1>
        <p className="mt-1 text-sm text-slate-600">
          قائمة الطلاب حية من خدمة الطلاب (/api/students) — إنشاء وتعديل وبحث وفلترة بالحالة.
        </p>

        {state.kind === "loading" && (
          <p className="mt-6 rounded-lg bg-white px-4 py-6 text-center text-sm text-slate-600 shadow-sm">
            جارٍ تحميل الطلاب من الخدمة…
          </p>
        )}
        {state.kind === "no-session" && (
          <p className="mt-6 rounded-lg bg-amber-50 px-4 py-6 text-center text-sm text-amber-800">
            لا جلسة مسجلة — سجّل الدخول أولًا لعرض الطلاب من الخدمة الحية.
          </p>
        )}
        {state.kind === "forbidden" && (
          <p className="mt-6 rounded-lg bg-red-50 px-4 py-6 text-center text-sm text-red-700">
            حسابك لا يملك صلاحية عرض الطلاب.
          </p>
        )}
        {state.kind === "error" && (
          <div className="mt-6 rounded-lg bg-red-50 px-4 py-6 text-center text-sm text-red-700">
            <p>{state.message}</p>
            <button
              type="button"
              className="mt-3 rounded-lg bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700"
              onClick={() => {
                setState({ kind: "loading" });
                void load();
              }}
            >
              إعادة المحاولة
            </button>
          </div>
        )}

        {state.kind === "ready" && (
          <>
            <section className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-5">
              <div className="rounded-xl bg-white p-4 shadow-sm">
                <p className="text-xs text-slate-500">إجمالي الطلاب</p>
                <p className="text-xl font-bold">{overview.total}</p>
              </div>
              {ACADEMIC_STATUSES.map((status) => (
                <div key={status} className="rounded-xl bg-white p-4 shadow-sm">
                  <p className="text-xs text-slate-500">{STATUS_LABELS[status]}</p>
                  <p className="text-xl font-bold">{overview.byStatus[status]}</p>
                </div>
              ))}
            </section>

            <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
              <div className="grid gap-3 md:grid-cols-2">
                <input
                  className={inputClass}
                  type="search"
                  placeholder="بحث بالاسم أو الرقم الجامعي أو البريد"
                  aria-label="بحث"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <select
                  className={inputClass}
                  aria-label="فلتر الحالة"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="">كل الحالات</option>
                  {ACADEMIC_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2">الاسم</th>
                      <th className="py-2">الرقم الجامعي</th>
                      <th className="py-2">البريد الإلكتروني</th>
                      <th className="py-2">الحالة</th>
                      <th className="py-2">إجراء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((student) => (
                      <tr key={student.id} className="border-b border-slate-100">
                        <td className="py-2 font-medium">{student.full_name ?? "—"}</td>
                        <td className="py-2">{student.student_number}</td>
                        <td className="py-2">{student.email ?? "—"}</td>
                        <td className="py-2">{student.status_label}</td>
                        <td className="py-2">
                          <button
                            type="button"
                            className="rounded-lg bg-blue-50 px-3 py-1 text-blue-700 hover:bg-blue-100"
                            onClick={() => startEdit(student)}
                          >
                            تعديل
                          </button>
                        </td>
                      </tr>
                    ))}
                    {visibleRows.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500">
                          {rows.length === 0
                            ? "لا طلاب في الخدمة بعد — أنشئ أول طالب من النموذج أسفله"
                            : "لا طلاب مطابقين للبحث والفلتر"}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                خدمة الطلاب الحية لا تحمل ربطًا بالقسم أو الشعبة أو المقررات بعد، فلا يظهر في الشاشة
                حتى تتوفر نقاط تسجيل الشعب.
              </p>
            </section>

            <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
              <h2 className="font-bold">{editingId ? "تعديل طالب" : "إنشاء طالب جديد"}</h2>
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                <label className="text-sm">
                  الرقم الجامعي *
                  <input
                    className={inputClass}
                    value={form.student_number}
                    onChange={(e) => setForm({ ...form, student_number: e.target.value })}
                  />
                  {errorText("student_number")}
                </label>
                <label className="text-sm">
                  الحالة الأكاديمية
                  <select
                    className={inputClass}
                    value={form.academic_status}
                    onChange={(e) => setForm({ ...form, academic_status: e.target.value })}
                  >
                    {ACADEMIC_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                  {errorText("academic_status")}
                </label>
                <label className="text-sm">
                  حساب المستخدم (الاسم والبريد)
                  <select
                    className={inputClass}
                    value={form.user_id}
                    disabled={Boolean(editingId)}
                    onChange={(e) => setForm({ ...form, user_id: e.target.value })}
                  >
                    <option value="">بدون حساب مرتبط</option>
                    {users.map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.full_name} — {user.email}
                      </option>
                    ))}
                  </select>
                  {editingId && (
                    <span className="mt-1 block text-xs text-slate-500">
                      ربط الحساب يُضبط عند الإنشاء فقط في الخدمة الحالية.
                    </span>
                  )}
                  {errorText("user_id")}
                </label>
              </div>
              {formMessage && <p className="mt-3 text-sm text-red-600">{formMessage}</p>}
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                  onClick={() => void handleSave()}
                >
                  {saving ? "جارٍ الحفظ…" : editingId ? "حفظ التعديل" : "إنشاء الطالب"}
                </button>
                {editingId && (
                  <button
                    type="button"
                    className="rounded-lg bg-slate-100 px-4 py-2 text-sm hover:bg-slate-200"
                    onClick={resetForm}
                  >
                    إلغاء التعديل
                  </button>
                )}
              </div>
            </section>

            {summary && (
              <section className="mt-6 rounded-xl border border-green-200 bg-green-50 p-4">
                <h2 className="font-bold text-green-900">ملخص الطالب بعد الحفظ في الخدمة</h2>
                <dl className="mt-2 grid gap-1 text-sm md:grid-cols-2">
                  <div>الاسم: {summary.full_name ?? "—"}</div>
                  <div>الرقم الجامعي: {summary.student_number}</div>
                  <div>البريد الإلكتروني: {summary.email ?? "—"}</div>
                  <div>الحالة: {summary.status_label}</div>
                </dl>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}

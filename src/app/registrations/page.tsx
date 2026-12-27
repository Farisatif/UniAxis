"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getSession } from "@/lib/auth/session";
import {
  createRegistrationApi,
  filterRegistrations,
  joinRegistrations,
  registrationsOverview,
  RegistrationApiError,
  type ApiCourseRef,
  type ApiSectionRef,
  type ApiStudentRef,
  type RegistrationViewRow,
} from "@/lib/registrations/registrationApi";
import {
  REGISTRATION_STATUSES,
  REGISTRATION_STATUS_LABELS,
  type RegistrationStatus,
} from "@/lib/registrations/registrationStatus";

/**
 * شاشة إدارة التسجيل الأكاديمي — قضية GitHub #32.
 *
 * الربط الحي: سجل التسجيلات من GET /api/registrations، الإضافة
 * POST، التعديل وتحديث الحالة PATCH /api/registrations/[id]،
 * الحذف DELETE — وكلها فوق جدول student_enrollments القائم،
 * وأسماء الطالب والشعبة والمقرر من نقاطها القائمة. لا بيانات
 * تجريبية في الشاشة؛ عند غياب الجلسة أو 401 تظهر رسالة صريحة
 * بدل أي بيانات وهمية، والعدّادات من الصفوف المحملة فقط.
 */

type LoadState =
  | { kind: "loading" }
  | { kind: "no-session" }
  | { kind: "forbidden" }
  | { kind: "error"; message: string }
  | {
      kind: "ready";
      rows: RegistrationViewRow[];
      students: ApiStudentRef[];
      sections: ApiSectionRef[];
      courses: ApiCourseRef[];
    };

const EMPTY_FORM = { student_id: "", section_id: "", status: "enrolled" as RegistrationStatus };

export default function RegistrationsPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    try {
      const api = createRegistrationApi();
      const [registrations, students, sections, courses] = await Promise.all([
        api.list(session.token),
        api.listStudents(session.token),
        api.listSections(session.token),
        api.listCourses(session.token),
      ]);
      setState({
        kind: "ready",
        rows: joinRegistrations(registrations, students, sections, courses),
        students,
        sections,
        courses,
      });
    } catch (error) {
      if (error instanceof RegistrationApiError && error.httpStatus === 401) {
        setState({ kind: "no-session" });
      } else if (error instanceof RegistrationApiError && error.httpStatus === 403) {
        setState({ kind: "forbidden" });
      } else {
        setState({
          kind: "error",
          message: "تعذّر تحميل سجل التسجيلات من الخدمة. تحقق من الاتصال ثم أعد المحاولة.",
        });
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => (state.kind === "ready" ? state.rows : []), [state]);
  const visibleRows = useMemo(
    () => filterRegistrations(rows, { query, status: statusFilter || null }),
    [rows, query, statusFilter],
  );
  const overview = registrationsOverview(rows);

  function sectionLabel(section: ApiSectionRef, courses: ApiCourseRef[]): string {
    const course = courses.find((c) => c.id === section.course_id);
    return course
      ? `${course.course_code} — ${course.title} · شعبة ${section.section_code}`
      : `شعبة ${section.section_code}`;
  }

  function startEdit(row: RegistrationViewRow) {
    setEditingId(row.id);
    setFieldErrors({});
    setFormMessage(null);
    setForm({
      student_id: row.student_id,
      section_id: row.section_id,
      status: (REGISTRATION_STATUSES as string[]).includes(row.status)
        ? (row.status as RegistrationStatus)
        : "enrolled",
    });
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
  }

  function handleApiError(error: unknown, fallback: string) {
    if (error instanceof RegistrationApiError) {
      if (error.httpStatus === 401) {
        setState({ kind: "no-session" });
        return;
      }
      setFieldErrors(error.fieldErrors);
      if (Object.keys(error.fieldErrors).length === 0) setFormMessage(error.message);
    } else {
      setFormMessage(fallback);
    }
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
      const api = createRegistrationApi();
      if (editingId) {
        await api.update(session.token, editingId, {
          student_id: form.student_id,
          section_id: form.section_id,
          status: form.status,
        });
      } else {
        await api.create(session.token, {
          student_id: form.student_id,
          section_id: form.section_id,
          status: form.status,
          enrolled_at: new Date().toISOString(),
        });
      }
      resetForm();
      await load();
    } catch (error) {
      handleApiError(error, "حدث خطأ غير متوقع أثناء الحفظ. أعد المحاولة.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(row: RegistrationViewRow) {
    const label = `${row.student_number ?? "طالب"} — ${row.course_title ?? "مقرر"} شعبة ${row.section_code ?? ""}`;
    if (!window.confirm(`حذف تسجيل ${label} نهائيًا؟`)) return;
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    setDeletingId(row.id);
    setFormMessage(null);
    try {
      await createRegistrationApi().remove(session.token, row.id);
      if (editingId === row.id) resetForm();
      await load();
    } catch (error) {
      handleApiError(error, "حدث خطأ غير متوقع أثناء الحذف. أعد المحاولة.");
    } finally {
      setDeletingId(null);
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
        <h1 className="text-2xl font-bold">إدارة التسجيل الأكاديمي</h1>
        <p className="mt-1 text-sm text-slate-600">
          سجل تسجيلات الطلاب في الشعب حية من خدمة التسجيل (/api/registrations) — بحث وإضافة وتعديل
          وتحديث حالة وحذف.
        </p>

        {state.kind === "loading" && (
          <p className="mt-6 rounded-lg bg-white px-4 py-6 text-center text-sm text-slate-600 shadow-sm">
            جارٍ تحميل سجل التسجيلات من الخدمة…
          </p>
        )}
        {state.kind === "no-session" && (
          <p className="mt-6 rounded-lg bg-amber-50 px-4 py-6 text-center text-sm text-amber-800">
            لا جلسة مسجلة — سجّل الدخول أولًا لعرض التسجيلات من الخدمة الحية.
          </p>
        )}
        {state.kind === "forbidden" && (
          <p className="mt-6 rounded-lg bg-red-50 px-4 py-6 text-center text-sm text-red-700">
            حسابك لا يملك صلاحية عرض التسجيلات.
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
                <p className="text-xs text-slate-500">إجمالي التسجيلات</p>
                <p className="text-xl font-bold">{overview.total}</p>
              </div>
              {REGISTRATION_STATUSES.map((status) => (
                <div key={status} className="rounded-xl bg-white p-4 shadow-sm">
                  <p className="text-xs text-slate-500">{REGISTRATION_STATUS_LABELS[status]}</p>
                  <p className="text-xl font-bold">{overview.byStatus[status]}</p>
                </div>
              ))}
            </section>

            <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
              <div className="grid gap-3 md:grid-cols-2">
                <input
                  className={inputClass}
                  type="search"
                  placeholder="بحث بالرقم الجامعي أو المقرر أو الشعبة"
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
                  {REGISTRATION_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {REGISTRATION_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2">الرقم الجامعي</th>
                      <th className="py-2">المقرر</th>
                      <th className="py-2">الشعبة</th>
                      <th className="py-2">الحالة</th>
                      <th className="py-2">تاريخ التسجيل</th>
                      <th className="py-2">إجراء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row) => (
                      <tr key={row.id} className="border-b border-slate-100">
                        <td className="py-2 font-medium">{row.student_number ?? "—"}</td>
                        <td className="py-2">
                          {row.course_title
                            ? `${row.course_code ?? ""} — ${row.course_title}`
                            : "—"}
                        </td>
                        <td className="py-2">{row.section_code ?? "—"}</td>
                        <td className="py-2">{row.status_label}</td>
                        <td className="py-2">
                          {row.enrolled_at
                            ? new Date(row.enrolled_at).toLocaleDateString("ar-EG")
                            : "—"}
                        </td>
                        <td className="py-2">
                          <div className="flex gap-2">
                            <button
                              type="button"
                              className="rounded-lg bg-blue-50 px-3 py-1 text-blue-700 hover:bg-blue-100"
                              onClick={() => startEdit(row)}
                            >
                              تعديل
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === row.id}
                              className="rounded-lg bg-red-50 px-3 py-1 text-red-700 hover:bg-red-100 disabled:opacity-60"
                              onClick={() => void handleDelete(row)}
                            >
                              {deletingId === row.id ? "جارٍ الحذف…" : "حذف"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {visibleRows.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-500">
                          {rows.length === 0
                            ? "لا تسجيلات في الخدمة بعد — سجّل أول طالب من النموذج أسفله"
                            : "لا تسجيلات مطابقة للبحث والفلتر"}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
              <h2 className="font-bold">{editingId ? "تعديل تسجيل" : "تسجيل طالب في شعبة"}</h2>
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                <label className="text-sm">
                  الطالب (الرقم الجامعي) *
                  <select
                    className={inputClass}
                    value={form.student_id}
                    onChange={(e) => setForm({ ...form, student_id: e.target.value })}
                  >
                    <option value="">اختر الطالب</option>
                    {state.students.map((student) => (
                      <option key={student.id} value={student.id}>
                        {student.student_number}
                      </option>
                    ))}
                  </select>
                  {errorText("student_id")}
                </label>
                <label className="text-sm">
                  الشعبة (المقرر) *
                  <select
                    className={inputClass}
                    value={form.section_id}
                    onChange={(e) => setForm({ ...form, section_id: e.target.value })}
                  >
                    <option value="">اختر الشعبة</option>
                    {state.sections.map((section) => (
                      <option key={section.id} value={section.id}>
                        {sectionLabel(section, state.courses)}
                      </option>
                    ))}
                  </select>
                  {errorText("section_id")}
                </label>
                <label className="text-sm">
                  حالة التسجيل
                  <select
                    className={inputClass}
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as RegistrationStatus })
                    }
                  >
                    {REGISTRATION_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {REGISTRATION_STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                  {errorText("status")}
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
                  {saving ? "جارٍ الحفظ…" : editingId ? "حفظ التعديل" : "تسجيل الطالب"}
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
          </>
        )}
      </main>
    </div>
  );
}

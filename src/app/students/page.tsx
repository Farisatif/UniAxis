"use client";

import { useMemo, useState } from "react";
import {
  ACADEMIC_STATUSES,
  createStudent,
  demoStudentStore,
  listStudents,
  STATUS_LABELS,
  studentsOverview,
  StudentValidationError,
  updateStudent,
  type StudentInput,
  type StudentView,
} from "@/lib/students/studentService";

/**
 * شاشة إدارة الطلاب — مهمة Zeref «الطلاب» (24 ديسمبر 2026).
 * جدول ببحث وفلاتر (قسم/شعبة/حالة)، نموذج إنشاء وتعديل مع أخطاء
 * على الحقول، ربط الطالب بقسمه وشعبته ومقرراته، وملخص يظهر بعد
 * الحفظ. البيانات الحالية تجريبية محلية موسومة بلافتة صريحة حتى
 * الربط الحي بنقاط API وتسجيل الشعب (انظر studentService.ts).
 */

const EMPTY_FORM: Required<Omit<StudentInput, "section_id">> & { section_id: string } = {
  full_name: "",
  student_number: "",
  email: "",
  department_id: "",
  section_id: "",
  course_ids: [],
  academic_status: "active",
};

export default function StudentsPage() {
  const [store] = useState(demoStudentStore);
  const [, setVersion] = useState(0);
  const [query, setQuery] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState<StudentView | null>(null);

  const rows = useMemo(
    () =>
      listStudents(store, {
        query,
        department_id: departmentFilter || null,
        section_id: sectionFilter || null,
        academic_status: statusFilter || null,
      }),
    // version يعيد الحساب بعد كل حفظ
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store, query, departmentFilter, sectionFilter, statusFilter, summary],
  );
  const overview = studentsOverview(store);
  const departments = [...store.departments.values()];
  const sections = [...store.sections.values()].filter(
    (s) => !form.department_id || s.department_id === form.department_id,
  );
  const courses = [...store.courses.values()].filter(
    (c) => !form.department_id || c.department_id === form.department_id,
  );

  function startEdit(student: StudentView) {
    setEditingId(student.id);
    setFieldErrors({});
    setForm({
      full_name: student.full_name,
      student_number: student.student_number,
      email: student.email,
      department_id: student.department_id,
      section_id: student.section_id ?? "",
      course_ids: [...student.course_ids],
      academic_status: student.academic_status,
    });
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
  }

  function handleSave() {
    const input: StudentInput = {
      ...form,
      section_id: form.section_id || null,
    };
    try {
      const saved = editingId
        ? updateStudent(store, editingId, input)
        : createStudent(store, input);
      setSummary(saved);
      setVersion((v) => v + 1);
      resetForm();
    } catch (error) {
      if (error instanceof StudentValidationError) {
        setFieldErrors(error.fieldErrors);
      } else {
        setFieldErrors({ form: "حدث خطأ غير متوقع" });
      }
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
          عرض الطلاب وإنشاء طالب جديد وتعديل بياناته وربطه بقسمه وشعبته ومقرراته.
        </p>
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          بيانات تجريبية محلية — الربط الحي بنقاط الواجهة البرمجية وتسجيل الشعب لم يُدمج بعد.
        </p>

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
          <div className="grid gap-3 md:grid-cols-4">
            <input
              className={inputClass}
              type="search"
              placeholder="بحث بالاسم أو الرقم الجامعي"
              aria-label="بحث"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className={inputClass}
              aria-label="فلتر القسم"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
            >
              <option value="">كل الأقسام</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              className={inputClass}
              aria-label="فلتر الشعبة"
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
            >
              <option value="">كل الشعب</option>
              {[...store.sections.values()].map((s) => (
                <option key={s.id} value={s.id}>
                  شعبة {s.section_code}
                </option>
              ))}
            </select>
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
                  <th className="py-2">القسم</th>
                  <th className="py-2">الشعبة</th>
                  <th className="py-2">المقررات</th>
                  <th className="py-2">الحالة</th>
                  <th className="py-2">إجراء</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((student) => (
                  <tr key={student.id} className="border-b border-slate-100">
                    <td className="py-2 font-medium">{student.full_name}</td>
                    <td className="py-2">{student.student_number}</td>
                    <td className="py-2">{student.department_name}</td>
                    <td className="py-2">{student.section_code ?? "—"}</td>
                    <td className="py-2">{student.course_labels.join("، ") || "—"}</td>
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
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-500">
                      لا طلاب مطابقين للبحث والفلاتر
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
          <h2 className="font-bold">{editingId ? "تعديل طالب" : "إنشاء طالب جديد"}</h2>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <label className="text-sm">
              اسم الطالب *
              <input
                className={inputClass}
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              />
              {errorText("full_name")}
            </label>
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
              البريد الإلكتروني
              <input
                className={inputClass}
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              {errorText("email")}
            </label>
            <label className="text-sm">
              القسم *
              <select
                className={inputClass}
                value={form.department_id}
                onChange={(e) =>
                  setForm({
                    ...form,
                    department_id: e.target.value,
                    section_id: "",
                    course_ids: [],
                  })
                }
              >
                <option value="">اختر القسم</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              {errorText("department_id")}
            </label>
            <label className="text-sm">
              الشعبة
              <select
                className={inputClass}
                value={form.section_id}
                onChange={(e) => setForm({ ...form, section_id: e.target.value })}
              >
                <option value="">بدون شعبة</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    شعبة {s.section_code}
                  </option>
                ))}
              </select>
              {errorText("section_id")}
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
          </div>
          <fieldset className="mt-3 text-sm">
            <legend className="mb-1">مقررات الطالب (من قسمه)</legend>
            <div className="flex flex-wrap gap-3">
              {courses.map((course) => (
                <label key={course.id} className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={form.course_ids.includes(course.id)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        course_ids: e.target.checked
                          ? [...form.course_ids, course.id]
                          : form.course_ids.filter((id) => id !== course.id),
                      })
                    }
                  />
                  {course.course_code} — {course.title}
                </label>
              ))}
              {courses.length === 0 && (
                <span className="text-slate-500">اختر القسم أولًا لعرض مقرراته</span>
              )}
            </div>
            {errorText("course_ids")}
          </fieldset>
          {errorText("form")}
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              onClick={handleSave}
            >
              {editingId ? "حفظ التعديل" : "إنشاء الطالب"}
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
            <h2 className="font-bold text-green-900">ملخص الطالب بعد الحفظ</h2>
            <dl className="mt-2 grid gap-1 text-sm md:grid-cols-2">
              <div>الاسم: {summary.full_name}</div>
              <div>الرقم الجامعي: {summary.student_number}</div>
              <div>القسم: {summary.department_name}</div>
              <div>الشعبة: {summary.section_code ?? "—"}</div>
              <div>الحالة: {summary.status_label}</div>
              <div>المقررات: {summary.course_labels.join("، ") || "—"}</div>
            </dl>
          </section>
        )}
      </main>
    </div>
  );
}

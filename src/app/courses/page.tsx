"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * /courses — إدارة المقررات (مهمة Zeref «المقررات»): قائمة ببحث
 * وفلاتر، إنشاء/تعديل، وإيقاف بتأكيد (بلا حذف نهائي)، فوق
 * /api/courses. حدود الربط الحي موثقة في courseStore.ts.
 */

interface Course {
  id: string;
  code: string;
  name: string;
  departmentId: string;
  departmentName: string;
  creditHours: number;
  level: number;
  semester: number;
  description: string;
  prerequisiteId: string | null;
  status: string;
  statusLabel: string;
}

const emptyForm = {
  name: "",
  code: "",
  departmentId: "it",
  creditHours: 3,
  level: 1,
  semester: 1,
  description: "",
  prerequisiteId: "",
};

export default function CoursesPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams({ query, status });
    const response = await fetch(`/api/courses?${params}`);
    const data = await response.json();
    if (data.success) setCourses(data.courses);
  }, [query, status]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit() {
    const response = await fetch(editingId ? `/api/courses/${editingId}` : "/api/courses", {
      method: editingId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, prerequisiteId: form.prerequisiteId || null }),
    });
    const data = await response.json();
    if (data.success) {
      setFieldErrors({});
      setForm(emptyForm);
      setEditingId(null);
      setMessage(editingId ? "تم تعديل المقرر" : "تم إنشاء المقرر");
      await load();
    } else {
      setFieldErrors(data.fieldErrors ?? {});
      setMessage(data.message ?? "تعذر الحفظ");
    }
  }

  async function suspend(course: Course) {
    if (!window.confirm(`إيقاف المقرر ${course.code}؟ لا حذف نهائي للسجل.`)) return;
    const response = await fetch(`/api/courses/${course.id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "supervisor", confirmed: true }),
    });
    const data = await response.json();
    setMessage(data.success ? `تم إيقاف ${course.code}` : (data.message ?? "تعذر الإيقاف"));
    await load();
  }

  const field = (label: string, key: keyof typeof emptyForm, type = "text") => (
    <label style={{ display: "block", margin: "0.4rem 0" }}>
      {label}
      <input
        type={type}
        value={form[key]}
        onChange={(event) =>
          setForm({
            ...form,
            [key]: type === "number" ? Number(event.target.value) : event.target.value,
          })
        }
        style={{ display: "block", padding: "0.45rem", width: "100%" }}
      />
      {fieldErrors[key] ? <span style={{ color: "#b00020" }}>{fieldErrors[key]}</span> : null}
    </label>
  );

  return (
    <main
      dir="rtl"
      style={{ fontFamily: "system-ui, sans-serif", margin: "2rem", color: "#17233f" }}
    >
      <h1>إدارة المقررات الدراسية</h1>
      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        <input
          type="search"
          placeholder="بحث بالرمز أو الاسم"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          style={{ padding: "0.45rem" }}
        />
        <select value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">كل الحالات</option>
          <option value="active">نشط</option>
          <option value="suspended">موقوف</option>
        </select>
      </div>
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "1rem" }}>
        <thead>
          <tr>
            {["الرمز", "الاسم", "القسم", "الساعات", "المستوى/الفصل", "الحالة", "إجراءات"].map(
              (h) => (
                <th
                  key={h}
                  style={{ textAlign: "right", padding: "0.6rem", borderBottom: "1px solid #ddd" }}
                >
                  {h}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {courses.map((course) => (
            <tr key={course.id}>
              <td style={{ padding: "0.6rem" }}>{course.code}</td>
              <td style={{ padding: "0.6rem" }}>{course.name}</td>
              <td style={{ padding: "0.6rem" }}>{course.departmentName}</td>
              <td style={{ padding: "0.6rem" }}>{course.creditHours}</td>
              <td style={{ padding: "0.6rem" }}>
                {course.level}/{course.semester}
              </td>
              <td style={{ padding: "0.6rem" }}>{course.statusLabel}</td>
              <td style={{ padding: "0.6rem" }}>
                <button
                  onClick={() => {
                    setEditingId(course.id);
                    setForm({
                      name: course.name,
                      code: course.code,
                      departmentId: course.departmentId,
                      creditHours: course.creditHours,
                      level: course.level,
                      semester: course.semester,
                      description: course.description,
                      prerequisiteId: course.prerequisiteId ?? "",
                    });
                  }}
                >
                  تعديل
                </button>{" "}
                <button onClick={() => void suspend(course)}>إيقاف</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <section style={{ maxWidth: 480, marginTop: "1.5rem" }}>
        <h2>{editingId ? "تعديل مقرر" : "إنشاء مقرر"}</h2>
        {field("اسم المقرر", "name")}
        {field("رمز المقرر", "code")}
        <label style={{ display: "block", margin: "0.4rem 0" }}>
          القسم
          <select
            value={form.departmentId}
            onChange={(event) => setForm({ ...form, departmentId: event.target.value })}
            style={{ display: "block", padding: "0.45rem", width: "100%" }}
          >
            <option value="it">تقنية المعلومات</option>
            <option value="cs">علوم الحاسب</option>
          </select>
          {fieldErrors.departmentId ? (
            <span style={{ color: "#b00020" }}>{fieldErrors.departmentId}</span>
          ) : null}
        </label>
        {field("الساعات (1–6)", "creditHours", "number")}
        {field("المستوى (1–4)", "level", "number")}
        {field("الفصل (1–2)", "semester", "number")}
        {field("الوصف", "description")}
        <label style={{ display: "block", margin: "0.4rem 0" }}>
          المتطلب السابق (من قسم المقرر نفسه)
          <select
            value={form.prerequisiteId}
            onChange={(event) => setForm({ ...form, prerequisiteId: event.target.value })}
            style={{ display: "block", padding: "0.45rem", width: "100%" }}
          >
            <option value="">بدون متطلب</option>
            {courses
              .filter((c) => c.departmentId === form.departmentId && c.id !== editingId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
          </select>
          {fieldErrors.prerequisiteId ? (
            <span style={{ color: "#b00020" }}>{fieldErrors.prerequisiteId}</span>
          ) : null}
        </label>
        <button onClick={() => void submit()} style={{ padding: "0.5rem 1.2rem" }}>
          {editingId ? "حفظ التعديل" : "إنشاء"}
        </button>
        {message ? <p>{message}</p> : null}
      </section>
    </main>
  );
}

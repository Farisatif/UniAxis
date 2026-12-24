"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getSession } from "@/lib/auth/session";

/**
 * شاشة «الدكاترة» (تنفيذ إداري 2026-12-22): جدول الدكاترة من جدول
 * instructors الحقيقي عبر /api/doctors — بحث بالاسم، تصفية
 * قسم/درجة/حالة، فرز اسم/قسم، إضافة وتعديل بنموذج بأخطاء حقول من
 * الخادم وتحديث فوري للجدول، ملف مصغر (مقررات الفصل الحالي وعدد
 * الطلاب وحالة حساب الدخول وروابط الجدول/المحاضرات وإدارة
 * المستخدمين للمدير)، وإيقاف/تفعيل بتأكيد وسبب — بلا حذف نهائي.
 *
 * نفس لغة لوحة السكرتارية البصرية ونمط جلستها (getSession + Bearer).
 * نطاق القسم يفرضه الخادم؛ الواجهة تعرض ما يصلها فقط.
 */

type InstructorStatus = "active" | "leave" | "seconded" | "suspended" | "inactive";

interface Department {
  id: string;
  code: string | null;
  name: string;
}

interface Doctor {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  employeeNumber: string;
  specialization: string | null;
  academicDegree: string | null;
  status: InstructorStatus;
  department: Department | null;
}

interface CurrentCourse {
  assignmentId: string;
  courseCode: string | null;
  courseTitle: string;
  sectionCode: string | null;
  termName: string;
  studentsCount: number | null;
}

interface DoctorProfile extends Doctor {
  loginStatus: string | null;
  loginStatusLabel: string;
  currentCourses: CurrentCourse[];
  totalStudents: number | null;
  links: { schedule: string; lectures: string; userManagement: string | null };
}

interface ListData {
  doctors: Doctor[];
  total: number;
  departments: Department[];
  degrees: string[];
  scope: { isAdmin: boolean; departmentIds: string[] | null };
}

const STATUS_LABELS: Record<InstructorStatus, string> = {
  active: "على رأس العمل",
  leave: "إجازة",
  seconded: "منتدب",
  suspended: "موقوف",
  inactive: "منتهي الخدمة",
};

const STATUS_BADGE: Record<InstructorStatus, string> = {
  active: "bg-emerald-50 text-emerald-700",
  leave: "bg-amber-50 text-amber-700",
  seconded: "bg-sky-50 text-sky-700",
  suspended: "bg-red-50 text-red-700",
  inactive: "bg-slate-100 text-slate-500",
};

interface FieldError {
  field: string;
  message: string;
}

interface DoctorForm {
  fullName: string;
  employeeNumber: string;
  email: string;
  specialization: string;
  academicDegree: string;
  departmentId: string;
  transferReason: string;
}

const EMPTY_FORM: DoctorForm = {
  fullName: "",
  employeeNumber: "",
  email: "",
  specialization: "",
  academicDegree: "",
  departmentId: "",
  transferReason: "",
};

type LoadState =
  | { kind: "loading" }
  | { kind: "no-session" }
  | { kind: "forbidden" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: ListData };

function fieldErrorFor(errors: FieldError[], field: string): string | null {
  return errors.find((error) => error.field === field)?.message ?? null;
}

export default function DoctorsPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [degreeFilter, setDegreeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sort, setSort] = useState<"name" | "department">("name");
  const [direction, setDirection] = useState<"asc" | "desc">("asc");
  const [refreshing, setRefreshing] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Doctor | null>(null);
  const [form, setForm] = useState<DoctorForm>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<FieldError[]>([]);
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [profile, setProfile] = useState<DoctorProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [statusTarget, setStatusTarget] = useState<Doctor | null>(null);
  const [statusReason, setStatusReason] = useState("");
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSaving, setStatusSaving] = useState(false);

  const filtersRef = useRef({
    search,
    departmentFilter,
    degreeFilter,
    statusFilter,
    sort,
    direction,
  });
  filtersRef.current = { search, departmentFilter, degreeFilter, statusFilter, sort, direction };
  const stateRef = useRef<LoadState>(state);
  stateRef.current = state;

  const load = useCallback(async (isRefresh: boolean) => {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    if (isRefresh) setRefreshing(true);
    const f = filtersRef.current;
    const params = new URLSearchParams();
    if (f.search.trim()) params.set("search", f.search.trim());
    if (f.departmentFilter) params.set("departmentId", f.departmentFilter);
    if (f.degreeFilter) params.set("degree", f.degreeFilter);
    if (f.statusFilter) params.set("status", f.statusFilter);
    params.set("sort", f.sort);
    params.set("dir", f.direction);
    try {
      const response = await fetch(`/api/doctors?${params.toString()}`, {
        headers: { authorization: `Bearer ${session.token}` },
      });
      if (response.status === 401) {
        setState({ kind: "no-session" });
        return;
      }
      if (response.status === 403) {
        setState({ kind: "forbidden" });
        return;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as ListData;
      setState({ kind: "ready", data });
    } catch {
      if (stateRef.current.kind !== "ready") {
        setState({
          kind: "error",
          message: "تعذّر تحميل قائمة الدكاترة. تحقق من الاتصال ثم أعد المحاولة.",
        });
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  // البحث والفلاتر والفرز من الخادم؛ تأخير قصير للبحث حتى لا يُطلب كل حرف.
  // فلاتر كُتبت أثناء التحميل الأول تُطبَّق فور وصول البيانات.
  const readyOnceRef = useRef(false);
  useEffect(() => {
    if (state.kind !== "ready" || readyOnceRef.current) return;
    readyOnceRef.current = true;
    const f = filtersRef.current;
    if (
      f.search ||
      f.departmentFilter ||
      f.degreeFilter ||
      f.statusFilter ||
      f.sort !== "name" ||
      f.direction !== "asc"
    ) {
      void load(true);
    }
  }, [state.kind, load]);
  useEffect(() => {
    if (!readyOnceRef.current) return;
    const timer = setTimeout(() => void load(true), 300);
    return () => clearTimeout(timer);
  }, [search, departmentFilter, degreeFilter, statusFilter, sort, direction, load]);

  const data = state.kind === "ready" ? state.data : null;
  const hasFilters = Boolean(search || departmentFilter || degreeFilter || statusFilter);

  /** تحديث فوري لصف في الجدول من استجابة الخادم، ثم مزامنة خلفية. */
  const applyDoctorLocally = useCallback(
    (doctor: Doctor) => {
      setState((previous) => {
        if (previous.kind !== "ready") return previous;
        const exists = previous.data.doctors.some((row) => row.id === doctor.id);
        const doctors = exists
          ? previous.data.doctors.map((row) => (row.id === doctor.id ? doctor : row))
          : [doctor, ...previous.data.doctors];
        return {
          kind: "ready",
          data: { ...previous.data, doctors, total: doctors.length },
        };
      });
      void load(true);
    },
    [load],
  );

  function openAddForm() {
    setEditing(null);
    setForm({ ...EMPTY_FORM, departmentId: data?.departments[0]?.id ?? "" });
    setFormErrors([]);
    setFormMessage(null);
    setFormOpen(true);
  }

  function openEditForm(doctor: Doctor) {
    setEditing(doctor);
    setForm({
      fullName: doctor.fullName,
      employeeNumber: doctor.employeeNumber,
      email: doctor.email,
      specialization: doctor.specialization ?? "",
      academicDegree: doctor.academicDegree ?? "",
      departmentId: doctor.department?.id ?? "",
      transferReason: "",
    });
    setFormErrors([]);
    setFormMessage(null);
    setFormOpen(true);
  }

  const departmentChanged =
    editing !== null && form.departmentId !== (editing.department?.id ?? "");

  async function submitForm() {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    // تحقق عميل أولي بنفس قواعد الخادم؛ الخادم هو المرجع وأخطاؤه تظهر كما هي.
    const required: Array<[keyof DoctorForm, string]> = [
      ["fullName", "اسم الدكتور مطلوب"],
      ["employeeNumber", "الرقم الوظيفي مطلوب"],
      ["email", "البريد الرسمي مطلوب"],
      ["specialization", "التخصص مطلوب"],
      ["academicDegree", "الدرجة العلمية مطلوبة"],
      ["departmentId", "القسم مطلوب"],
    ];
    const clientErrors: FieldError[] = required
      .filter(([field]) => !form[field].trim())
      .map(([field, message]) => ({ field, message }));
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      clientErrors.push({ field: "email", message: "صيغة البريد غير صحيحة" });
    }
    if (departmentChanged && !form.transferReason.trim()) {
      clientErrors.push({ field: "transferReason", message: "سبب نقل الدكتور إلى قسم آخر مطلوب" });
    }
    if (clientErrors.length > 0) {
      setFormErrors(clientErrors);
      setFormMessage(null);
      return;
    }

    setSaving(true);
    setFormErrors([]);
    setFormMessage(null);
    try {
      const response = await fetch(editing ? `/api/doctors/${editing.id}` : "/api/doctors", {
        method: editing ? "PATCH" : "POST",
        headers: {
          authorization: `Bearer ${session.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(form),
      });
      const payload = (await response.json().catch(() => null)) as {
        doctor?: Doctor;
        message?: string;
        details?: FieldError[];
      } | null;
      if (!response.ok || !payload?.doctor) {
        setFormErrors(payload?.details ?? []);
        setFormMessage(payload?.message ?? "تعذّر الحفظ. أعد المحاولة.");
        return;
      }
      setFormOpen(false);
      applyDoctorLocally(payload.doctor);
      if (profile && profile.id === payload.doctor.id) {
        void openProfile(payload.doctor);
      }
    } catch {
      setFormMessage("تعذّر الاتصال بالخادم. أعد المحاولة.");
    } finally {
      setSaving(false);
    }
  }

  async function openProfile(doctor: Doctor) {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    setProfileLoading(true);
    setProfileError(null);
    try {
      const response = await fetch(`/api/doctors/${doctor.id}`, {
        headers: { authorization: `Bearer ${session.token}` },
      });
      const payload = (await response.json().catch(() => null)) as {
        doctor?: DoctorProfile;
        message?: string;
      } | null;
      if (!response.ok || !payload?.doctor) {
        setProfile(null);
        setProfileError(payload?.message ?? "تعذّر تحميل الملف المصغر.");
        return;
      }
      setProfile(payload.doctor);
    } catch {
      setProfile(null);
      setProfileError("تعذّر الاتصال بالخادم لتحميل الملف المصغر.");
    } finally {
      setProfileLoading(false);
    }
  }

  async function confirmStatusChange() {
    if (!statusTarget) return;
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    if (!statusReason.trim()) {
      setStatusError("سبب تغيير الحالة مطلوب");
      return;
    }
    const nextStatus = statusTarget.status === "suspended" ? "active" : "suspended";
    setStatusSaving(true);
    setStatusError(null);
    try {
      const response = await fetch(`/api/doctors/${statusTarget.id}/status`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${session.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ status: nextStatus, reason: statusReason.trim() }),
      });
      const payload = (await response.json().catch(() => null)) as {
        doctor?: Doctor;
        message?: string;
        details?: FieldError[];
      } | null;
      if (!response.ok || !payload?.doctor) {
        setStatusError(payload?.details?.[0]?.message ?? payload?.message ?? "تعذّر تغيير الحالة.");
        return;
      }
      setStatusTarget(null);
      setStatusReason("");
      applyDoctorLocally(payload.doctor);
      if (profile && profile.id === payload.doctor.id) {
        setProfile({ ...profile, status: payload.doctor.status });
      }
    } catch {
      setStatusError("تعذّر الاتصال بالخادم. أعد المحاولة.");
    } finally {
      setStatusSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500";
  const labelClass = "mb-1 block text-sm font-semibold text-slate-700";

  function renderField(
    field: keyof DoctorForm,
    label: string,
    options: { dir?: "ltr"; disabled?: boolean; hint?: string; list?: string } = {},
  ) {
    const error = fieldErrorFor(formErrors, field);
    return (
      <div>
        <label className={labelClass} htmlFor={`doctor-${field}`}>
          {label}
        </label>
        <input
          id={`doctor-${field}`}
          className={inputClass}
          dir={options.dir}
          disabled={options.disabled}
          list={options.list}
          value={form[field]}
          onChange={(event) => setForm({ ...form, [field]: event.target.value })}
        />
        {options.hint ? <p className="mt-1 text-xs text-slate-500">{options.hint}</p> : null}
        {error ? <p className="mt-1 text-sm text-red-700">{error}</p> : null}
      </div>
    );
  }

  return (
    <div dir="rtl" className="min-h-screen bg-[#f3f1fa] text-slate-900">
      <div className="mx-auto flex max-w-7xl">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-[#ece9f7] px-5 py-6 md:flex">
          <p className="text-2xl font-bold text-blue-600">UniAxis</p>
          <p className="mt-3 text-sm text-slate-600">جامعة الناصر</p>
          <p className="mt-5 font-semibold">الإدارة الأكاديمية</p>
          <nav className="mt-3 flex flex-col gap-1">
            <Link
              href="/secretary"
              className="rounded-lg px-4 py-2.5 text-slate-700 hover:bg-white"
            >
              لوحة السكرتارية
            </Link>
            <span
              className="rounded-lg bg-blue-600 px-4 py-2.5 font-semibold text-white"
              aria-current="page"
            >
              الدكاترة
            </span>
            <Link
              href="/secretary/schedules"
              className="rounded-lg px-4 py-2.5 text-slate-700 hover:bg-white"
            >
              الجداول
            </Link>
            <Link
              href="/secretary/lectures"
              className="rounded-lg px-4 py-2.5 text-slate-700 hover:bg-white"
            >
              المحاضرات
            </Link>
          </nav>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-5 sm:px-8">
          <header className="flex items-center justify-between gap-4">
            <p className="font-semibold">جامعة الناصر / الدكاترة</p>
            <button
              type="button"
              onClick={() => void load(true)}
              disabled={refreshing}
              className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm disabled:opacity-60"
            >
              {refreshing ? "جارٍ التحديث…" : "تحديث"}
            </button>
          </header>

          <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold">الدكاترة</h1>
              <p className="mt-2 text-sm text-slate-500">
                {data
                  ? data.scope.isAdmin
                    ? `كل الأقسام — ${data.total} دكتورًا معروضًا`
                    : `نطاق قسمك فقط — ${data.total} دكتورًا معروضًا`
                  : "قائمة الدكاترة وإدارتهم ضمن نطاق قسمك"}
              </p>
            </div>
            {data ? (
              <button
                type="button"
                onClick={openAddForm}
                className="rounded-lg bg-blue-600 px-5 py-2.5 font-semibold text-white"
              >
                إضافة دكتور
              </button>
            ) : null}
          </div>

          {state.kind === "loading" ? (
            <section className="mt-6 rounded-2xl bg-white p-5 shadow-sm" aria-busy="true">
              <div className="h-10 w-full animate-pulse rounded bg-slate-100" />
              <div className="mt-3 h-10 w-full animate-pulse rounded bg-slate-100" />
              <div className="mt-3 h-10 w-2/3 animate-pulse rounded bg-slate-100" />
            </section>
          ) : null}

          {state.kind === "no-session" ? (
            <div className="mt-10 rounded-2xl bg-white p-6 shadow-sm">
              <p className="font-semibold">يلزم تسجيل الدخول لعرض شاشة الدكاترة.</p>
              <Link
                href="/login"
                className="mt-4 inline-block rounded-lg bg-blue-600 px-5 py-2.5 font-semibold text-white"
              >
                تسجيل الدخول
              </Link>
            </div>
          ) : null}

          {state.kind === "forbidden" ? (
            <p className="mt-10 rounded-2xl bg-white p-6 text-slate-700 shadow-sm">
              شاشة الدكاترة لمدير النظام ورئيس القسم والمشرف فقط — حسابك الحالي لا يحمل هذا الدور.
            </p>
          ) : null}

          {state.kind === "error" ? (
            <div className="mt-10 rounded-2xl bg-white p-6 shadow-sm">
              <p className="text-red-700">{state.message}</p>
              <button
                type="button"
                onClick={() => void load(false)}
                className="mt-4 rounded-lg bg-blue-600 px-5 py-2.5 font-semibold text-white"
              >
                إعادة المحاولة
              </button>
            </div>
          ) : null}

          {data ? (
            <>
              <section className="mt-6 rounded-2xl bg-white p-5 shadow-sm">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className={labelClass} htmlFor="doctors-search">
                      بحث بالاسم
                    </label>
                    <input
                      id="doctors-search"
                      className={inputClass}
                      placeholder="اكتب اسم الدكتور…"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="doctors-department-filter">
                      القسم
                    </label>
                    <select
                      id="doctors-department-filter"
                      className={inputClass}
                      value={departmentFilter}
                      onChange={(event) => setDepartmentFilter(event.target.value)}
                    >
                      <option value="">كل الأقسام</option>
                      {data.departments.map((dept) => (
                        <option key={dept.id} value={dept.id}>
                          {dept.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="doctors-degree-filter">
                      الدرجة العلمية
                    </label>
                    <select
                      id="doctors-degree-filter"
                      className={inputClass}
                      value={degreeFilter}
                      onChange={(event) => setDegreeFilter(event.target.value)}
                    >
                      <option value="">كل الدرجات</option>
                      {data.degrees.map((degree) => (
                        <option key={degree} value={degree}>
                          {degree}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="doctors-status-filter">
                      الحالة
                    </label>
                    <select
                      id="doctors-status-filter"
                      className={inputClass}
                      value={statusFilter}
                      onChange={(event) => setStatusFilter(event.target.value)}
                    >
                      <option value="">كل الحالات</option>
                      {(Object.keys(STATUS_LABELS) as InstructorStatus[]).map((status) => (
                        <option key={status} value={status}>
                          {STATUS_LABELS[status]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="doctors-sort">
                      الفرز
                    </label>
                    <div className="flex gap-2">
                      <select
                        id="doctors-sort"
                        className={inputClass}
                        value={sort}
                        onChange={(event) =>
                          setSort(event.target.value === "department" ? "department" : "name")
                        }
                      >
                        <option value="name">بالاسم</option>
                        <option value="department">بالقسم</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setDirection(direction === "asc" ? "desc" : "asc")}
                        className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700"
                        aria-label="عكس اتجاه الفرز"
                      >
                        {direction === "asc" ? "تصاعدي ↑" : "تنازلي ↓"}
                      </button>
                    </div>
                  </div>
                  {hasFilters ? (
                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={() => {
                          setSearch("");
                          setDepartmentFilter("");
                          setDegreeFilter("");
                          setStatusFilter("");
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
                      >
                        مسح الفلاتر
                      </button>
                    </div>
                  ) : null}
                </div>
              </section>

              <section className="mt-6 overflow-x-auto rounded-2xl bg-white shadow-sm">
                {data.doctors.length === 0 ? (
                  <p className="p-6 text-slate-500">
                    {hasFilters
                      ? "لا دكاترة مطابقين للبحث والفلاتر الحالية."
                      : "لا دكاترة مسجلين بعد ضمن نطاقك — ابدأ بزر «إضافة دكتور»."}
                  </p>
                ) : (
                  <table className="w-full min-w-[820px] text-start text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-slate-500">
                        <th className="px-5 py-3 font-semibold">الاسم</th>
                        <th className="px-5 py-3 font-semibold">الدرجة العلمية</th>
                        <th className="px-5 py-3 font-semibold">القسم</th>
                        <th className="px-5 py-3 font-semibold">التخصص</th>
                        <th className="px-5 py-3 font-semibold">الحالة</th>
                        <th className="px-5 py-3 font-semibold">التواصل</th>
                        <th className="px-5 py-3 font-semibold">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.doctors.map((doctor) => (
                        <tr key={doctor.id} className="border-b border-slate-50 last:border-0">
                          <td className="px-5 py-3">
                            <button
                              type="button"
                              onClick={() => void openProfile(doctor)}
                              className="font-semibold text-blue-700"
                            >
                              {doctor.fullName}
                            </button>
                            <p className="text-xs text-slate-500">
                              الرقم الوظيفي: <span dir="ltr">{doctor.employeeNumber}</span>
                            </p>
                          </td>
                          <td className="px-5 py-3">{doctor.academicDegree ?? "—"}</td>
                          <td className="px-5 py-3">{doctor.department?.name ?? "—"}</td>
                          <td className="px-5 py-3">{doctor.specialization ?? "—"}</td>
                          <td className="px-5 py-3">
                            <span
                              className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${STATUS_BADGE[doctor.status]}`}
                            >
                              {STATUS_LABELS[doctor.status]}
                            </span>
                          </td>
                          <td className="px-5 py-3">
                            <a href={`mailto:${doctor.email}`} dir="ltr" className="text-blue-700">
                              {doctor.email}
                            </a>
                          </td>
                          <td className="px-5 py-3">
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => void openProfile(doctor)}
                                className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700"
                              >
                                الملف المصغر
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditForm(doctor)}
                                className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700"
                              >
                                تعديل
                              </button>
                              {doctor.status === "suspended" ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setStatusTarget(doctor);
                                    setStatusReason("");
                                    setStatusError(null);
                                  }}
                                  className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                                >
                                  تفعيل
                                </button>
                              ) : doctor.status === "active" ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setStatusTarget(doctor);
                                    setStatusReason("");
                                    setStatusError(null);
                                  }}
                                  className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white"
                                >
                                  إيقاف
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              {profileLoading || profileError || profile ? (
                <section className="mt-6 rounded-2xl bg-white p-5 shadow-sm" aria-live="polite">
                  <div className="flex items-start justify-between gap-4">
                    <h2 className="text-xl font-bold">
                      {profile ? `الملف المصغر — ${profile.fullName}` : "الملف المصغر"}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setProfile(null);
                        setProfileError(null);
                      }}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-700"
                    >
                      إغلاق
                    </button>
                  </div>
                  {profileLoading ? (
                    <div
                      className="mt-4 h-24 animate-pulse rounded bg-slate-100"
                      aria-busy="true"
                    />
                  ) : profileError ? (
                    <p className="mt-4 text-red-700">{profileError}</p>
                  ) : profile ? (
                    <>
                      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                        <div>
                          <dt className="text-slate-500">الدرجة العلمية</dt>
                          <dd className="font-semibold">{profile.academicDegree ?? "—"}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">القسم</dt>
                          <dd className="font-semibold">{profile.department?.name ?? "—"}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">التخصص</dt>
                          <dd className="font-semibold">{profile.specialization ?? "—"}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">الحالة</dt>
                          <dd>
                            <span
                              className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${STATUS_BADGE[profile.status]}`}
                            >
                              {STATUS_LABELS[profile.status]}
                            </span>
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">حساب الدخول</dt>
                          <dd className="font-semibold">{profile.loginStatusLabel}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">التواصل</dt>
                          <dd>
                            <a href={`mailto:${profile.email}`} dir="ltr" className="text-blue-700">
                              {profile.email}
                            </a>
                          </dd>
                        </div>
                      </dl>

                      <h3 className="mt-6 font-bold">
                        مقررات الفصل الحالي
                        {profile.totalStudents !== null
                          ? ` — مجموع الطلاب: ${profile.totalStudents}`
                          : " — عدد الطلاب غير متاح بعد"}
                      </h3>
                      {profile.currentCourses.length === 0 ? (
                        <p className="mt-2 text-sm text-slate-500">لا مقررات مسندة هذا الفصل.</p>
                      ) : (
                        <ul className="mt-3 divide-y divide-slate-100 text-sm">
                          {profile.currentCourses.map((course) => (
                            <li
                              key={course.assignmentId}
                              className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                            >
                              <span className="font-semibold">
                                {course.courseTitle}
                                {course.courseCode ? (
                                  <span className="text-slate-500"> ({course.courseCode})</span>
                                ) : null}
                              </span>
                              <span className="text-slate-500">
                                {course.termName}
                                {course.sectionCode ? ` · شعبة ${course.sectionCode}` : ""}
                                {" · "}
                                {course.studentsCount !== null
                                  ? `${course.studentsCount} طالبًا`
                                  : "عدد الطلاب غير متاح"}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}

                      <nav className="mt-5 flex flex-wrap gap-2" aria-label="روابط سريعة للدكتور">
                        <Link
                          href={profile.links.schedule}
                          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
                        >
                          الجدول
                        </Link>
                        <Link
                          href={profile.links.lectures}
                          className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700"
                        >
                          المحاضرات
                        </Link>
                        {profile.links.userManagement ? (
                          <Link
                            href={profile.links.userManagement}
                            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700"
                          >
                            إدارة المستخدمين
                          </Link>
                        ) : null}
                      </nav>
                    </>
                  ) : null}
                </section>
              ) : null}
            </>
          ) : null}
        </main>
      </div>

      {formOpen && data ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-6">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editing ? "تعديل دكتور" : "إضافة دكتور"}
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl"
          >
            <h2 className="text-xl font-bold">{editing ? "تعديل دكتور" : "إضافة دكتور"}</h2>
            {formMessage ? (
              <p className="mt-3 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-700">
                {formMessage}
              </p>
            ) : null}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {renderField("fullName", "اسم الدكتور")}
              {renderField("employeeNumber", "الرقم الوظيفي", {
                dir: "ltr",
                disabled: editing !== null,
                hint: editing ? "الرقم الوظيفي ثابت لا يتغير بعد الإنشاء" : undefined,
              })}
              {renderField("email", "البريد الرسمي (التواصل)", { dir: "ltr" })}
              {renderField("specialization", "التخصص")}
              {renderField("academicDegree", "الدرجة العلمية", { list: "doctor-degrees" })}
              <datalist id="doctor-degrees">
                {data.degrees.map((degree) => (
                  <option key={degree} value={degree} />
                ))}
              </datalist>
              <div>
                <label className={labelClass} htmlFor="doctor-departmentId">
                  القسم
                </label>
                <select
                  id="doctor-departmentId"
                  className={inputClass}
                  value={form.departmentId}
                  onChange={(event) => setForm({ ...form, departmentId: event.target.value })}
                >
                  <option value="">اختر القسم…</option>
                  {data.departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name}
                    </option>
                  ))}
                </select>
                {fieldErrorFor(formErrors, "departmentId") ? (
                  <p className="mt-1 text-sm text-red-700">
                    {fieldErrorFor(formErrors, "departmentId")}
                  </p>
                ) : null}
              </div>
              {departmentChanged ? (
                <div className="sm:col-span-2">
                  {renderField("transferReason", "سبب النقل إلى قسم آخر", {
                    hint: "يُسجَّل النقل بسببه في سجل التدقيق، وتبقى الإسنادات والتاريخ محفوظة",
                  })}
                </div>
              ) : null}
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void submitForm()}
                disabled={saving}
                className="rounded-lg bg-blue-600 px-5 py-2.5 font-semibold text-white disabled:opacity-60"
              >
                {saving ? "جارٍ الحفظ…" : editing ? "حفظ التعديل" : "إضافة"}
              </button>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                disabled={saving}
                className="rounded-lg border border-slate-200 px-5 py-2.5 font-semibold text-slate-700 disabled:opacity-60"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {statusTarget ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-6">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={statusTarget.status === "suspended" ? "تأكيد التفعيل" : "تأكيد الإيقاف"}
            className="w-full max-w-md rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl"
          >
            <h2 className="text-xl font-bold">
              {statusTarget.status === "suspended" ? "تفعيل الدكتور" : "إيقاف الدكتور"}
            </h2>
            <p className="mt-3 text-sm leading-7 text-slate-700">
              {statusTarget.status === "suspended"
                ? `سيعود ${statusTarget.fullName} إلى حالة «على رأس العمل» ويصبح قابلًا لإسناد المقررات.`
                : `سيُوقف ${statusTarget.fullName} (suspended) ولن تُسند له مقررات جديدة. هذا إيقاف لا حذف — يبقى ملفه وتاريخه محفوظين ويمكن تفعيله لاحقًا.`}
            </p>
            <div className="mt-4">
              <label className={labelClass} htmlFor="doctor-status-reason">
                سبب تغيير الحالة
              </label>
              <input
                id="doctor-status-reason"
                className={inputClass}
                value={statusReason}
                onChange={(event) => setStatusReason(event.target.value)}
                placeholder="يُسجَّل في سجل التدقيق"
              />
              {statusError ? <p className="mt-1 text-sm text-red-700">{statusError}</p> : null}
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void confirmStatusChange()}
                disabled={statusSaving}
                className={`rounded-lg px-5 py-2.5 font-semibold text-white disabled:opacity-60 ${
                  statusTarget.status === "suspended" ? "bg-emerald-600" : "bg-red-600"
                }`}
              >
                {statusSaving
                  ? "جارٍ التنفيذ…"
                  : statusTarget.status === "suspended"
                    ? "تأكيد التفعيل"
                    : "تأكيد الإيقاف"}
              </button>
              <button
                type="button"
                onClick={() => setStatusTarget(null)}
                disabled={statusSaving}
                className="rounded-lg border border-slate-200 px-5 py-2.5 font-semibold text-slate-700 disabled:opacity-60"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

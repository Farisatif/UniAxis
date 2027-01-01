"use client";

/**
 * شاشة ربط الطلاب بالمقررات — مهمة Zeref (2 يناير 2027).
 * ربط جماعي لدفعة/مستوى وفصل بملخص قبل التنفيذ ومستبعدين بأسباب،
 * استيراد (رقم طالب، رمز مقرر) بصفوف خاطئة موثقة، ربط يدوي
 * واستثناء متطلب موثق، تقارير عمليات وغير مرتبطين، وتراجع عن
 * عملية كاملة. لا بيانات وهمية؛ غياب الجلسة صريح.
 */
import { useCallback, useEffect, useState } from "react";
import { getSession } from "@/lib/auth/session";

interface Overview {
  departments: Array<{ id: string; code: string; name: string }>;
  terms: string[];
  levels: number[];
  operations: Array<{
    id: string;
    kind: string;
    academic_level: number | null;
    status: string;
    links_count: number;
    excluded_count: number;
    created_at: string;
  }>;
  migrationHint: string | null;
  unlinkedEligible: Array<{
    id: string;
    studentNumber: string;
    name: string;
    level: number | null;
  }>;
  students: Array<{ id: string; studentNumber: string; name: string }>;
  courses: Array<{ id: string; code: string; title: string }>;
}
type LoadState =
  | { kind: "loading" }
  | { kind: "no-session" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: Overview };

const inputClass = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900";
const btnClass =
  "rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50";
const ghostClass =
  "rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50";

async function api<T>(token: string, init?: RequestInit): Promise<T> {
  const res = await fetch("/api/linking", {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  const body = (await res.json().catch(() => ({}))) as { data?: T; error?: { message?: string } };
  if (!res.ok) throw new Error(body.error?.message ?? "تعذّر تنفيذ الطلب.");
  return body.data as T;
}

export default function LinkingPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [departmentId, setDepartmentId] = useState("");
  const [level, setLevel] = useState("");
  const [termId, setTermId] = useState("");
  const [importText, setImportText] = useState("");
  const [studentId, setStudentId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [reason, setReason] = useState("");
  const [override, setOverride] = useState(false);
  const [result, setResult] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const session = getSession();
    if (!session) return setState({ kind: "no-session" });
    try {
      const data = await api<Overview>(session.token);
      setState({ kind: "ready", data });
      setDepartmentId((v) => v || data.departments[0]?.id || "");
      setLevel((v) => v || String(data.levels[0] ?? ""));
      setTermId((v) => v || data.terms[0] || "");
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : "خطأ غير متوقع." });
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function act(payload: Record<string, unknown>) {
    const session = getSession();
    if (!session) return setState({ kind: "no-session" });
    setBusy(true);
    try {
      const data = await api<unknown>(session.token, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setResult(JSON.stringify(data, null, 2));
      await load();
    } catch (e) {
      setResult(e instanceof Error ? e.message : "خطأ غير متوقع.");
    } finally {
      setBusy(false);
    }
  }

  if (state.kind === "loading") return <main className="p-6">جارٍ التحميل…</main>;
  if (state.kind === "no-session")
    return (
      <main className="p-6" dir="rtl">
        <h1 className="text-xl font-bold">ربط الطلاب بالمقررات</h1>
        <p className="mt-2 text-slate-600">سجّل الدخول أولًا لعرض ربط الطلاب بالمقررات.</p>
      </main>
    );
  if (state.kind === "error")
    return (
      <main className="p-6" dir="rtl">
        <h1 className="text-xl font-bold">ربط الطلاب بالمقررات</h1>
        <p className="mt-2 text-red-600">{state.message}</p>
        <button className={ghostClass} onClick={() => void load()}>
          إعادة المحاولة
        </button>
      </main>
    );

  const { data } = state;
  const batch = {
    departmentId,
    level: Number(level),
    termId: termId || null,
  };
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6" dir="rtl">
      <h1 className="text-2xl font-bold">ربط الطلاب بالمقررات</h1>
      {data.migrationHint && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{data.migrationHint}</p>
      )}

      <section className="space-y-3 rounded-xl border p-4">
        <h2 className="font-semibold">ربط جماعي لدفعة/مستوى</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <select
            className={inputClass}
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
          >
            {data.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select className={inputClass} value={level} onChange={(e) => setLevel(e.target.value)}>
            {data.levels.map((l) => (
              <option key={l} value={l}>
                المستوى {l}
              </option>
            ))}
          </select>
          <select className={inputClass} value={termId} onChange={(e) => setTermId(e.target.value)}>
            <option value="">بلا فصل محدد</option>
            {data.terms.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <button
            className={ghostClass}
            disabled={busy}
            onClick={() => void act({ action: "preview", ...batch })}
          >
            معاينة الملخص والمستبعدين
          </button>
          <button
            className={btnClass}
            disabled={busy}
            onClick={() => void act({ action: "batch", ...batch })}
          >
            تنفيذ الربط الجماعي
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border p-4">
        <h2 className="font-semibold">استيراد قائمة (رقم الطالب، رمز المقرر)</h2>
        <textarea
          className={inputClass}
          rows={5}
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          placeholder={"2026100,CS201\n2026101,CS202"}
        />
        <div className="flex gap-2">
          <button
            className={ghostClass}
            disabled={busy}
            onClick={() =>
              void act({ action: "import-preview", text: importText, termId: termId || null })
            }
          >
            تحقق قبل الحفظ
          </button>
          <button
            className={btnClass}
            disabled={busy}
            onClick={() =>
              void act({
                action: "import",
                text: importText,
                termId: termId || null,
                departmentId,
                level: Number(level),
              })
            }
          >
            تنفيذ الاستيراد
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border p-4">
        <h2 className="font-semibold">ربط يدوي فردي</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <select
            className={inputClass}
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
          >
            <option value="">اختر طالبًا</option>
            {data.students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} — {s.studentNumber}
              </option>
            ))}
          </select>
          <select
            className={inputClass}
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
          >
            <option value="">اختر مقررًا</option>
            {data.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={override}
            onChange={(e) => setOverride(e.target.checked)}
          />
          استثناء موثق من متطلب سابق (رئيس قسم/مدير فقط)
        </label>
        <input
          className={inputClass}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="سبب الاستثناء/الإلغاء/التراجع"
        />
        <button
          className={btnClass}
          disabled={busy}
          onClick={() =>
            void act({
              action: "manual",
              studentId,
              courseId,
              termId: termId || null,
              overridePrerequisite: override,
              reason,
            })
          }
        >
          تنفيذ الربط اليدوي
        </button>
      </section>

      <section className="space-y-3 rounded-xl border p-4">
        <h2 className="font-semibold">عمليات الربط ({data.operations.length})</h2>
        {data.operations.length === 0 && <p className="text-sm text-slate-500">لا عمليات بعد.</p>}
        <ul className="space-y-2 text-sm">
          {data.operations.map((op) => (
            <li key={op.id} className="flex flex-wrap items-center gap-2">
              <span>
                {op.kind} — مستوى {op.academic_level ?? "—"} — روابط {op.links_count} — مستبعدون{" "}
                {op.excluded_count} — {op.status} — {op.created_at}
              </span>
              {op.status !== "rolled_back" && (
                <button
                  className={ghostClass}
                  disabled={busy}
                  onClick={() => void act({ action: "rollback", operationId: op.id, reason })}
                >
                  تراجع عن العملية
                </button>
              )}
            </li>
          ))}
        </ul>
        <h3 className="font-semibold">
          غير مرتبطين رغم الاستحقاق ({data.unlinkedEligible.length})
        </h3>
        <ul className="text-sm text-slate-600">
          {data.unlinkedEligible.slice(0, 50).map((s) => (
            <li key={s.id}>
              {s.name} — {s.studentNumber} — المستوى {s.level ?? "—"}
            </li>
          ))}
        </ul>
      </section>

      {result && (
        <pre className="max-h-96 overflow-auto rounded-xl bg-slate-50 p-4 text-xs" dir="ltr">
          {result}
        </pre>
      )}
    </main>
  );
}

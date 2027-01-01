"use client";

/**
 * شاشة التقارير — مهمة «التقارير» (1 يناير 2027، تنفيذ إداري).
 * الربط حي: كتالوج التقارير المسموحة للدور وخيارات معاييرها من
 * GET /api/reports/catalog، والتوليد والتصدير CSV/XLSX من
 * GET /api/reports/generate فوق خدمة التقارير المعتمدة (PR #89)
 * — كلها مقيدة بنطاق الدور والقسم خادميًا. لا بيانات تجريبية؛
 * غياب الجلسة أو 401/403 رسالة صريحة.
 *
 * حدود صريحة: الخدمة تدعم خمسة تقارير بلا نطاق تاريخ (النطاق
 * كل السجلات المعتمدة ويصرّح به الترويسة)، والقوالب وآخر
 * المعايير والتقارير الحديثة شخصية محلية لصاحبها على جهازه —
 * مشاركة القوالب داخل الدور/القسم تحتاج تخزينًا خادميًا غير
 * موجود بعد فلا تُدّعى.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { getSession } from "@/lib/auth/session";
import {
  applyTemplate,
  deleteTemplate,
  parseRecent,
  parseTemplates,
  pushRecent,
  renameTemplate,
  upsertTemplate,
  type GeneratedReport,
  type RecentReport,
  type ReportDef,
  type ReportTemplate,
  type ReportType,
} from "@/lib/reports/reportView";

interface Catalog {
  reports: ReportDef[];
  departments: Array<{ id: string; label: string }>;
  courses: Array<{ id: string; label: string; departmentId: string }>;
  students: Array<{ id: string; label: string }>;
  selfStudentId: string | null;
  canExport: boolean;
}

type LoadState =
  | { kind: "loading" }
  | { kind: "no-session" }
  | { kind: "forbidden" }
  | { kind: "error"; message: string }
  | { kind: "ready"; catalog: Catalog; userId: string };

type ResultState =
  | { kind: "idle" }
  | { kind: "generating" }
  | { kind: "error"; message: string }
  | { kind: "ready"; report: GeneratedReport };

const inputClass = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
const storageKey = (userId: string, part: string) => `uniaxis.reports.${userId}.${part}`;

async function api<T>(path: string, token: string): Promise<T> {
  const res = await fetch(path, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) throw Object.assign(new Error("no-session"), { status: 401 });
  if (res.status === 403) throw Object.assign(new Error("forbidden"), { status: 403 });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? "تعذّر تنفيذ الطلب.");
  return (body?.data ?? body) as T;
}

export default function ReportsPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [selected, setSelected] = useState<ReportType | null>(null);
  const [params, setParams] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ResultState>({ kind: "idle" });
  const [templates, setTemplates] = useState<ReportTemplate[]>([]);
  const [recent, setRecent] = useState<RecentReport[]>([]);
  const [templateName, setTemplateName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    try {
      const catalog = await api<Catalog>("/api/reports/catalog", session.token);
      const userId = session.user.id;
      setTemplates(parseTemplates(localStorage.getItem(storageKey(userId, "templates"))));
      setRecent(parseRecent(localStorage.getItem(storageKey(userId, "recent"))));
      const lastRaw = localStorage.getItem(storageKey(userId, "last"));
      if (lastRaw) {
        try {
          const last = JSON.parse(lastRaw) as { type: ReportType; params: Record<string, string> };
          if (catalog.reports.some((r) => r.type === last.type)) {
            setSelected(last.type);
            setParams(last.params ?? {});
          }
        } catch {
          /* آخر معايير تالفة تُتجاهل */
        }
      }
      setSelected((prev) => prev ?? catalog.reports[0]?.type ?? null);
      setState({ kind: "ready", catalog, userId });
    } catch (e) {
      const s = (e as { status?: number }).status;
      setState(
        s === 401
          ? { kind: "no-session" }
          : s === 403
            ? { kind: "forbidden" }
            : {
                kind: "error",
                message: "تعذّر تحميل كتالوج التقارير. تحقق من الاتصال ثم أعد المحاولة.",
              },
      );
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const catalog = state.kind === "ready" ? state.catalog : null;
  const def = useMemo(
    () => catalog?.reports.find((r) => r.type === selected) ?? null,
    [catalog, selected],
  );

  const persist = useCallback(
    (part: string, value: unknown) => {
      if (state.kind !== "ready") return;
      try {
        localStorage.setItem(storageKey(state.userId, part), JSON.stringify(value));
      } catch {
        /* تخزين ممتلئ لا يكسر الشاشة */
      }
    },
    [state],
  );

  function choose(type: ReportType, nextParams: Record<string, string> = {}) {
    setSelected(type);
    setParams(nextParams);
    setResult({ kind: "idle" });
    setMessage(null);
  }

  function queryFor(type: ReportType, p: Record<string, string>): string {
    const q = new URLSearchParams({ type });
    for (const [k, v] of Object.entries(p)) if (v) q.set(k, v);
    return q.toString();
  }

  async function generate(type: ReportType, p: Record<string, string>) {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    setResult({ kind: "generating" });
    setMessage(null);
    try {
      const report = await api<GeneratedReport>(
        `/api/reports/generate?${queryFor(type, p)}`,
        session.token,
      );
      setResult({ kind: "ready", report });
      persist("last", { type, params: p });
      const nextRecent = pushRecent(recent, { type, params: p, at: new Date().toISOString() });
      setRecent(nextRecent);
      persist("recent", nextRecent);
    } catch (e) {
      const s = (e as { status?: number }).status;
      if (s === 401) setState({ kind: "no-session" });
      else
        setResult({
          kind: "error",
          message:
            s === 403
              ? "هذا التقرير خارج نطاق دورك أو قسمك."
              : e instanceof Error
                ? e.message
                : "تعذّر توليد التقرير.",
        });
    }
  }

  async function exportReport(format: "csv" | "xlsx") {
    if (!def) return;
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    setExporting(true);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/reports/generate?${queryFor(def.type, params)}&format=${format}`,
        { headers: { Authorization: `Bearer ${session.token}` } },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "تعذّر التصدير.");
      }
      const blob = await res.blob();
      const disposition = res.headers.get("content-disposition") ?? "";
      const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `uniaxis-report.${format}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      setMessage(`نُزّل ملف التقرير ${fileName}.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذّر التصدير.");
    } finally {
      setExporting(false);
    }
  }

  function saveTemplate() {
    if (!def || !templateName.trim()) {
      setMessage("اختر تقريرًا واكتب اسمًا للقالب أولًا.");
      return;
    }
    const template: ReportTemplate = {
      id: `${Date.now()}`,
      name: templateName.trim(),
      type: def.type,
      params: { ...params },
      createdAt: new Date().toISOString(),
    };
    const next = upsertTemplate(templates, template);
    setTemplates(next);
    persist("templates", next);
    setTemplateName("");
    setMessage(`حُفظ القالب «${template.name}» شخصيًا على جهازك.`);
  }

  if (state.kind === "loading")
    return (
      <main className="p-6" dir="rtl">
        جارٍ تحميل التقارير…
      </main>
    );
  if (state.kind === "no-session")
    return (
      <main className="p-6" dir="rtl">
        سجّل الدخول أولًا لعرض التقارير.{" "}
        <a className="text-blue-700 underline" href="/login">
          تسجيل الدخول
        </a>
      </main>
    );
  if (state.kind === "forbidden")
    return (
      <main className="p-6" dir="rtl">
        لا صلاحية لعرض التقارير لهذا الدور (reports:view).
      </main>
    );
  if (state.kind === "error")
    return (
      <main className="p-6" dir="rtl">
        {state.message}{" "}
        <button type="button" className="text-blue-700 underline" onClick={() => void load()}>
          إعادة المحاولة
        </button>
      </main>
    );

  const paramField = def?.param;
  const paramKey =
    paramField === "department"
      ? "departmentId"
      : paramField === "course"
        ? "courseId"
        : "studentId";
  const paramOptions =
    paramField === "department"
      ? state.catalog.departments
      : paramField === "course"
        ? state.catalog.courses
        : state.catalog.selfStudentId
          ? [{ id: state.catalog.selfStudentId, label: "غيابي (بياناتي)" }]
          : state.catalog.students;
  const paramLabel =
    paramField === "department" ? "القسم" : paramField === "course" ? "المقرر" : "الطالب";

  return (
    <main className="mx-auto max-w-6xl p-4" dir="rtl">
      <h1 className="text-2xl font-bold print:hidden">التقارير</h1>
      <p className="mt-1 text-sm text-slate-600 print:hidden">
        تقاريرك المسموحة بحسب دورك ونطاق قسمك، من السجلات المعتمدة في خدمة التقارير.
      </p>

      {recent.length > 0 && (
        <section className="mt-4 print:hidden" aria-label="آخر التقارير">
          <h2 className="text-sm font-bold text-slate-600">آخر تقاريرك</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {recent.map((r, i) => (
              <button
                key={`${r.type}-${i}`}
                type="button"
                className="rounded-full bg-slate-100 px-3 py-1 text-sm"
                onClick={() => {
                  choose(r.type, { ...r.params });
                  void generate(r.type, { ...r.params });
                }}
              >
                {state.catalog.reports.find((d) => d.type === r.type)?.title ?? r.type}
              </button>
            ))}
          </div>
        </section>
      )}

      <section
        className="mt-4 grid gap-3 print:hidden sm:grid-cols-2 lg:grid-cols-3"
        aria-label="قائمة التقارير"
      >
        {state.catalog.reports.map((r) => (
          <button
            key={r.type}
            type="button"
            aria-pressed={selected === r.type}
            onClick={() => choose(r.type, params)}
            className={`rounded-xl p-4 text-right shadow-sm ${
              selected === r.type ? "bg-slate-900 text-white" : "bg-white"
            }`}
          >
            <span className="font-bold">{r.title}</span>
            <span
              className={`mt-1 block text-sm ${selected === r.type ? "text-slate-300" : "text-slate-600"}`}
            >
              {r.description}
            </span>
          </button>
        ))}
      </section>

      {def && (
        <section className="mt-6 rounded-xl bg-white p-4 shadow-sm print:hidden">
          <h2 className="font-bold">معايير «{def.title}»</h2>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <label className="text-sm">
              {paramLabel}
              <select
                className={inputClass}
                aria-label={paramLabel}
                value={params[paramKey] ?? ""}
                onChange={(e) => setParams({ ...params, [paramKey]: e.target.value })}
              >
                <option value="">اختر {paramLabel}</option>
                {paramOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
              {paramOptions.length === 0 && (
                <span className="text-amber-700">لا خيارات داخل نطاقك بعد.</span>
              )}
            </label>
            <label className="text-sm">
              حفظ المعايير قالبًا شخصيًا
              <span className="flex gap-2">
                <input
                  className={inputClass}
                  placeholder="اسم القالب (مثال: حضور قسمي)"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                />
                <button
                  type="button"
                  className="shrink-0 rounded-lg bg-slate-100 px-4 py-2 text-sm"
                  onClick={saveTemplate}
                >
                  حفظ قالب
                </button>
              </span>
            </label>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            النطاق كل السجلات المعتمدة — خدمة التقارير لا تدعم نطاق تاريخ بعد. القوالب شخصية على
            جهازك ولا تظهر لغيرك.
          </p>
          {message && <p className="mt-3 text-sm">{message}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={result.kind === "generating" || !params[paramKey]}
              onClick={() => void generate(def.type, params)}
              className="rounded-lg bg-blue-700 px-5 py-2 text-white disabled:opacity-50"
            >
              {result.kind === "generating" ? "جارٍ التوليد…" : "توليد التقرير"}
            </button>
            {state.catalog.canExport && (
              <>
                <button
                  type="button"
                  disabled={exporting || !params[paramKey]}
                  onClick={() => void exportReport("csv")}
                  className="rounded-lg bg-slate-100 px-4 py-2 text-sm disabled:opacity-50"
                >
                  تصدير CSV
                </button>
                <button
                  type="button"
                  disabled={exporting || !params[paramKey]}
                  onClick={() => void exportReport("xlsx")}
                  className="rounded-lg bg-slate-100 px-4 py-2 text-sm disabled:opacity-50"
                >
                  تصدير XLSX
                </button>
              </>
            )}
            {result.kind === "ready" && (
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg bg-slate-100 px-4 py-2 text-sm"
              >
                طباعة
              </button>
            )}
          </div>

          {templates.length > 0 && (
            <div className="mt-5">
              <h3 className="text-sm font-bold text-slate-600">قوالبك المحفوظة</h3>
              <ul className="mt-2 space-y-2">
                {templates.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-2 text-sm">
                    {renamingId === t.id ? (
                      <>
                        <input
                          className="rounded-lg border border-slate-300 px-2 py-1"
                          aria-label="الاسم الجديد"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                        />
                        <button
                          type="button"
                          className="rounded-lg bg-slate-100 px-3 py-1"
                          onClick={() => {
                            if (!renameValue.trim()) return;
                            const next = renameTemplate(templates, t.id, renameValue.trim());
                            setTemplates(next);
                            persist("templates", next);
                            setRenamingId(null);
                          }}
                        >
                          حفظ الاسم
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="rounded-lg bg-slate-100 px-3 py-1 font-medium"
                          onClick={() => {
                            const applied = applyTemplate(t);
                            choose(applied.type, applied.params);
                            setMessage(
                              `طُبّق القالب «${t.name}» — عدّل المعايير قبل التوليد دون تغيير الأصل.`,
                            );
                          }}
                        >
                          {t.name}
                        </button>
                        <span className="text-slate-500">
                          {state.catalog.reports.find((d) => d.type === t.type)?.title ?? t.type}
                        </span>
                        <button
                          type="button"
                          className="text-blue-700 underline"
                          onClick={() => {
                            setRenamingId(t.id);
                            setRenameValue(t.name);
                          }}
                        >
                          إعادة تسمية
                        </button>
                        <button
                          type="button"
                          className="text-red-700 underline"
                          onClick={() => {
                            const next = deleteTemplate(templates, t.id);
                            setTemplates(next);
                            persist("templates", next);
                          }}
                        >
                          حذف
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {result.kind === "generating" && (
        <p className="mt-6 rounded-xl bg-white p-4 text-sm shadow-sm" aria-busy="true">
          جارٍ توليد التقرير من السجلات المعتمدة…
        </p>
      )}
      {result.kind === "error" && (
        <p className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-800">
          {result.message}{" "}
          {def && (
            <button
              type="button"
              className="underline"
              onClick={() => void generate(def.type, params)}
            >
              إعادة المحاولة
            </button>
          )}
        </p>
      )}
      {result.kind === "ready" && (
        <section className="report-print mt-6 rounded-xl bg-white p-5 shadow-sm">
          <header className="border-b-2 border-slate-900 pb-3 text-center">
            <p className="text-lg font-bold">UniAxis — نظام إدارة الجامعة</p>
            <h2 className="mt-1 text-xl font-bold">{result.report.title}</h2>
            <p className="mt-1 text-sm text-slate-600">
              {result.report.scopeLabel} · {result.report.inputsLabel}
            </p>
            <p className="text-sm text-slate-600">
              تاريخ التوليد:{" "}
              {new Date(result.report.generatedAt).toLocaleString("ar", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </p>
          </header>
          {result.report.empty ? (
            <p className="py-8 text-center text-slate-500">
              لا سجلات معتمدة مطابقة لهذه المعايير بعد — النتيجة فارغة وليست خطأ.
            </p>
          ) : (
            <>
              <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                {result.report.summary.map((item) => (
                  <div key={item.label} className="rounded-xl bg-slate-50 p-4">
                    <p className="text-xs text-slate-500">{item.label}</p>
                    <p className="text-xl font-bold">{item.value}</p>
                  </div>
                ))}
              </div>
              {result.report.table && result.report.table.rows.length > 0 && (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-right text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        {result.report.table.columns.map((c) => (
                          <th key={c} className="py-2">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {result.report.table.rows.map((row, i) => (
                        <tr key={i} className="border-b border-slate-100">
                          {row.map((cell, j) => (
                            <td key={j} className="py-2">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
          <footer className="mt-5 border-t border-slate-200 pt-2 text-center text-xs text-slate-500">
            تقرير UniAxis الرسمي — الأرقام من السجلات المعتمدة في خدمة التقارير
          </footer>
        </section>
      )}
    </main>
  );
}

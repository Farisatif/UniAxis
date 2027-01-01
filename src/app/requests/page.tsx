"use client";

/**
 * شاشة الطلبات — مهمة Zeref «الطلبات» (1 يناير 2027).
 * تقديم طالب/دكتور بأنواع ديناميكية الحقول ومرفقات ورقم متابعة،
 * مسودات، متابعة حالات وخط زمني واستكمال المُعاد على نفس المسار،
 * وصندوق معالجة مسؤولين بفلاتر وبحث وعدّادات وقرارات (رفض بتعليل
 * إلزامي، تحويل للمستوى التالي). لا بيانات وهمية؛ غياب الجلسة صريح.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { getSession } from "@/lib/auth/session";
import {
  REQUEST_STATUS_LABELS,
  REQUEST_TYPE_DEFS,
  requestTypeDef,
  type AttachmentMeta,
  type RequestStatus,
} from "@/lib/requests/requestView";

interface TimelineItem {
  id: string;
  label: string;
  statusLabel: string;
  actorName: string;
  note: string | null;
  created_at: string;
}
interface RequestItem {
  id: string;
  tracking_number: string;
  type_code: string;
  typeName: string;
  requesterName: string;
  fields: Record<string, string>;
  attachments: AttachmentMeta[];
  status: RequestStatus;
  current_level: number;
  decision_reason: string | null;
  created_at: string;
  timeline: TimelineItem[];
}
interface Overview {
  isProcessor: boolean;
  inboxCounters: {
    total: number;
    pending: number;
    returned: number;
    approved: number;
    rejected: number;
  };
  myCounters: { total: number; pending: number; drafts: number; returned: number };
  mine: RequestItem[];
  inbox: RequestItem[];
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

async function api<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (res.status === 401) throw Object.assign(new Error("no-session"), { status: 401 });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? "تعذّر تنفيذ الطلب.");
  return (body?.data ?? body) as T;
}

export default function RequestsPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [tab, setTab] = useState<"submit" | "mine" | "inbox">("submit");
  const [typeCode, setTypeCode] = useState(REQUEST_TYPE_DEFS[0].code);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [attachments, setAttachments] = useState<AttachmentMeta[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const session = getSession();
    if (!session) return setState({ kind: "no-session" });
    try {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (statusFilter) params.set("status", statusFilter);
      if (typeFilter) params.set("type", typeFilter);
      const data = await api<Overview>(`/api/requests?${params}`, session.token);
      setState({ kind: "ready", data });
    } catch (error) {
      if ((error as { status?: number }).status === 401) setState({ kind: "no-session" });
      else setState({ kind: "error", message: (error as Error).message });
    }
  }, [q, statusFilter, typeFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const def = useMemo(() => requestTypeDef(typeCode), [typeCode]);

  async function act(fn: (token: string) => Promise<string>) {
    const session = getSession();
    if (!session) return setState({ kind: "no-session" });
    setBusy(true);
    setNotice("");
    try {
      setNotice(await fn(session.token));
      await load();
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const submit = (draft: boolean) =>
    act(async (token) => {
      if (editingId) {
        await api(`/api/requests/${editingId}`, token, {
          method: "PATCH",
          body: JSON.stringify({
            action: draft ? "update" : "resubmit",
            fields,
            attachments,
            draft,
          }),
        });
        setEditingId(null);
        setFields({});
        setAttachments([]);
        setTab("mine");
        return draft ? "حُفظت المسودة." : "استُكمل الطلب وأُعيد تقديمه على نفس رقم المتابعة.";
      }
      const created = await api<{ tracking_number: string }>("/api/requests", token, {
        method: "POST",
        body: JSON.stringify({ type_code: typeCode, fields, attachments, draft }),
      });
      setFields({});
      setAttachments([]);
      setTab("mine");
      return draft
        ? `حُفظت مسودة برقم متابعة ${created.tracking_number}.`
        : `قُدّم الطلب برقم متابعة ${created.tracking_number} ووصل صندوق المعالجة فورًا.`;
    });

  const decide = (item: RequestItem, action: string) =>
    act(async (token) => {
      const reason = reasons[item.id] ?? "";
      if (action === "reject" && !reason.trim()) return "رفض الطلب يتطلب تعليلًا إلزاميًا.";
      await api(`/api/requests/${item.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ action, reason }),
      });
      return `تم تنفيذ القرار على الطلب ${item.tracking_number} وأُشعر صاحبه.`;
    });

  const startEdit = (item: RequestItem) => {
    setEditingId(item.id);
    setTypeCode(item.type_code);
    setFields(item.fields ?? {});
    setAttachments(item.attachments ?? []);
    setTab("submit");
    setNotice(`استكمال الطلب ${item.tracking_number} على نفس المسار.`);
  };

  const renderItem = (item: RequestItem, inbox: boolean) => (
    <article key={item.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <header className="flex flex-wrap items-center gap-2">
        <strong>{item.typeName}</strong>
        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">{item.tracking_number}</span>
        <span className="rounded bg-blue-50 px-2 py-0.5 text-xs text-blue-700">
          {REQUEST_STATUS_LABELS[item.status]}
        </span>
        <span className="text-xs text-slate-500">المستوى {item.current_level}</span>
        {inbox && <span className="text-xs text-slate-500">من: {item.requesterName}</span>}
      </header>
      <dl className="mt-2 grid gap-1 text-sm text-slate-700">
        {(requestTypeDef(item.type_code)?.fields ?? []).map((field) =>
          item.fields?.[field.key] ? (
            <div key={field.key}>
              <dt className="inline font-medium">{field.label}: </dt>
              <dd className="inline">{item.fields[field.key]}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {item.attachments?.length > 0 && (
        <p className="mt-2 text-xs text-slate-500">
          المرفقات: {item.attachments.map((a) => a.name).join("، ")}
        </p>
      )}
      {item.decision_reason && (
        <p className="mt-2 text-sm text-amber-700">تعليل/ملاحظة القرار: {item.decision_reason}</p>
      )}
      <ol className="mt-3 space-y-1 border-r-2 border-slate-200 pr-3 text-xs text-slate-600">
        {item.timeline.map((event) => (
          <li key={event.id}>
            {event.label} — {event.actorName} — {new Date(event.created_at).toLocaleString("ar-YE")}
            {event.note ? ` — ${event.note}` : ""}
          </li>
        ))}
      </ol>
      {!inbox && ["draft", "returned"].includes(item.status) && (
        <button className={`${btnClass} mt-3`} disabled={busy} onClick={() => startEdit(item)}>
          {item.status === "draft" ? "إكمال المسودة" : "استكمال الطلب"}
        </button>
      )}
      {!inbox && item.status === "under_review" && (
        <button
          className={`${ghostClass} mt-3`}
          disabled={busy}
          onClick={() =>
            act(async (token) => {
              await api(`/api/requests/${item.id}`, token, {
                method: "PATCH",
                body: JSON.stringify({ action: "withdraw" }),
              });
              return `سُحب الطلب ${item.tracking_number}.`;
            })
          }
        >
          سحب الطلب
        </button>
      )}
      {inbox && item.status === "under_review" && (
        <div className="mt-3 space-y-2">
          <input
            className={inputClass}
            placeholder="تعليل القرار (إلزامي عند الرفض أو الإعادة)"
            value={reasons[item.id] ?? ""}
            onChange={(e) => setReasons({ ...reasons, [item.id]: e.target.value })}
          />
          <div className="flex flex-wrap gap-2">
            <button className={btnClass} disabled={busy} onClick={() => decide(item, "approve")}>
              قبول
            </button>
            <button className={ghostClass} disabled={busy} onClick={() => decide(item, "reject")}>
              رفض بتعليل
            </button>
            <button className={ghostClass} disabled={busy} onClick={() => decide(item, "return")}>
              إعادة للاستكمال
            </button>
            <button className={ghostClass} disabled={busy} onClick={() => decide(item, "escalate")}>
              تحويل للمستوى التالي
            </button>
          </div>
        </div>
      )}
    </article>
  );

  return (
    <main dir="rtl" className="mx-auto max-w-5xl p-4">
      <h1 className="text-2xl font-bold">الطلبات</h1>
      <p className="mt-1 text-sm text-slate-600">
        إعذار غياب وتأجيل ومراجعة وشهادات — تقديم ومتابعة ومعالجة برقم متابعة وخط زمني.
      </p>
      {notice && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{notice}</p>}
      {state.kind === "loading" && <p className="mt-6">جارٍ التحميل…</p>}
      {state.kind === "no-session" && (
        <p className="mt-6 rounded-lg bg-slate-100 p-4">سجّل الدخول أولًا لعرض الطلبات.</p>
      )}
      {state.kind === "error" && (
        <p className="mt-6 rounded-lg bg-red-50 p-4 text-red-700">{state.message}</p>
      )}
      {state.kind === "ready" && (
        <>
          <nav className="mt-4 flex flex-wrap gap-2">
            <button
              className={tab === "submit" ? btnClass : ghostClass}
              onClick={() => setTab("submit")}
            >
              تقديم طلب
            </button>
            <button
              className={tab === "mine" ? btnClass : ghostClass}
              onClick={() => setTab("mine")}
            >
              طلباتي ({state.data.myCounters.total}) — مسودات {state.data.myCounters.drafts}
            </button>
            {state.data.isProcessor && (
              <button
                className={tab === "inbox" ? btnClass : ghostClass}
                onClick={() => setTab("inbox")}
              >
                صندوق المعالجة ({state.data.inboxCounters.pending} قيد المعالجة)
              </button>
            )}
          </nav>

          {tab === "submit" && def && (
            <section className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
              <label className="block text-sm font-medium">
                نوع الطلب
                <select
                  className={inputClass}
                  value={typeCode}
                  disabled={Boolean(editingId)}
                  onChange={(e) => {
                    setTypeCode(e.target.value);
                    setFields({});
                  }}
                >
                  {REQUEST_TYPE_DEFS.map((type) => (
                    <option key={type.code} value={type.code}>
                      {type.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-slate-500">{def.description}</p>
              {def.fields.map((field) => (
                <label key={field.key} className="block text-sm font-medium">
                  {field.label}
                  {field.required ? " *" : ""}
                  {field.kind === "textarea" ? (
                    <textarea
                      className={inputClass}
                      value={fields[field.key] ?? ""}
                      onChange={(e) => setFields({ ...fields, [field.key]: e.target.value })}
                    />
                  ) : (
                    <input
                      className={inputClass}
                      type={field.kind === "date" ? "date" : "text"}
                      value={fields[field.key] ?? ""}
                      onChange={(e) => setFields({ ...fields, [field.key]: e.target.value })}
                    />
                  )}
                </label>
              ))}
              <label className="block text-sm font-medium">
                المرفقات {def.attachmentRequired ? "(إلزامية)" : "(اختيارية)"} — PDF أو صورة حتى 5MB
                <input
                  className={inputClass}
                  type="file"
                  multiple
                  accept="application/pdf,image/png,image/jpeg"
                  onChange={(e) =>
                    setAttachments(
                      [...(e.target.files ?? [])].map((file) => ({
                        name: file.name,
                        mimeType: file.type,
                        sizeBytes: file.size,
                      })),
                    )
                  }
                />
              </label>
              {attachments.length > 0 && (
                <p className="text-xs text-slate-500">
                  المرفقة: {attachments.map((a) => a.name).join("، ")}
                </p>
              )}
              <div className="flex gap-2">
                <button className={btnClass} disabled={busy} onClick={() => submit(false)}>
                  {editingId ? "إعادة التقديم" : "تقديم الطلب"}
                </button>
                <button className={ghostClass} disabled={busy} onClick={() => submit(true)}>
                  حفظ مسودة
                </button>
              </div>
            </section>
          )}

          {tab !== "submit" && (
            <section className="mt-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                <input
                  className={`${inputClass} max-w-xs`}
                  placeholder="بحث برقم المتابعة أو الاسم أو المحتوى"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
                <select
                  className="rounded-lg border border-slate-300 px-2 text-sm"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="">كل الحالات</option>
                  {Object.entries(REQUEST_STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  className="rounded-lg border border-slate-300 px-2 text-sm"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                >
                  <option value="">كل الأنواع</option>
                  {REQUEST_TYPE_DEFS.map((type) => (
                    <option key={type.code} value={type.code}>
                      {type.name}
                    </option>
                  ))}
                </select>
              </div>
              {tab === "inbox" && (
                <p className="text-sm text-slate-600">
                  العدّادات: الكل {state.data.inboxCounters.total}، قيد المعالجة{" "}
                  {state.data.inboxCounters.pending}، مُعادة {state.data.inboxCounters.returned}،
                  مقبولة {state.data.inboxCounters.approved}، مرفوضة{" "}
                  {state.data.inboxCounters.rejected}
                </p>
              )}
              {(tab === "mine" ? state.data.mine : state.data.inbox).length === 0 ? (
                <p className="rounded-lg bg-slate-100 p-4 text-sm">لا طلبات هنا بعد.</p>
              ) : (
                (tab === "mine" ? state.data.mine : state.data.inbox).map((item) =>
                  renderItem(item, tab === "inbox"),
                )
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}

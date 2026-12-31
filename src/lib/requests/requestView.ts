/**
 * واجهة الطلبات — مهمة Zeref «الطلبات» (1 يناير 2027).
 * أنواع معتمدة بنص المهمة: إعذار غياب، تأجيل، مراجعة، شهادات/إفادة.
 * لا تعديل على أنواع خدمة التقديم القائمة (requestService.mjs) ولا على
 * تسلسل المعالجة الخادمي؛ هذه الطبقة تعرّف حقول كل نوع ديناميكيًا
 * وقواعد القرار (الرفض بتعليل إلزامي) والخط الزمني والعدّادات.
 */
export type RequestStatus =
  "draft" | "under_review" | "returned" | "approved" | "rejected" | "withdrawn";

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  draft: "مسودة",
  under_review: "قيد المعالجة",
  returned: "مُعاد للاستكمال",
  approved: "مقبول",
  rejected: "مرفوض",
  withdrawn: "مسحوب",
};

export interface RequestFieldDef {
  key: string;
  label: string;
  kind: "text" | "textarea" | "date";
  required: boolean;
}

export interface RequestTypeDef {
  code: string;
  name: string;
  description: string;
  fields: readonly RequestFieldDef[];
  attachmentRequired: boolean;
}

export const REQUEST_TYPE_DEFS: readonly RequestTypeDef[] = [
  {
    code: "absence_excuse",
    name: "إعذار غياب",
    description: "عذر عن غياب محاضرة أو يوم دراسي بمرفق مؤيد.",
    fields: [
      { key: "absence_date", label: "تاريخ الغياب", kind: "date", required: true },
      { key: "course", label: "المقرر/المحاضرة", kind: "text", required: true },
      { key: "reason", label: "سبب الغياب", kind: "textarea", required: true },
      { key: "notes", label: "ملاحظات", kind: "textarea", required: false },
    ],
    attachmentRequired: true,
  },
  {
    code: "deferral",
    name: "تأجيل",
    description: "تأجيل فصل دراسي أو مقرر لسبب موثق.",
    fields: [
      { key: "semester", label: "الفصل الدراسي", kind: "text", required: true },
      { key: "reason", label: "سبب التأجيل", kind: "textarea", required: true },
      { key: "notes", label: "ملاحظات", kind: "textarea", required: false },
    ],
    attachmentRequired: true,
  },
  {
    code: "review",
    name: "مراجعة",
    description: "مراجعة درجة أو نتيجة مقرر.",
    fields: [
      { key: "course", label: "المقرر", kind: "text", required: true },
      { key: "exam", label: "الاختبار/الفترة", kind: "text", required: true },
      { key: "reason", label: "سبب طلب المراجعة", kind: "textarea", required: true },
      { key: "notes", label: "ملاحظات", kind: "textarea", required: false },
    ],
    attachmentRequired: false,
  },
  {
    code: "certificate",
    name: "شهادة/إفادة",
    description: "إفادة رسمية بحالة الطالب أو الدكتور من القسم.",
    fields: [
      { key: "purpose", label: "الغرض من الإفادة", kind: "textarea", required: true },
      { key: "addressee", label: "الجهة الموجهة إليها", kind: "text", required: false },
      { key: "notes", label: "ملاحظات", kind: "textarea", required: false },
    ],
    attachmentRequired: false,
  },
];

export const requestTypeDef = (code: string): RequestTypeDef | null =>
  REQUEST_TYPE_DEFS.find((t) => t.code === code) ?? null;

export interface AttachmentMeta {
  name: string;
  mimeType: string;
  sizeBytes: number;
  storageKey?: string | null;
}

const ALLOWED_MIME = ["application/pdf", "image/png", "image/jpeg"];
const MAX_ATTACHMENTS = 5;
const MAX_SIZE = 5 * 1024 * 1024;

export function validateAttachments(
  def: RequestTypeDef,
  attachments: readonly AttachmentMeta[] | undefined,
  submitting: boolean,
): string | null {
  const list = attachments ?? [];
  if (submitting && def.attachmentRequired && list.length === 0)
    return `طلب «${def.name}» يتطلب مرفقًا واحدًا على الأقل.`;
  if (list.length > MAX_ATTACHMENTS) return `الحد الأقصى للمرفقات ${MAX_ATTACHMENTS}.`;
  for (const file of list) {
    if (!file?.name || !file?.mimeType || typeof file?.sizeBytes !== "number")
      return "بيانات مرفق ناقصة (الاسم/النوع/الحجم).";
    if (!ALLOWED_MIME.includes(file.mimeType)) return `نوع المرفق «${file.name}» غير مسموح.`;
    if (file.sizeBytes <= 0 || file.sizeBytes > MAX_SIZE)
      return `حجم المرفق «${file.name}» يتجاوز الحد المسموح.`;
  }
  return null;
}

/** تحقق التقديم: حقول النوع الدقيقة فقط، الإلزامي منها عند الإرسال. */
export function validateRequestFields(
  typeCode: string,
  fields: Record<string, unknown> | undefined,
  attachments: readonly AttachmentMeta[] | undefined,
  submitting: boolean,
): { error: string | null; cleanFields: Record<string, string> } {
  const def = requestTypeDef(typeCode);
  if (!def) return { error: "نوع الطلب غير معتمد.", cleanFields: {} };
  const cleanFields: Record<string, string> = {};
  for (const field of def.fields) {
    const value = fields?.[field.key];
    const text = value === undefined || value === null ? "" : String(value).trim();
    if (submitting && field.required && !text)
      return { error: `الحقل الإلزامي «${field.label}» مطلوب لطلب «${def.name}».`, cleanFields };
    if (text) cleanFields[field.key] = text;
  }
  const attachmentError = validateAttachments(def, attachments, submitting);
  if (attachmentError) return { error: attachmentError, cleanFields };
  return { error: null, cleanFields };
}

export type DecisionAction = "approve" | "reject" | "return" | "escalate";

/** الرفض بلا تعليل مستحيل — يُفرض هنا وخادميًا وفي قاعدة البيانات. */
export function validateDecision(action: string, reason: string | null | undefined): string | null {
  if (!["approve", "reject", "return", "escalate"].includes(action))
    return "إجراء القرار غير معروف.";
  if (action === "reject" && !String(reason ?? "").trim()) return "رفض الطلب يتطلب تعليلًا إلزاميًا.";
  if (action === "return" && !String(reason ?? "").trim())
    return "إعادة الطلب للاستكمال تتطلب توضيح المطلوب استكماله.";
  return null;
}

export interface RequestRow {
  id: string;
  tracking_number: string;
  requester_id: string;
  department_id: string | null;
  type_code: string;
  fields: Record<string, string>;
  attachments: AttachmentMeta[];
  status: RequestStatus;
  current_level: number;
  decision_reason: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RequestEventRow {
  id: string;
  request_id: string;
  event: string;
  status: string;
  actor_id: string | null;
  note: string | null;
  created_at: string;
}

export const EVENT_LABELS: Record<string, string> = {
  draft_saved: "حُفظت مسودة",
  submitted: "قُدّم الطلب",
  resubmitted: "استُكمل وأُعيد التقديم",
  approved: "قُبل الطلب",
  rejected: "رُفض الطلب",
  returned: "أُعيد للاستكمال",
  escalated: "حُوّل للمستوى التالي",
  withdrawn: "سُحب الطلب",
};

/** خط زمني بقرارات وتواريخ وفاعلين، مرتب تصاعديًا. */
export function buildTimeline(
  events: readonly RequestEventRow[],
  actorNames: ReadonlyMap<string, string>,
) {
  return [...events]
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((event) => ({
      ...event,
      label: EVENT_LABELS[event.event] ?? event.event,
      statusLabel: REQUEST_STATUS_LABELS[event.status as RequestStatus] ?? event.status,
      actorName: event.actor_id ? (actorNames.get(event.actor_id) ?? event.actor_id) : "النظام",
    }));
}

export function requestCounters(rows: readonly RequestRow[]) {
  const byStatus: Record<string, number> = {};
  const byType: Record<string, number> = {};
  for (const row of rows) {
    byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
    byType[row.type_code] = (byType[row.type_code] ?? 0) + 1;
  }
  return {
    total: rows.length,
    pending: byStatus.under_review ?? 0,
    returned: byStatus.returned ?? 0,
    drafts: byStatus.draft ?? 0,
    approved: byStatus.approved ?? 0,
    rejected: byStatus.rejected ?? 0,
    byStatus,
    byType,
  };
}

export function filterRequests(
  rows: readonly RequestRow[],
  filters: { q?: string; status?: string; type?: string },
  requesterNames: ReadonlyMap<string, string>,
): RequestRow[] {
  const q = (filters.q ?? "").trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.status && row.status !== filters.status) return false;
    if (filters.type && row.type_code !== filters.type) return false;
    if (!q) return true;
    const haystack = [
      row.tracking_number,
      requestTypeDef(row.type_code)?.name ?? row.type_code,
      requesterNames.get(row.requester_id) ?? "",
      ...Object.values(row.fields ?? {}),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

export const PROCESSOR_ROLES = ["admin", "head", "supervisor", "secretary"] as const;
export const isProcessor = (roleNames: readonly string[]): boolean =>
  roleNames.some((role) => (PROCESSOR_ROLES as readonly string[]).includes(role));

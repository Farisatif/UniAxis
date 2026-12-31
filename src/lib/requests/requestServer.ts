/**
 * خادم واجهة الطلبات — مهمة Zeref «الطلبات» (1 يناير 2027).
 * المالك (طالب/دكتور) يرى طلباته فقط؛ المعالجون (مشرف/رئيس قسم/
 * سكرتارية/مدير) يرون صندوق قسمهم بعزل أقسام، والمدير عالميًا.
 * التقديم يصل صندوق المسؤول فورًا (نفس الجدول)، الرفض بتعليل
 * إلزامي خادميًا وقيد قاعدة بيانات، الاستكمال بعد الإعادة على نفس
 * المسار ورقم المتابعة، إشعارات داخلية عند التقديم والقرار.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActorScope } from "@/lib/api/departmentIsolation";
import { badRequest, forbidden, notFound } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  buildTimeline,
  filterRequests,
  isProcessor,
  requestCounters,
  requestTypeDef,
  validateDecision,
  validateRequestFields,
  type AttachmentMeta,
  type RequestEventRow,
  type RequestRow,
} from "./requestView";

export interface RequestsData {
  requests: RequestRow[];
  events: RequestEventRow[];
  names: Map<string, string>;
}

const MIGRATION_HINT =
  "جدول الطلبات غير موجود حيًا بعد؛ شغّل supabase/26_requests.sql في Supabase الفريق.";

export async function loadRequestsData(
  client: SupabaseClient = getAdminClient(),
): Promise<RequestsData> {
  const [requests, events, users] = await Promise.all([
    client.from("requests").select("*").order("created_at", { ascending: false }),
    client.from("request_events").select("*").order("created_at", { ascending: true }),
    client.from("users").select("id,full_name,email"),
  ]);
  if (requests.error) throw badRequest(MIGRATION_HINT);
  if (events.error) throw badRequest(MIGRATION_HINT);
  const names = new Map<string, string>();
  for (const user of (users.data ?? []) as Record<string, unknown>[]) {
    if (typeof user.id === "string")
      names.set(user.id, String(user.full_name ?? user.email ?? user.id));
  }
  return {
    requests: (requests.data ?? []) as RequestRow[],
    events: (events.data ?? []) as RequestEventRow[],
    names,
  };
}

export function visibleRequests(data: RequestsData, scope: ActorScope): RequestRow[] {
  const processor = isProcessor(scope.roleNames);
  return data.requests.filter((row) => {
    if (row.requester_id === scope.userId) return true;
    if (!processor) return false;
    if (scope.global) return row.status !== "draft";
    return (
      row.status !== "draft" &&
      row.department_id !== null &&
      scope.departmentIds.includes(row.department_id)
    );
  });
}

export function requestsOverview(
  data: RequestsData,
  scope: ActorScope,
  filters: { q?: string; status?: string; type?: string },
) {
  const visible = visibleRequests(data, scope);
  const mine = visible.filter((row) => row.requester_id === scope.userId);
  const inbox = isProcessor(scope.roleNames)
    ? visible.filter((row) => row.requester_id !== scope.userId)
    : [];
  const decorate = (rows: RequestRow[]) =>
    filterRequests(rows, filters, data.names).map((row) => ({
      ...row,
      typeName: requestTypeDef(row.type_code)?.name ?? row.type_code,
      requesterName: data.names.get(row.requester_id) ?? row.requester_id,
      timeline: buildTimeline(
        data.events.filter((event) => event.request_id === row.id),
        data.names,
      ),
    }));
  return {
    roles: scope.roleNames,
    isProcessor: isProcessor(scope.roleNames),
    counters: requestCounters(inbox.length ? inbox : mine),
    inboxCounters: requestCounters(inbox),
    myCounters: requestCounters(mine),
    mine: decorate(mine),
    inbox: decorate(inbox),
  };
}

async function recordEvent(
  client: SupabaseClient,
  requestId: string,
  event: string,
  status: string,
  actorId: string,
  note?: string | null,
) {
  await client.from("request_events").insert({
    request_id: requestId,
    event,
    status,
    actor_id: actorId,
    note: note?.trim() ? note.trim() : null,
  });
}

async function notify(
  client: SupabaseClient,
  recipientId: string,
  type: string,
  title: string,
  body: string,
): Promise<boolean> {
  try {
    const { error } = await client.from("notifications").insert({
      recipient_id: recipientId,
      type,
      title,
      body,
      created_at: new Date().toISOString(),
    });
    return !error;
  } catch {
    return false;
  }
}

export interface SubmitInput {
  type_code?: string;
  fields?: Record<string, unknown>;
  attachments?: AttachmentMeta[];
  draft?: boolean;
}

export async function createRequest(client: SupabaseClient, scope: ActorScope, input: SubmitInput) {
  const submitting = !input.draft;
  const { error, cleanFields } = validateRequestFields(
    input.type_code ?? "",
    input.fields,
    input.attachments,
    submitting,
  );
  if (error) throw badRequest(error);
  const now = new Date().toISOString();
  const tracking = `UA-${new Date().getUTCFullYear()}-${crypto
    .randomUUID()
    .replace(/-/g, "")
    .slice(0, 8)
    .toUpperCase()}`;
  const row = {
    tracking_number: tracking,
    requester_id: scope.userId,
    department_id: scope.departmentIds[0] ?? null,
    type_code: input.type_code,
    fields: cleanFields,
    attachments: input.attachments ?? [],
    status: submitting ? "under_review" : "draft",
    current_level: 1,
    submitted_at: submitting ? now : null,
    created_at: now,
    updated_at: now,
  };
  const { data, error: insertError } = await client
    .from("requests")
    .insert(row)
    .select("*")
    .single();
  if (insertError) throw badRequest(MIGRATION_HINT);
  const created = data as RequestRow;
  await recordEvent(
    client,
    created.id,
    submitting ? "submitted" : "draft_saved",
    created.status,
    scope.userId,
  );
  return created;
}

export interface PatchInput {
  action?: string;
  fields?: Record<string, unknown>;
  attachments?: AttachmentMeta[];
  reason?: string | null;
  draft?: boolean;
}

export async function patchRequest(
  client: SupabaseClient,
  data: RequestsData,
  scope: ActorScope,
  id: string,
  input: PatchInput,
) {
  const row = visibleRequests(data, scope).find((r) => r.id === id);
  if (!row) throw notFound("الطلب غير موجود.");
  const now = new Date().toISOString();

  // استكمال/تعديل المالك: مسودة أو مُعاد — نفس المسار ورقم المتابعة.
  if (input.action === "update" || input.action === "resubmit") {
    if (row.requester_id !== scope.userId) throw forbidden("تعديل الطلب لمالكه فقط.");
    if (!["draft", "returned"].includes(row.status))
      throw badRequest("لا يُعدَّل طلب قيد المعالجة أو محسوم.");
    const submitting = input.action === "resubmit" || !input.draft;
    const { error, cleanFields } = validateRequestFields(
      row.type_code,
      input.fields ?? row.fields,
      input.attachments ?? row.attachments,
      submitting,
    );
    if (error) throw badRequest(error);
    const patch = {
      fields: cleanFields,
      attachments: input.attachments ?? row.attachments,
      status: submitting ? "under_review" : "draft",
      decision_reason: submitting ? null : row.decision_reason,
      submitted_at: submitting ? now : row.submitted_at,
      updated_at: now,
    };
    const { data: updated, error: updateError } = await client
      .from("requests")
      .update(patch)
      .eq("id", id)
      .select("*")
      .single();
    if (updateError) throw badRequest(updateError.message);
    await recordEvent(
      client,
      id,
      submitting ? (row.status === "returned" ? "resubmitted" : "submitted") : "draft_saved",
      patch.status,
      scope.userId,
    );
    return { request: updated as RequestRow, notified: false };
  }

  if (input.action === "withdraw") {
    if (row.requester_id !== scope.userId) throw forbidden("سحب الطلب لمالكه فقط.");
    if (row.status !== "under_review") throw badRequest("لا يُسحب إلا طلب قيد المعالجة.");
    const { data: updated, error: updateError } = await client
      .from("requests")
      .update({ status: "withdrawn", updated_at: now })
      .eq("id", id)
      .select("*")
      .single();
    if (updateError) throw badRequest(updateError.message);
    await recordEvent(client, id, "withdrawn", "withdrawn", scope.userId, input.reason);
    return { request: updated as RequestRow, notified: false };
  }

  // قرارات المعالجين.
  if (!isProcessor(scope.roleNames)) throw forbidden("القرارات لمسؤولي المعالجة فقط.");
  if (row.requester_id === scope.userId) throw forbidden("لا يبتّ صاحب الطلب في طلبه.");
  if (row.status !== "under_review") throw badRequest("الطلب ليس قيد المعالجة.");
  const decisionError = validateDecision(input.action ?? "", input.reason);
  if (decisionError) throw badRequest(decisionError);

  const action = input.action as string;
  const patch: Record<string, unknown> = { updated_at: now };
  let event = "";
  if (action === "approve") {
    patch.status = "approved";
    patch.decision_reason = input.reason?.trim() || null;
    event = "approved";
  } else if (action === "reject") {
    patch.status = "rejected";
    patch.decision_reason = String(input.reason).trim();
    event = "rejected";
  } else if (action === "return") {
    patch.status = "returned";
    patch.decision_reason = String(input.reason).trim();
    event = "returned";
  } else {
    patch.current_level = row.current_level + 1;
    patch.decision_reason = input.reason?.trim() || row.decision_reason;
    event = "escalated";
  }
  const { data: updated, error: updateError } = await client
    .from("requests")
    .update(patch)
    .eq("id", id)
    .select("*")
    .single();
  if (updateError) throw badRequest(updateError.message);
  await recordEvent(
    client,
    id,
    event,
    String(patch.status ?? row.status),
    scope.userId,
    input.reason,
  );
  const titles: Record<string, string> = {
    approved: "قُبل طلبك",
    rejected: "رُفض طلبك",
    returned: "أُعيد طلبك للاستكمال",
    escalated: "حُوّل طلبك للمستوى التالي",
  };
  const notified = await notify(
    client,
    row.requester_id,
    `request_${event}`,
    titles[event] ?? "تحديث على طلبك",
    `طلبك ${row.tracking_number} (${requestTypeDef(row.type_code)?.name ?? row.type_code}).` +
      (input.reason?.trim() ? ` السبب: ${input.reason.trim()}` : ""),
  );
  return { request: updated as RequestRow, notified };
}

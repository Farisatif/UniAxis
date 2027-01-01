/**
 * تدقيق الكتابات الناجحة على الموارد — مهمة «القاعات والمعامل»
 * (30 ديسمبر 2026).
 *
 * مورد يفعّل auditWrites في تعريفه (resources.ts) تُسجَّل كتاباته
 * الناجحة في audit_logs القائم: actor_id/action/entity_type/
 * entity_id/occurred_at/result=success — الأعمدة نفسها المستعملة في
 * departmentIsolationAudit.ts، والفعل بصيغة `<path>.created|updated|
 * deleted` (rooms.created مثلًا). الكتابة أفضل جهد: فشلها لا يغير
 * نتيجة العملية الناجحة ولا يحوّلها إلى خطأ، لكنه يُبتلع عند
 * المستدعي في resourceHandlers.ts فقط.
 * entity_id وactor_id عمودا معرّف: لا يُرسلان إلا بصيغة UUID وإلا
 * null حتى لا يفشل إدخال التدقيق كله بسبب معرّف نصي/تجريبي.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminClient } from "@/lib/supabase/admin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ResourceWriteAction = "created" | "updated" | "deleted";

export interface ResourceWriteEvent {
  /** معرّف المنفّذ من جلسة المصادقة. */
  actorId: string;
  /** مقطع مسار المورد (rooms مثلًا) — منه الفعل ونوع الكيان. */
  resource: string;
  action: ResourceWriteAction;
  recordId: string;
  at: string;
}

export type ResourceWriteAuditSink = (event: ResourceWriteEvent) => Promise<void>;

/** مصرف تدقيق الكتابات الحي فوق عميل service_role الخادمي. */
export function createResourceWriteAuditSink(
  client: () => SupabaseClient = getAdminClient,
): ResourceWriteAuditSink {
  return async (event) => {
    const { error } = await client()
      .from("audit_logs")
      .insert({
        actor_id: UUID_RE.test(event.actorId) ? event.actorId : null,
        action: `${event.resource}.${event.action}`,
        entity_type: event.resource,
        entity_id: UUID_RE.test(event.recordId) ? event.recordId : null,
        occurred_at: event.at,
        result: "success",
      });
    if (error) throw error;
  };
}

/** المصرف الافتراضي لمسارات الموارد الحية. */
export const resourceWriteAuditSink: ResourceWriteAuditSink = createResourceWriteAuditSink();

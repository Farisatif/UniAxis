/**
 * تسجيل محاولات الوصول العابرة وتنبيه مدير النظام عند تكرارها —
 * مهمة «منع الوصول بين الأقسام» (26 ديسمبر 2026).
 *
 * كل رفض عزل يُكتب في audit_logs القائم (actor_id/action/
 * entity_type/entity_id/occurred_at/result=failure — أعمدة الجدول
 * كما في supabase/01_test_data_insert.sql)، وعند بلوغ عتبة
 * التكرار يُنشأ إشعار notifications لكل مدير نظام (recipient_id/
 * type/title/body/created_at من المصدر نفسه). الكتابة أفضل جهد:
 * فشلها لا يغير الرفض الموحد ولا يفتح الوصول، لكنه يُبتلع هنا
 * فقط — الحارس نفسه يبقى رافضًا مغلقًا.
 * entity_id عمود معرّف: لا يُرسل إلا بصيغة UUID وإلا null حتى لا
 * يفشل إدخال التدقيق كله بسبب معرّف تجريبي/نصي.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  createIsolationGuard,
  type IsolationAuditSink,
  type IsolationDenialEvent,
  type IsolationGuard,
} from "./departmentIsolation";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = Record<string, unknown>;

async function adminUserIds(client: SupabaseClient): Promise<string[]> {
  const roles = await client.from("roles").select("id").eq("name", "admin");
  if (roles.error) throw roles.error;
  const roleIds = ((roles.data ?? []) as Row[])
    .map((row) => row.id)
    .filter((value): value is string => typeof value === "string");
  if (roleIds.length === 0) return [];
  const links = await client.from("user_roles").select("user_id").in("role_id", roleIds);
  if (links.error) throw links.error;
  return [
    ...new Set(
      ((links.data ?? []) as Row[])
        .map((row) => row.user_id)
        .filter((value): value is string => typeof value === "string"),
    ),
  ];
}

/** مصرف التدقيق الحي فوق عميل service_role الخادمي. */
export function createIsolationAuditSink(
  client: () => SupabaseClient = getAdminClient,
): IsolationAuditSink {
  return async (event: IsolationDenialEvent) => {
    const supabase = client();
    const audit = await supabase.from("audit_logs").insert({
      actor_id: UUID_RE.test(event.userId) ? event.userId : null,
      action: `cross_department_${event.operation}_denied`,
      entity_type: event.resource,
      entity_id: event.recordId && UUID_RE.test(event.recordId) ? event.recordId : null,
      occurred_at: event.at,
      result: "failure",
    });
    if (audit.error) throw audit.error;

    if (!event.alertAdmin) return;
    const admins = await adminUserIds(supabase);
    if (admins.length === 0) return;
    const notifications = await supabase.from("notifications").insert(
      admins.map((recipientId) => ({
        recipient_id: recipientId,
        type: "cross_department_access_alert",
        title: "محاولات وصول متكررة إلى بيانات قسم آخر",
        body:
          `رُفضت ${event.repeatCount} محاولات وصول عابرة للأقسام ` +
          `من المستخدم ${event.userId} (آخرها: ${event.operation} على ${event.resource}). ` +
          "التفاصيل في سجل التدقيق audit_logs.",
        created_at: event.at,
      })),
    );
    if (notifications.error) throw notifications.error;
  };
}

/** الحارس الافتراضي لمسارات الموارد الحية بمصرف التدقيق الحي. */
export const departmentIsolationGuard: IsolationGuard = createIsolationGuard({
  audit: createIsolationAuditSink(),
});

/** حدث كتابة ناجحة على مورد مدقّق (إنشاء/تعديل/حذف جدول محاضرة). */
export interface WriteAuditEvent {
  userId: string;
  resource: string;
  operation: "create" | "edit" | "delete";
  recordId: string;
  at: string;
}

export type WriteAuditSink = (event: WriteAuditEvent) => Promise<void>;

/**
 * تدقيق كتابات الموارد المدقّقة في audit_logs القائم (مهمة
 * «الجداول» 29 ديسمبر 2026). أفضل جهد كتدقيق العزل: فشل الكتابة
 * لا يلغي العملية الناجحة أصلًا ولا يفتح وصولًا.
 */
export function createWriteAuditSink(
  client: () => SupabaseClient = getAdminClient,
): WriteAuditSink {
  return async (event) => {
    const audit = await client()
      .from("audit_logs")
      .insert({
        actor_id: UUID_RE.test(event.userId) ? event.userId : null,
        action: `${event.resource}.${event.operation === "edit" ? "updated" : event.operation === "create" ? "created" : "deleted"}`,
        entity_type: event.resource,
        entity_id: UUID_RE.test(event.recordId) ? event.recordId : null,
        occurred_at: event.at,
        result: "success",
      });
    if (audit.error) throw audit.error;
  };
}

export const writeAuditSink: WriteAuditSink = createWriteAuditSink();

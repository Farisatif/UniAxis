import crypto from "crypto";
import { getAdminClient } from "@/lib/supabase/admin";
import { internalError } from "@/lib/errors/app-error";
import {
  createSessionService,
  DEFAULT_SESSION_SETTINGS,
  SessionStoreConflictError,
  type DbSessionRecord,
  type SessionAuditEvent,
  type SessionService,
  type SessionSettings,
  type SessionStatus,
  type SessionStorePort,
} from "./sessionService";

/**
 * ربط خدمة الجلسات بـSupabase: مخزن user_sessions، وقراءة مدد الجلسة
 * من system_settings، وكتابة أحداث التدقيق في audit_logs، وقراءة حالة
 * الحساب — كلها بعميل service_role الخادمي (admin.ts)، فشل مغلق عند
 * أي خطأ قاعدة بيانات (500 INTERNAL_ERROR دون تسريب تفاصيل).
 *
 * مفاتيح المدد (قرار المدير 19 ديسمبر 2026): مفتاح واحد للمدة القصوى
 * auth.session_validity_minutes=60 (حُذف المزدوج auth.session_ttl_seconds
 * بسكربت 09)، ومفتاح الخمول auth.session_idle_minutes=30.
 */

interface SessionRow {
  id: string;
  user_id: string;
  issued_at: string;
  expires_at: string;
  absolute_expires_at: string | null;
  idle_timeout_minutes: number | null;
  last_activity_at: string | null;
  status: string | null;
  revoked_at: string | null;
  token_hash: string | null;
  device_summary: string | null;
  login_idempotency_key: string | null;
  renewals_in_window: number | null;
  renewal_window_started_at: string | null;
}

const SESSION_COLUMNS =
  "id, user_id, issued_at, expires_at, absolute_expires_at, idle_timeout_minutes, last_activity_at, status, revoked_at, token_hash, device_summary, login_idempotency_key, renewals_in_window, renewal_window_started_at";

function toRecord(row: SessionRow): DbSessionRecord {
  const status: SessionStatus =
    row.status === "expired" || row.status === "revoked" ? row.status : "active";
  return {
    id: row.id,
    userId: row.user_id,
    issuedAt: row.issued_at,
    expiresAt: row.expires_at,
    absoluteExpiresAt: row.absolute_expires_at ?? row.expires_at,
    idleTimeoutMinutes: row.idle_timeout_minutes ?? DEFAULT_SESSION_SETTINGS.idleMinutes,
    lastActivityAt: row.last_activity_at ?? row.issued_at,
    status,
    revokedAt: row.revoked_at,
    tokenHash: row.token_hash ?? "",
    deviceSummary: row.device_summary,
    loginIdempotencyKey: row.login_idempotency_key,
    renewalsInWindow: row.renewals_in_window ?? 0,
    renewalWindowStartedAt: row.renewal_window_started_at,
  };
}

function toRow(record: DbSessionRecord): Record<string, unknown> {
  return {
    id: record.id,
    user_id: record.userId,
    issued_at: record.issuedAt,
    expires_at: record.expiresAt,
    absolute_expires_at: record.absoluteExpiresAt,
    idle_timeout_minutes: record.idleTimeoutMinutes,
    last_activity_at: record.lastActivityAt,
    status: record.status,
    revoked_at: record.revokedAt,
    token_hash: record.tokenHash,
    device_summary: record.deviceSummary,
    login_idempotency_key: record.loginIdempotencyKey,
    renewals_in_window: record.renewalsInWindow,
    renewal_window_started_at: record.renewalWindowStartedAt,
  };
}

export function createSupabaseSessionStore(): SessionStorePort {
  return {
    async insert(session) {
      const supabase = getAdminClient();
      const { data, error } = await supabase
        .from("user_sessions")
        .insert(toRow(session))
        .select(SESSION_COLUMNS)
        .single();
      if (error) {
        if (error.code === "23505") {
          throw new SessionStoreConflictError();
        }
        throw internalError(undefined, error);
      }
      return toRecord(data as SessionRow);
    },

    async update(session) {
      const supabase = getAdminClient();
      const { data, error } = await supabase
        .from("user_sessions")
        .update(toRow(session))
        .eq("id", session.id)
        .select(SESSION_COLUMNS)
        .single();
      if (error) {
        throw internalError(undefined, error);
      }
      return toRecord(data as SessionRow);
    },

    async getById(id) {
      const supabase = getAdminClient();
      const { data, error } = await supabase
        .from("user_sessions")
        .select(SESSION_COLUMNS)
        .eq("id", id)
        .maybeSingle();
      if (error) {
        throw internalError(undefined, error);
      }
      return data ? toRecord(data as SessionRow) : null;
    },

    async listActiveByUser(userId) {
      const supabase = getAdminClient();
      const { data, error } = await supabase
        .from("user_sessions")
        .select(SESSION_COLUMNS)
        .eq("user_id", userId)
        .eq("status", "active")
        .order("issued_at", { ascending: true });
      if (error) {
        throw internalError(undefined, error);
      }
      return ((data ?? []) as SessionRow[]).map(toRecord);
    },

    async getByIdempotencyKey(userId, key) {
      const supabase = getAdminClient();
      const { data, error } = await supabase
        .from("user_sessions")
        .select(SESSION_COLUMNS)
        .eq("user_id", userId)
        .eq("login_idempotency_key", key)
        .order("issued_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) {
        throw internalError(undefined, error);
      }
      return data ? toRecord(data as SessionRow) : null;
    },

    async deleteTerminalBefore(cutoffIso) {
      const supabase = getAdminClient();
      const revoked = await supabase
        .from("user_sessions")
        .delete()
        .eq("status", "revoked")
        .lt("revoked_at", cutoffIso)
        .select("id");
      if (revoked.error) {
        throw internalError(undefined, revoked.error);
      }
      const expired = await supabase
        .from("user_sessions")
        .delete()
        .eq("status", "expired")
        .lt("expires_at", cutoffIso)
        .select("id");
      if (expired.error) {
        throw internalError(undefined, expired.error);
      }
      return (revoked.data?.length ?? 0) + (expired.data?.length ?? 0);
    },
  };
}

/**
 * مدد الجلسة من إعدادات النظام (نطاق system). غياب صف أو قيمة غير
 * صالحة يعيد القيمة المعتمدة بقرار المدير (60/30) — لا يُفشل الدخول
 * بسبب صف إعداد مفقود، ولا تُستخدم قيمة غير معتمدة.
 */
export async function readSessionSettings(): Promise<SessionSettings> {
  const supabase = getAdminClient();
  const { data, error } = await supabase
    .from("system_settings")
    .select("setting_key, setting_value")
    .eq("scope_type", "system")
    .in("setting_key", ["auth.session_validity_minutes", "auth.session_idle_minutes"]);
  if (error) {
    throw internalError(undefined, error);
  }
  const values = new Map<string, unknown>(
    ((data ?? []) as Array<{ setting_key: string; setting_value: unknown }>).map((row) => [
      row.setting_key,
      row.setting_value,
    ]),
  );
  const positiveMinutes = (value: unknown, fallback: number): number => {
    const numeric = typeof value === "number" ? value : Number(value);
    return Number.isFinite(numeric) && numeric > 0 ? numeric : fallback;
  };
  return {
    maxMinutes: positiveMinutes(
      values.get("auth.session_validity_minutes"),
      DEFAULT_SESSION_SETTINGS.maxMinutes,
    ),
    idleMinutes: positiveMinutes(
      values.get("auth.session_idle_minutes"),
      DEFAULT_SESSION_SETTINGS.idleMinutes,
    ),
  };
}

/** حدث تدقيق جلسة في audit_logs — فشل مغلق: فشل الإدراج 500 (FR-009). */
export async function writeSessionAudit(event: SessionAuditEvent): Promise<void> {
  const supabase = getAdminClient();
  const { error } = await supabase.from("audit_logs").insert({
    id: crypto.randomUUID(),
    actor_id: event.actorId,
    action: event.action,
    entity_type: "session",
    entity_id: event.sessionId,
    occurred_at: new Date().toISOString(),
    result: event.result,
  });
  if (error) {
    throw internalError(undefined, error);
  }
}

/** حالة الحساب الحالية — يعيد قراءتها التحقق لتطبيق التعطيل على الجلسات (FR-010). */
export async function getAccountStatus(userId: string): Promise<string | null> {
  const supabase = getAdminClient();
  const { data, error } = await supabase
    .from("users")
    .select("status")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    throw internalError(undefined, error);
  }
  return (data as { status: string | null } | null)?.status ?? null;
}

let cachedService: SessionService | null = null;

/** خدمة الجلسات الإنتاجية (Supabase) — نسخة واحدة طوال عمر العملية. */
export function getSessionService(): SessionService {
  if (!cachedService) {
    cachedService = createSessionService({
      store: createSupabaseSessionStore(),
      readSettings: readSessionSettings,
      writeAudit: writeSessionAudit,
      getAccountStatus,
    });
  }
  return cachedService;
}

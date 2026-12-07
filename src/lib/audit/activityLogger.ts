import crypto from "crypto";

export interface LogoutEventInput {
  userId: string;
  sessionId: string;
  loginEventId?: string | null;
  loginTimestamp?: number | null;
}

export interface ActivityLogEntry {
  eventId: string;
  eventType: "AUTH_LOGOUT";
  userId: string;
  sessionId: string;
  loginEventId: string | null;
  timestamp: string;
  durationMs: number | null;
  status: "SUCCESS";
}

const globalForAudit = globalThis as unknown as {
  __uniaxisActivityLogs?: ActivityLogEntry[];
};

const activityLogs =
  globalForAudit.__uniaxisActivityLogs ??
  (globalForAudit.__uniaxisActivityLogs = []);

export function logLogoutEvent({
  userId,
  sessionId,
  loginEventId = null,
  loginTimestamp = null,
}: LogoutEventInput): ActivityLogEntry {
  const now = Date.now();
  const durationMs =
    typeof loginTimestamp === "number" && loginTimestamp <= now
      ? now - loginTimestamp
      : null;

  const entry: ActivityLogEntry = {
    eventId: `evt_${crypto.randomUUID()}`,
    eventType: "AUTH_LOGOUT",
    userId,
    sessionId,
    loginEventId,
    timestamp: new Date(now).toISOString(),
    durationMs,
    status: "SUCCESS",
  };

  activityLogs.push(entry);
  return entry;
}

export function getActivityLogs(): ActivityLogEntry[] {
  return [...activityLogs];
}
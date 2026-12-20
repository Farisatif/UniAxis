/**
 * طبقة التحقق من هوية المستخدم — قلب التحقق المركزي لخدمات UniAxis.
 *
 * كل طلب إلى خدمة محمية يمر هنا أولًا:
 * 1. استخراج وسيلة المصادقة (ترويسة Authorization: Bearer، أو ملف جلسة).
 * 2. التحقق من صحة التوقيع (HMAC-SHA256 بمقارنة ثابتة الزمن) ومدة السريان.
 * 3. التحقق أن الجلسة قائمة وغير مُبطلة وأن الوسيلة تطابق جلسة صاحبها.
 * 4. تجديد الوسيلة عند قرب انتهائها أو عند انتهائها ما دامت الجلسة ضمن
 *    سقفها المطلق، دون انقطاع الجلسة؛ والإبطال عند تسجيل الخروج يبقى
 *    في مسار الخروج (revokeCurrentSession) وتفرضه هذه الطبقة على كل طلب.
 * 5. بناء سياق المستخدم الحالي: المعرّف، والاسم، والنوع، والأقسام المرتبطة.
 * 6. تسجيل كل محاولة وصول مرفوضة مع الوقت والسبب (audit_logs + console).
 *
 * الرفض يستخدم رموز 3.4.3 المعتمدة برسائلها العامة فقط — لا تُعاد أي
 * تفاصيل عن سبب الرفض إلى العميل؛ السبب الدقيق في السجلات الداخلية فقط.
 * منطق الصلاحيات الدقيقة داخل كل خدمة خارج نطاق هذه الطبقة.
 */

import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  accountDisabled,
  internalError,
  sessionExpired,
  unauthenticated,
  type AppError,
} from "@/lib/errors/app-error";
import { buildErrorResponse } from "@/lib/errors/error-handler";
import { getRequestId } from "@/lib/errors/request-id";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  getSessionRecord,
  hashToken,
  isTokenRevoked,
  renewSession,
  verifyAuthToken,
  type SessionRecord,
  type VerifiedTokenResult,
} from "@/lib/auth/sessionStore";

/** صلاحية الرمز الافتراضية: ساعة واحدة — نفس TTL في sessionStore. */
export const TOKEN_TTL_MS = 3_600_000;
/** عتبة التجديد الاستباقي: يُجدَّد الرمز إذا بقي من صلاحيته أقل من 15 دقيقة. */
export const RENEW_THRESHOLD_MS = 15 * 60_000;
/** اسم ملف الجلسة المقبول مصدرًا بديلًا لوسيلة المصادقة. */
export const AUTH_COOKIE_NAME = "uniaxis.auth.token";
/** ترويسة الاستجابة التي تحمل الرمز المجدَّد إلى العميل. */
export const RENEWED_TOKEN_HEADER = "x-auth-token";

/** أنواع المستخدمين الأربعة في طبقة الهوية. */
export type UserType = "student" | "doctor" | "supervisor" | "management";

export interface NamedLink {
  id: string;
  name: string;
}

/** سياق المستخدم الحالي المتاح لكل خدمة بعد التحقق. */
export interface IdentityContext {
  userId: string;
  name: string;
  email: string;
  /** الأدوار كما هي مخزنة (student/doctor/supervisor/head/admin). */
  roles: NamedLink[];
  /** الأقسام المرتبطة بالمستخدم. */
  departments: NamedLink[];
  /** النوع المشتق من الأدوار (head وadmin ← management)، أو null إن لم يُعرف دور. */
  type: UserType | null;
  sessionId: string;
}

/** أسباب الرفض الداخلية — تُسجَّل ولا تُعاد إلى العميل. */
export type RejectionReason =
  | "missing_credential"
  | "invalid_signature"
  | "session_invalid"
  | "revoked"
  | "expired"
  | "user_not_found"
  | "account_disabled"
  | "account_inactive";

export interface RejectionLogEntry {
  reason: RejectionReason;
  userId: string | null;
  sessionId: string | null;
  method: string;
  path: string;
  requestId: string;
  occurredAt: string;
}

export interface LoadedUser {
  id: string;
  fullName: string;
  email: string;
  status: string;
  roles: NamedLink[];
  departments: NamedLink[];
}

export interface IdentityDeps {
  verifyToken: (token: string) => VerifiedTokenResult;
  isRevoked: (token: string) => boolean;
  getSession: (sessionId: string) => SessionRecord | null;
  renew: (sessionId: string) => { token: string; expiresAt: number } | null;
  loadUser: (userId: string) => Promise<LoadedUser | null>;
  logRejection: (entry: RejectionLogEntry) => Promise<void> | void;
  now: () => number;
}

export type VerifyIdentityResult =
  | { ok: true; context: IdentityContext; renewedToken?: string }
  | { ok: false; error: AppError; reason: RejectionReason };

export interface VerifyIdentityOptions {
  /**
   * قبول رمز منتهٍ بتوقيع سليم وجلسة قائمة دون تجديد — لمسار تسجيل
   * الخروج وحده، حتى يستطيع إبطال جلسته وتنظيفها.
   */
  allowExpired?: boolean;
  /**
   * قبول رمز مُبطَل أصلًا ما دامت جلسته موجودة وتطابقه — لمسار تسجيل
   * الخروج وحده، حفاظًا على تكافؤ الخروج المتكرر (200 دون سجل مكرر)
   * كما اعتُمد في مهمة تسجيل الخروج؛ الوسيلة المُبطلة تبقى مرفوضة
   * في كل خدمة أخرى.
   */
  allowRevoked?: boolean;
}

/** المسارات العامة المستثناة من التحقق (كل ما عداها تحت /api محمي). */
export const PUBLIC_ROUTES: ReadonlyArray<{ method: string; path: string }> = [
  { method: "POST", path: "/api/auth/login" },
  { method: "GET", path: "/api/health" },
];

export function isPublicRoute(request: NextRequest): boolean {
  const path = request.nextUrl.pathname;
  return PUBLIC_ROUTES.some((route) => route.method === request.method && route.path === path);
}

/** استخراج وسيلة المصادقة: ترويسة Authorization أولًا، ثم ملف الجلسة. */
export function extractCredential(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0) {
      return token;
    }
  }
  const cookieToken = request.cookies.get(AUTH_COOKIE_NAME)?.value?.trim();
  return cookieToken && cookieToken.length > 0 ? cookieToken : null;
}

/** اشتقاق نوع المستخدم من أدواره: الأعلى امتيازًا يحسم النوع. */
export function deriveUserType(roles: NamedLink[]): UserType | null {
  const names = new Set(roles.map((role) => role.name.trim().toLowerCase()));
  if (names.has("admin") || names.has("head")) {
    return "management";
  }
  if (names.has("supervisor")) {
    return "supervisor";
  }
  if (names.has("doctor")) {
    return "doctor";
  }
  if (names.has("student")) {
    return "student";
  }
  return null;
}

function tokenMatchesSession(token: string, session: SessionRecord, now: number): boolean {
  const digest = hashToken(token);
  if (session.tokenHash && session.tokenHash === digest) {
    return true;
  }
  return (
    session.previousTokenHash !== null &&
    session.previousTokenHash !== undefined &&
    session.previousTokenHash === digest &&
    typeof session.previousValidUntil === "number" &&
    session.previousValidUntil > now
  );
}

/**
 * التحقق من هوية طلب واحد وبناء سياق مستخدمه، أو رفضه مع تسجيل المحاولة.
 * لا يرمي أخطاء الرفض: يعيدها في النتيجة ليحوّلها الغلاف إلى الاستجابة
 * الموحدة؛ وأخطاء قاعدة البيانات أثناء جلب المستخدم تُرمى 500 (فشل مغلق).
 */
export async function verifyIdentity(
  request: NextRequest,
  deps: IdentityDeps = defaultIdentityDeps,
  options: VerifyIdentityOptions = {},
): Promise<VerifyIdentityResult> {
  const now = deps.now();
  const requestId = getRequestId(request);
  const path = request.nextUrl.pathname;

  const reject = async (
    reason: RejectionReason,
    error: AppError,
    userId: string | null,
    sessionId: string | null,
  ): Promise<VerifyIdentityResult> => {
    try {
      await deps.logRejection({
        reason,
        userId,
        sessionId,
        method: request.method,
        path,
        requestId,
        occurredAt: new Date(now).toISOString(),
      });
    } catch {
      // فشل التسجيل لا يحجب الرفض نفسه؛ السجل الداخلي للخطأ يلتقطه الغلاف.
    }
    return { ok: false, error, reason };
  };

  const token = extractCredential(request);
  if (!token) {
    return reject("missing_credential", unauthenticated(), null, null);
  }

  const verified = deps.verifyToken(token);
  if (!verified.payload) {
    // صيغة تالفة أو توقيع معدّل أو سرّ غائب: لا حمولة موثوقة أصلًا.
    return reject("invalid_signature", unauthenticated(), null, null);
  }
  const { sub: userId, sid: sessionId, exp } = verified.payload;

  if (deps.isRevoked(token) && !options.allowRevoked) {
    return reject("revoked", unauthenticated(), userId, sessionId);
  }

  const session = deps.getSession(sessionId);
  if (
    !session ||
    (!session.active && !options.allowRevoked) ||
    session.userId !== userId ||
    !tokenMatchesSession(token, session, now)
  ) {
    return reject("session_invalid", unauthenticated(), userId, sessionId);
  }

  let renewedToken: string | undefined;
  if (verified.expired || !verified.valid) {
    if (options.allowExpired) {
      // مسار الخروج: قبول دون تجديد ليتسنى إبطال الجلسة.
    } else if (now < session.absoluteExpiresAt) {
      const renewed = deps.renew(sessionId);
      if (!renewed) {
        return reject("expired", sessionExpired(), userId, sessionId);
      }
      renewedToken = renewed.token;
    } else {
      return reject("expired", sessionExpired(), userId, sessionId);
    }
  } else if (exp - now <= RENEW_THRESHOLD_MS && now < session.absoluteExpiresAt) {
    const renewed = deps.renew(sessionId);
    if (renewed) {
      renewedToken = renewed.token;
    }
  }

  const user = await deps.loadUser(userId);
  if (!user) {
    return reject("user_not_found", unauthenticated(), userId, sessionId);
  }
  if (user.status !== "active" && !options.allowRevoked) {
    return reject(
      user.status === "disabled" ? "account_disabled" : "account_inactive",
      accountDisabled(),
      userId,
      sessionId,
    );
  }

  const context: IdentityContext = {
    userId: user.id,
    name: user.fullName,
    email: user.email,
    roles: user.roles,
    departments: user.departments,
    type: deriveUserType(user.roles),
    sessionId,
  };
  return renewedToken ? { ok: true, context, renewedToken } : { ok: true, context };
}

export type AuthenticatedHandler<TRouteContext = unknown> = (
  request: NextRequest,
  identity: IdentityContext,
  routeContext?: TRouteContext,
) => Promise<NextResponse> | NextResponse;

/**
 * غلاف التحقق المركزي: يُطبق على كل مسار محمي مرة واحدة في مكانه،
 * فيرفض الطلب قبل أن يصل إلى الخدمة، أو يمرّره مع سياق مستخدمه.
 * الرمز المجدَّد يُعاد إلى العميل في ترويسة x-auth-token.
 */
export function withAuth<TRouteContext = unknown>(
  handler: AuthenticatedHandler<TRouteContext>,
  deps: IdentityDeps = defaultIdentityDeps,
  options: VerifyIdentityOptions = {},
): (request: NextRequest, routeContext?: TRouteContext) => Promise<NextResponse> {
  return async (request, routeContext) => {
    const result = await verifyIdentity(request, deps, options);
    if (!result.ok) {
      return buildErrorResponse(result.error, {
        requestId: getRequestId(request),
        method: request.method,
        path: request.nextUrl.pathname,
      });
    }
    const response = await handler(request, result.context, routeContext);
    if (result.renewedToken) {
      response.headers.set(RENEWED_TOKEN_HEADER, result.renewedToken);
    }
    return response;
  };
}

/** جلب المستخدم وأدواره وأقسامه — نفس نمط تسجيل الدخول حرفيًا. */
async function loadUserFromDb(userId: string): Promise<LoadedUser | null> {
  const supabase = getAdminClient();

  const { data: userRow, error: userError } = await supabase
    .from("users")
    .select("id, full_name, email, status")
    .eq("id", userId)
    .maybeSingle();
  if (userError) {
    throw internalError(undefined, userError);
  }
  if (!userRow) {
    return null;
  }
  const user = userRow as { id: string; full_name: string; email: string; status: string };

  const { data: roleLinks, error: roleLinksError } = await supabase
    .from("user_roles")
    .select("role_id")
    .eq("user_id", userId);
  if (roleLinksError) {
    throw internalError(undefined, roleLinksError);
  }
  const roleIds = ((roleLinks ?? []) as Array<{ role_id: string }>).map((link) => link.role_id);
  let roles: NamedLink[] = [];
  if (roleIds.length > 0) {
    const { data: roleRows, error: rolesError } = await supabase
      .from("roles")
      .select("id, name")
      .in("id", roleIds);
    if (rolesError) {
      throw internalError(undefined, rolesError);
    }
    roles = ((roleRows ?? []) as NamedLink[]).map((row) => ({ id: row.id, name: row.name }));
  }

  const { data: departmentLinks, error: departmentLinksError } = await supabase
    .from("user_departments")
    .select("department_id")
    .eq("user_id", userId);
  if (departmentLinksError) {
    throw internalError(undefined, departmentLinksError);
  }
  const departmentIds = ((departmentLinks ?? []) as Array<{ department_id: string }>).map(
    (link) => link.department_id,
  );
  let departments: NamedLink[] = [];
  if (departmentIds.length > 0) {
    const { data: departmentRows, error: departmentsError } = await supabase
      .from("academic_departments")
      .select("id, name")
      .in("id", departmentIds);
    if (departmentsError) {
      throw internalError(undefined, departmentsError);
    }
    departments = ((departmentRows ?? []) as NamedLink[]).map((row) => ({
      id: row.id,
      name: row.name,
    }));
  }

  return {
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    status: user.status,
    roles,
    departments,
  };
}

/**
 * تسجيل محاولة وصول مرفوضة: صف في audit_logs (الوقت في occurred_at
 * والسبب في result) وسطر console بلا أي وسيلة مصادقة. التسجيل جهد
 * أقصى هنا: فشله لا يحوّل الرفض إلى نجاح ولا يحجبه.
 */
async function logRejectionToAudit(entry: RejectionLogEntry): Promise<void> {
  console.warn(
    `[auth] access rejected reason=${entry.reason} method=${entry.method} path=${entry.path} requestId=${entry.requestId} at=${entry.occurredAt}`,
  );
  const supabase = getAdminClient();
  const { error } = await supabase.from("audit_logs").insert({
    id: crypto.randomUUID(),
    actor_id: entry.userId,
    action: "auth.access_rejected",
    entity_type: "user",
    entity_id: entry.userId,
    occurred_at: entry.occurredAt,
    result: entry.reason,
  });
  if (error) {
    console.error(`[auth] failed to record rejection in audit_logs requestId=${entry.requestId}`);
  }
}

export const defaultIdentityDeps: IdentityDeps = {
  verifyToken: verifyAuthToken,
  isRevoked: isTokenRevoked,
  getSession: getSessionRecord,
  renew: (sessionId) => renewSession({ sessionId, ttlMs: TOKEN_TTL_MS }),
  loadUser: loadUserFromDb,
  logRejection: logRejectionToAudit,
  now: () => Date.now(),
};

import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { getAuthSecret } from "@/lib/env";
import { verifyPassword } from "@/lib/auth/password";
import { summarizeDevice } from "@/lib/auth/sessionService";
import { getSessionService } from "@/lib/auth/supabaseSessionStore";
import { isLocked, normalizeEmail, recordFailure, resetAttempts } from "@/lib/auth/rateLimit";
import {
  accountDisabled,
  internalError,
  invalidCredentials,
  rateLimited,
  validationError,
  type ValidationDetail,
} from "@/lib/errors/app-error";
import { withErrorHandler } from "@/lib/errors/error-handler";

/**
 * POST /api/auth/login — تسجيل الدخول الخلفي الحقيقي (قرار المدير لإعادة
 * التقديم، 10 ديسمبر 2026).
 *
 * العقد (حرفيًا): الجسم {email, password}، والنجاح 200 كما هو
 * {token, user: {id, email, name, roles[], departments[]}} دون غلاف success.
 * الأخطاء بالغلاف الموحد {success: false, error: {code, httpStatus, message, details?}, requestId}
 * والرسائل العربية حرفيًا من src/lib/errors/error-codes.ts.
 *
 * ترتيب الفحص: JSON مشوّه (400 عبر withErrorHandler) ← التحقق من الحقول
 * (422) ← تحقق AUTH_SECRET من البيئة (فشل مغلق 500 إن غاب) قبل أي عمل على
 * قاعدة البيانات ← فحص الإيقاف (429) ← البحث عن المستخدم ← (غير موجود:
 * سجّل الفشل وأعد 401 بعد scrypt وهمي ضد تجزئة ثابتة) ← معطّل (403) ←
 * تحقق كلمة المرور (خطأ: سجّل الفشل وزِد العدّاد وأعد 401) ← نجاح (صفّر
 * العدّاد، اجلب الأدوار والأقسام، سجّل النجاح في audit_logs وأخذ معرّفه،
 * أنشئ الجلسة والرمز مرتبطين به، أعد 200).
 *
 * - الرمز بنفس نظام مهمة تسجيل الخروج (sessionStore: HMAC-SHA256، حمولة
 *   sub/sid/iat/exp)، والجلسة صف في user_sessions عبر خدمة الجلسات
 *   (قرار المدير 19 ديسمبر 2026): مدة قصوى وخمول من إعدادات النظام
 *   (60/30 دقيقة)، حد تزامن 3 بإبطال الأقدم، وIdempotency-Key يعيد
 *   الجلسة نفسها عند تكرار الإرسال.
 * - مفتاح التوقيع من البيئة فقط (process.env.AUTH_SECRET عبر getAuthSecret)؛
 *   وغيابه فشل مغلق 500 مباشرة بعد التحقق من الحقول وقبل أي عمل على قاعدة
 *   البيانات أو إصدار أي رمز. القيمة الاحتياطية المكتوبة في sessionStore.ts
 *   (getAuthSecret) انحراف معروف من نطاق نظام المصادقة (5.2) — لا تصل
 *   إليها هذه النقطة لأنها تتحقق من البيئة أولًا.
 * - سجل audit_logs إلزامي لا best-effort: فشل إدراج أي محاولة (نجاحًا كانت
 *   أو فشلًا) يعيد 500 INTERNAL_ERROR دون إصدار رمز؛ وسجل النجاح يُكتب قبل
 *   إنشاء الجلسة ليحمل loginEventId معرّفه ويربط الجلسة بحدث الدخول.
 * - قاعدة البيانات عبر عميل service_role فقط (admin.ts)؛ ولا يُستخدم عميل
 *   anon أبدًا في هذا المسار.
 * - لا تُخزَّن أو تُسجَّل كلمة المرور أبدًا في أي مكان.
 */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** تجزئة وهمية ثابتة (ملح أصفار) لمعادلة توقيت الاستجابة عند البريد غير الموجود — ليست لحساب حقيقي. */
const DUMMY_HASH =
  "scrypt$16384$8$1$00000000000000000000000000000000$dc0c638ee23ad3db0f33139c97afa345b76bb80f66f7e7e95bb6ccd72ed3a42417957a35829578234aa2a18a9dbe06ce949c921a03c639364fbfe32246fae60c";

interface LoginUserRow {
  id: string;
  full_name: string | null;
  email: string;
  status: string | null;
  password_hash: string | null;
}

interface NamedLink {
  id: string;
  name: string;
}

type AuditAction = "AUTH_LOGIN_SUCCESS" | "AUTH_LOGIN_FAILED";

/**
 * تسجيل محاولة دخول في audit_logs (إلزامي — فشل مغلق: فشل الإدراج يرمي
 * 500 INTERNAL_ERROR دون إصدار رمز؛ فالتسجيل متطلب أمني لا أثر جانبي).
 * تعيد معرّف صف السجل المُدرَج. entity_id وactor_id هما معرّف المستخدم،
 * أو null عند عدم وجود البريد.
 */
async function logLoginAttempt(params: {
  userId: string | null;
  action: AuditAction;
  result: "SUCCESS" | "FAILED";
}): Promise<string> {
  const supabase = getAdminClient();
  const id = crypto.randomUUID();
  const { error } = await supabase.from("audit_logs").insert({
    id,
    actor_id: params.userId,
    action: params.action,
    entity_type: "user",
    entity_id: params.userId,
    occurred_at: new Date().toISOString(),
    result: params.result,
  });
  if (error) {
    throw internalError(undefined, error);
  }
  return id;
}

/**
 * جلب الأدوار والأقسام: user_roles ← roles وuser_departments ←
 * academic_departments، وتُعاد كمصفوفتي كائنات {id, name} (قرار موثق)، و[]
 * عند عدم وجود روابط. يُتجاهل scope_id؛ وتُدرَج كل روابط الأقسام بغض النظر
 * عن membership_status (افتراض موثق). أي فشل في قاعدة البيانات ← 500.
 */
async function fetchRolesAndDepartments(userId: string): Promise<{
  roles: NamedLink[];
  departments: NamedLink[];
}> {
  const supabase = getAdminClient();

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
    roles = ((roleRows ?? []) as NamedLink[]).map((row) => ({
      id: row.id,
      name: row.name,
    }));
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

  return { roles, departments };
}

async function loginHandler(request: NextRequest): Promise<Response> {
  // JSON مشوّه: request.json() يرمي SyntaxError فيحوّله withErrorHandler إلى 400 BAD_REQUEST.
  const body: unknown = await request.json();

  // التحقق من الحقول مبكرًا → 422 مع details لكل حقل.
  const details: ValidationDetail[] = [];
  const isRecord = typeof body === "object" && body !== null && !Array.isArray(body);
  const rawEmail = isRecord ? (body as Record<string, unknown>).email : undefined;
  const rawPassword = isRecord ? (body as Record<string, unknown>).password : undefined;
  const emailText = typeof rawEmail === "string" ? rawEmail.trim() : "";
  const passwordText = typeof rawPassword === "string" ? rawPassword : "";
  if (!emailText) {
    details.push({
      field: "email",
      code: "REQUIRED",
      message: "البريد الجامعي مطلوب.",
    });
  } else if (!EMAIL_PATTERN.test(emailText)) {
    details.push({
      field: "email",
      code: "INVALID",
      message: "صيغة البريد الجامعي غير صحيحة.",
    });
  }
  if (passwordText.trim().length === 0) {
    details.push({
      field: "password",
      code: "REQUIRED",
      message: "كلمة المرور مطلوبة.",
    });
  }
  if (details.length > 0) {
    throw validationError(details);
  }

  // مفتاح التوقيع من البيئة فقط — فشل مغلق 500 قبل أي عمل على قاعدة البيانات.
  try {
    getAuthSecret();
  } catch {
    throw internalError();
  }

  const email = normalizeEmail(emailText);

  // فحص الإيقاف → 429؛ ويُسجَّل في audit_logs دون زيادة العدّاد.
  if (isLocked(email)) {
    await logLoginAttempt({
      userId: null,
      action: "AUTH_LOGIN_FAILED",
      result: "FAILED",
    });
    throw rateLimited();
  }

  // البحث عن المستخدم في قاعدة البيانات (عميل service_role).
  const supabase = getAdminClient();
  const { data, error: userError } = await supabase
    .from("users")
    .select("id, full_name, email, status, password_hash")
    .eq("email", email)
    .maybeSingle();
  if (userError) {
    throw internalError(undefined, userError);
  }
  const user = data as LoginUserRow | null;

  // بريد غير موجود: سجّل الفشل، ونفّذ scrypt وهميًا ضد تجزئة ثابتة لمعادلة
  // التوقيت وعدم كشف الوجود، وزِد العدّاد، وأعد 401 بالرسالة الموحدة نفسها.
  if (!user) {
    await logLoginAttempt({
      userId: null,
      action: "AUTH_LOGIN_FAILED",
      result: "FAILED",
    });
    await verifyPassword(passwordText, DUMMY_HASH);
    recordFailure(email);
    throw invalidCredentials();
  }

  // الحالات: `active` فقط يسمح بالدخول؛ و`disabled` وأي حالة أخرى غير `active`
  // تُرفَض بـ 403 ACCOUNT_DISABLED (افتراض موثق: لا يوجد رمز معتمد آخر
  // لحالات الحساب في قائمة 3.4.3). الرفض يُسجَّل دون زيادة العدّاد.
  if (user.status !== "active") {
    await logLoginAttempt({
      userId: user.id,
      action: "AUTH_LOGIN_FAILED",
      result: "FAILED",
    });
    throw accountDisabled();
  }

  // تحقق كلمة المرور (تجزئة null تعني لا كلمة مرور مخزنة ← رفض ككلمة خاطئة).
  const passwordOk = user.password_hash
    ? await verifyPassword(passwordText, user.password_hash)
    : false;
  if (!passwordOk) {
    await logLoginAttempt({
      userId: user.id,
      action: "AUTH_LOGIN_FAILED",
      result: "FAILED",
    });
    recordFailure(email);
    throw invalidCredentials();
  }

  // نجاح: صفّر العدّاد، واجلب الأدوار والأقسام، ثم سجّل النجاح في audit_logs
  // قبل إنشاء الجلسة ليحمل loginEventId معرّف سجل الدخول (فشل الإدراج 500
  // دون إصدار رمز — انظر logLoginAttempt).
  resetAttempts(email);
  const { roles, departments } = await fetchRolesAndDepartments(user.id);
  await logLoginAttempt({
    userId: user.id,
    action: "AUTH_LOGIN_SUCCESS",
    result: "SUCCESS",
  });

  // إنشاء الجلسة في قاعدة البيانات (قرار المدير 19 ديسمبر 2026): مدد
  // من إعدادات النظام، حد تزامن 3 بإبطال الأقدم، ملخص جهاز من ترويسة
  // User-Agent دون تخزين الخام، ومفتاح عدم تكرار يعيد الجلسة نفسها.
  // فشل إنشاء الجلسة فشل مغلق 500 دون رمز.
  const { token } = await getSessionService().createSession({
    userId: user.id,
    deviceSummary: summarizeDevice(request.headers.get("user-agent")),
    idempotencyKey: request.headers.get("idempotency-key"),
  });

  return NextResponse.json(
    {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.full_name ?? "",
        roles,
        departments,
      },
    },
    { status: 200 },
  );
}

export const POST = withErrorHandler(loginHandler);

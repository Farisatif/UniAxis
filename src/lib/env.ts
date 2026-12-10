/**
 * قراءة إعدادات Supabase العامة من البيئة.
 * القيمتان عامتان (URL ومفتاح anon) ولا تُعدّان سرًا، لكن غيابهما
 * لا يكسر إقلاع الخادم في مرحلة التأسيس — يُرمى خطأ واضح عند أول استخدام فعلي.
 *
 * إعدادات الخادم السرية (AUTH_SECRET وSUPABASE_SERVICE_ROLE_KEY) بلا بادئة
 * NEXT_PUBLIC_، فلا تصل إلى المتصفح أبدًا؛ ولكلٍّ منها getter خادم فقط أدناه
 * يرمي خطأً عربيًا واضحًا عند غيابها.
 */
export interface PublicEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export function getPublicEnv(): PublicEnv {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      "إعدادات Supabase العامة غير مضبوطة — انسخ ‎.env.example‎ إلى ‎.env.local‎ وعبّئ القيمتين.",
    );
  }
  return { supabaseAnonKey, supabaseUrl };
}

/**
 * مفتاح توقيع رموز المصادقة (خادم فقط).
 * يُقرأ مباشرة من process.env.AUTH_SECRET؛ وغيابه خطأ إعداد يفشل مغلقًا
 * (500) عند أول استخدام — ولا قيمة احتياطية هنا أبدًا.
 */
export function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET ?? "";
  if (!secret) {
    throw new Error(
      "مفتاح توقيع المصادقة AUTH_SECRET غير مضبوط — أضفه إلى ‎.env.local‎ (خادم فقط).",
    );
  }
  return secret;
}

/**
 * مفتاح service_role في Supabase (خادم فقط).
 * يخوّل العميل الإداري تجاوز RLS لقراءة users (ومنها password_hash) وكتابة
 * audit_logs؛ وغيابه خطأ إعداد يفشل مغلقًا (500) عند أول استخدام.
 */
export function getServiceRoleKey(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!key) {
    throw new Error(
      "مفتاح service_role في Supabase غير مضبوط — أضفه إلى ‎.env.local‎ باسم SUPABASE_SERVICE_ROLE_KEY (خادم فقط).",
    );
  }
  return key;
}

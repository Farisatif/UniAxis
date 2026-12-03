/**
 * قراءة إعدادات Supabase العامة من البيئة.
 * القيمتان عامتان (URL ومفتاح anon) ولا تُعدّان سرًا، لكن غيابهما
 * لا يكسر إقلاع الخادم في مرحلة التأسيس — يُرمى خطأ واضح عند أول استخدام فعلي.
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

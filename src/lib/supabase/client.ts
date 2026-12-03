import { createBrowserClient } from "@supabase/ssr";
import { getPublicEnv } from "@/lib/env";

/**
 * عميل Supabase للمتصفح (يُستخدم من مكونات العميل عند الحاجة).
 * يقرأ الإعدادات العامة فقط — لا أسرار هنا.
 */
export function createClient() {
  const env = getPublicEnv();
  return createBrowserClient(env.supabaseUrl, env.supabaseAnonKey);
}

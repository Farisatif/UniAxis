import { createServerClient } from "@supabase/ssr";
import type { CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getPublicEnv } from "@/lib/env";

/**
 * عميل Supabase للخادم (يُستخدم من مسارات API ومكونات الخادم).
 * يقرأ الإعدادات العامة فقط — لا أسرار هنا.
 */
export async function createServerSupabaseClient() {
  const env = getPublicEnv();
  const cookieStore = await cookies();
  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(
        cookiesToSet: { name: string; value: string; options: CookieOptions }[],
      ) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // يُستدعى من مكون خادم — الكتابة غير متاحة هنا.
        }
      },
    },
  });
}

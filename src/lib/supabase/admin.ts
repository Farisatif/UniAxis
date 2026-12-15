import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getPublicEnv, getServiceRoleKey } from "@/lib/env";

/**
 * عميل Supabase الإداري (خادم فقط) — يُستخدم من مسارات API التي تحتاج تجاوز RLS.
 *
 * يستخدم مفتاح service_role (SUPABASE_SERVICE_ROLE_KEY، متغير بيئة خادم فقط
 * بلا بادئة NEXT_PUBLIC_)، لا مفتاح anon أبدًا في هذا المسار؛ فـ RLS مفعّلة
 * بلا سياسات، ومفتاح anon لا يستطيع قراءة users (وهذا يحمي password_hash).
 * العميل مخزَّن مؤقتًا (singleton) طوال عمر عملية الخادم.
 */
let cachedClient: SupabaseClient | null = null;

export function getAdminClient(): SupabaseClient {
  if (cachedClient) {
    return cachedClient;
  }
  const { supabaseUrl } = getPublicEnv();
  cachedClient = createClient(supabaseUrl, getServiceRoleKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
    // مهلة صلبة لكل طلب: بلا مهلة يعلّق تسجيل الدخول بلا نهاية عند
    // تعذر الوصول إلى Supabase (رُصد في جولة قبول 11.3.4: >45 ثانية).
    global: {
      fetch: (input, init) =>
        fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(4_000) }),
    },
  });
  return cachedClient;
}

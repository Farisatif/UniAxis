import type { HealthStatus } from "@/models/health.model";
import { buildHealthStatus } from "@/services/health.service";

/**
 * متحكم فحص السلامة: يحوّل طلب GET /api/health إلى استجابة عبر طبقة الخدمة.
 * لا منطق عمل هنا — المنطق في src/services/health.service.ts.
 */
export function getHealth(): HealthStatus {
  return buildHealthStatus();
}

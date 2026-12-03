import type { HealthStatus } from "@/models/health.model";

/** خدمة فحص السلامة: تبني حالة الخادم دون أي اعتماد خارجي. */
export function buildHealthStatus(): HealthStatus {
  return {
    service: "uniaxis-backend",
    status: "ok",
    timestamp: new Date().toISOString(),
    version: "0.1.0",
  };
}

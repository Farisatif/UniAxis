/** نموذج استجابة فحص السلامة (GET /api/health). */
export interface HealthStatus {
  service: "uniaxis-backend";
  status: "ok";
  timestamp: string;
  version: string;
}

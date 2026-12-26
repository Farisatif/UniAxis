declare module "@/lib/headDashboard/headDashboardService.mjs" {
  export class HeadDashboardAccessError extends Error {
    status: number;
  }
  export function createHeadDashboardStore(data?: Record<string, unknown[]>): unknown;
  export function dashboardSectionState(options?: {
    loading?: boolean;
    items?: unknown[] | null;
  }): { state: string; message: string | null };
  export function getHeadDashboard(
    store: unknown,
    actor: { id: string; role: string; departmentId: string },
    options?: { now?: Date },
  ): Record<string, unknown>;
}

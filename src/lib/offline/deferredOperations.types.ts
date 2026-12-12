export type UserRole = 'student' | 'instructor' | 'admin';

export type DeferrableOperationType =
  | 'attendance.record'
  | 'request.submit'
  | 'note.upsert';

export type SensitiveBlockedOperationType =
  | 'grade.publish'
  | 'official_result.publish'
  | 'schedule.final_approve'
  | 'financial.transaction'
  | 'auth.password_change'
  | 'role.grant';

export interface OperationPolicy {
  type: DeferrableOperationType;
  labelAr: string;
  allowedRoles: readonly UserRole[];
  requiredFields: readonly string[];
}

export interface DeferredOperationInput {
  type: string;
  actorId: string;
  actorRole: string;
  targetLabel: string;
  payload: Record<string, unknown>;
  dedupeScope?: string;
}

export interface DeferredOperationRecord {
  clientOperationId: string;
  dedupeKey: string;
  createdSeq: number;
  type: DeferrableOperationType;
  typeLabelAr: string;
  actorId: string;
  actorRole: UserRole;
  targetLabel: string;
  payload: Record<string, unknown>;
  createdAt: string;
  status: 'pending';
}

export interface SafeDeferredOperationSummary {
  clientOperationId: string;
  type: DeferrableOperationType;
  typeLabelAr: string;
  targetLabel: string;
  actorRole: UserRole;
  createdAt: string;
  status: 'pending';
}

export interface QueueAlert {
  id: string;
  level: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  timestamp: string;
}

export const MAX_DEFERRED_QUEUE_ITEMS = 500;
export const MAX_DEFERRED_QUEUE_BYTES = 10 * 1024 * 1024; // 10MB

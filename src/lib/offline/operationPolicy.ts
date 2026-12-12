import { sanitizeData } from '../storage/localDb';
import type {
  DeferrableOperationType,
  DeferredOperationInput,
  OperationPolicy,
  UserRole,
} from './deferredOperations.types';

export const DEFERRABLE_OPERATION_POLICIES: Record<
  DeferrableOperationType,
  OperationPolicy
> = {
  'attendance.record': {
    type: 'attendance.record',
    labelAr: 'رصد حضور محاضرة',
    allowedRoles: ['instructor', 'admin'],
    requiredFields: ['lectureId', 'sessionDate', 'records'],
  },
  'request.submit': {
    type: 'request.submit',
    labelAr: 'تقديم طلب أكاديمي / عذر',
    allowedRoles: ['student', 'instructor', 'admin'],
    requiredFields: ['requestKind', 'reason'],
  },
  'note.upsert': {
    type: 'note.upsert',
    labelAr: 'تسجيل / تعديل ملاحظة',
    allowedRoles: ['student', 'instructor', 'admin'],
    requiredFields: ['entityId', 'noteText'],
  },
};

export const BLOCKED_SENSITIVE_REASONS: Record<string, string> = {
  'grade.publish':
    'مرفوض دون اتصال: نشر أو تعديل الدرجات الرسمية يتطلب اتصالاً مباشراً بالخادم.',
  'official_result.publish':
    'مرفوض دون اتصال: اعتماد النتائج الرسمية عملية حساسة لا تُحفظ في الطابور المحلي.',
  'schedule.final_approve':
    'مرفوض دون اتصال: الاعتماد النهائي للجداول يتطلب اتصالاً فورياً بالخادم.',
  'financial.transaction':
    'مرفوض دون اتصال: العمليات المالية والرسوم محظورة من التخزين في الطابور المحلي.',
  'auth.password_change':
    'مرفوض دون اتصال: تغيير بيانات المصادقة وكلمات المرور يتطلب اتصالاً آمناً بالخادم.',
  'role.grant':
    'مرفوض دون اتصال: تعديل الصلاحيات والأدوار عملية حساسة لا تُؤجّل محلياً.',
};

const VALID_ROLES = new Set<UserRole>(['student', 'instructor', 'admin']);

export class DeferredQueueError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'DeferredQueueError';
    this.code = code;
  }
}

export function validateDeferrableOperation(input: DeferredOperationInput): {
  policy: OperationPolicy;
  actorRole: UserRole;
  sanitizedPayload: Record<string, unknown>;
} {
  if (input.type in BLOCKED_SENSITIVE_REASONS) {
    throw new DeferredQueueError(
      'SENSITIVE_OPERATION_BLOCKED',
      BLOCKED_SENSITIVE_REASONS[input.type]
    );
  }

  const policy =
    DEFERRABLE_OPERATION_POLICIES[input.type as DeferrableOperationType];
  if (!policy) {
    throw new DeferredQueueError(
      'UNSUPPORTED_OFFLINE_OPERATION',
      `نوع العملية "${input.type}" غير مدرج ضمن العمليات المسموح بتأجيلها دون اتصال.`
    );
  }

  const normalizedRole = input.actorRole.trim().toLowerCase() as UserRole;
  if (!VALID_ROLES.has(normalizedRole)) {
    throw new DeferredQueueError(
      'INVALID_ACTOR_ROLE',
      'دور المستخدم غير صالح لتنفيذ عمليات مؤجلة.'
    );
  }

  if (!policy.allowedRoles.includes(normalizedRole)) {
    throw new DeferredQueueError(
      'ROLE_NOT_AUTHORIZED',
      `دور "${normalizedRole}" غير مخوّل لتنفيذ عملية "${policy.labelAr}" دون اتصال.`
    );
  }

  if (!input.actorId || !input.actorId.trim()) {
    throw new DeferredQueueError(
      'MISSING_ACTOR_ID',
      'معرّف صاحب العملية مطلوب لحفظها في الطابور المحلي.'
    );
  }

  if (!input.targetLabel || !input.targetLabel.trim()) {
    throw new DeferredQueueError(
      'MISSING_TARGET_LABEL',
      'وصف المحاضرة أو الجهة المرتبطة بالعملية مطلوب للمراجعة.'
    );
  }

  const sanitizedPayload = sanitizeData(input.payload ?? {});
  for (const field of policy.requiredFields) {
    const val = sanitizedPayload[field];
    const isEmpty =
      val === undefined ||
      val === null ||
      (typeof val === 'string' && val.trim() === '') ||
      (Array.isArray(val) && val.length === 0);
    if (isEmpty) {
      throw new DeferredQueueError(
        'INVALID_OPERATION_PAYLOAD',
        `بيانات العملية ناقصة: الحقل "${field}" مطلوب لعملية "${policy.labelAr}".`
      );
    }
  }

  return { policy, actorRole: normalizedRole, sanitizedPayload };
}

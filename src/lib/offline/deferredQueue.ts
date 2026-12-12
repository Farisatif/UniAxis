import { openUniAxisDb, sanitizeData } from '../storage/localDb';
import {
  MAX_DEFERRED_QUEUE_BYTES,
  MAX_DEFERRED_QUEUE_ITEMS,
  type DeferredOperationInput,
  type DeferredOperationRecord,
  type QueueAlert,
  type SafeDeferredOperationSummary,
} from './deferredOperations.types';
import {
  DeferredQueueError,
  validateDeferrableOperation,
} from './operationPolicy';

const STORE_NAME = 'deferredOperations';

type QueueListener = () => void;
const listeners = new Set<QueueListener>();
let activeAlerts: QueueAlert[] = [];

function notifyListeners(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // ignore subscriber errors
    }
  }
}

export function subscribeQueueState(listener: QueueListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getQueueAlerts(): QueueAlert[] {
  return [...activeAlerts];
}

export function pushQueueAlert(
  alert: Omit<QueueAlert, 'id' | 'timestamp'>
): QueueAlert {
  const entry: QueueAlert = {
    ...alert,
    id: generateUuid(),
    timestamp: new Date().toISOString(),
  };
  activeAlerts = [entry, ...activeAlerts].slice(0, 10);
  notifyListeners();
  return entry;
}

export function dismissQueueAlert(alertId: string): void {
  activeAlerts = activeAlerts.filter((a) => a.id !== alertId);
  notifyListeners();
}

export function clearQueueAlerts(): void {
  activeAlerts = [];
  notifyListeners();
}

function generateUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const hex = () => Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
  return `${hex()}-${hex().slice(0, 4)}-4${hex().slice(1, 4)}-a${hex().slice(1, 4)}-${hex()}${hex().slice(0, 4)}`;
}

function canonicalStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalStringify(v)).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function buildDedupeKey(
  actorId: string,
  type: string,
  targetLabel: string,
  payload: Record<string, unknown>,
  dedupeScope?: string
): string {
  const scopePart = dedupeScope ? dedupeScope.trim() : targetLabel.trim();
  return `${actorId.trim()}::${type}::${scopePart}::${canonicalStringify(payload)}`;
}

export function toSafeOperationSummary(
  op: DeferredOperationRecord
): SafeDeferredOperationSummary {
  return {
    clientOperationId: op.clientOperationId,
    type: op.type,
    typeLabelAr: op.typeLabelAr,
    targetLabel: op.targetLabel,
    actorRole: op.actorRole,
    createdAt: op.createdAt,
    status: op.status,
  };
}

export async function listPendingOperations(
  actorId?: string
): Promise<DeferredOperationRecord[]> {
  const db = await openUniAxisDb();
  try {
    const all = await new Promise<DeferredOperationRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as DeferredOperationRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    const filtered = actorId
      ? all.filter((item) => item.actorId === actorId && item.status === 'pending')
      : all.filter((item) => item.status === 'pending');
    return filtered.sort((a, b) => a.createdSeq - b.createdSeq);
  } finally {
    db.close();
  }
}

export async function getPendingOperationsCount(actorId?: string): Promise<number> {
  const items = await listPendingOperations(actorId);
  return items.length;
}

export interface EnqueueResult {
  operation: DeferredOperationRecord;
  deduplicated: boolean;
}

export async function enqueueDeferredOperation(
  input: DeferredOperationInput
): Promise<EnqueueResult> {
  let validated: ReturnType<typeof validateDeferrableOperation>;
  try {
    validated = validateDeferrableOperation(input);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'فشل التحقق من صحة العملية المؤجلة.';
    const code = err instanceof DeferredQueueError ? err.code : 'VALIDATION_FAILED';
    pushQueueAlert({ level: 'error', code, message: msg });
    throw err;
  }

  const dedupeKey = buildDedupeKey(
    input.actorId,
    validated.policy.type,
    input.targetLabel,
    validated.sanitizedPayload,
    input.dedupeScope
  );

  let db: IDBDatabase;
  try {
    db = await openUniAxisDb();
  } catch {
    const err = new DeferredQueueError(
      'STORAGE_OPEN_FAILED',
      'تعذّر فتح قاعدة التخزين المحلي (IndexedDB) لحفظ العملية المؤجلة.'
    );
    pushQueueAlert({ level: 'error', code: err.code, message: err.message });
    throw err;
  }

  try {
    const existingAll = await new Promise<DeferredOperationRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as DeferredOperationRecord[]) || []);
      req.onerror = () => reject(req.error);
    });

    const duplicate = existingAll.find(
      (item) => item.dedupeKey === dedupeKey && item.status === 'pending'
    );
    if (duplicate) {
      return { operation: duplicate, deduplicated: true };
    }

    if (existingAll.length >= MAX_DEFERRED_QUEUE_ITEMS) {
      const err = new DeferredQueueError(
        'QUEUE_FULL',
        `امتلأ طابور العمليات المؤجلة (${MAX_DEFERRED_QUEUE_ITEMS} عملية). لم تُحذف أي عملية سابقة؛ يرجى المزامنة عند توفر الاتصال.`
      );
      pushQueueAlert({ level: 'error', code: err.code, message: err.message });
      throw err;
    }

    const maxSeq = existingAll.reduce(
      (max, item) => (item.createdSeq > max ? item.createdSeq : max),
      0
    );

    const record: DeferredOperationRecord = {
      clientOperationId: generateUuid(),
      dedupeKey,
      createdSeq: maxSeq + 1,
      type: validated.policy.type,
      typeLabelAr: validated.policy.labelAr,
      actorId: input.actorId.trim(),
      actorRole: validated.actorRole,
      targetLabel: input.targetLabel.trim(),
      payload: validated.sanitizedPayload,
      createdAt: new Date().toISOString(),
      status: 'pending',
    };

    const currentBytes = new Blob([JSON.stringify(existingAll)]).size;
    const recordBytes = new Blob([JSON.stringify(record)]).size;
    if (currentBytes + recordBytes > MAX_DEFERRED_QUEUE_BYTES) {
      const err = new DeferredQueueError(
        'QUEUE_QUOTA_EXCEEDED',
        'تجاوز طابور العمليات المؤجلة السعة القصوى المخصصة (10MB). تم حفظ العمليات السابقة دون فقدان.'
      );
      pushQueueAlert({ level: 'error', code: err.code, message: err.message });
      throw err;
    }

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).add(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });

    notifyListeners();
    return { operation: record, deduplicated: false };
  } catch (err) {
    if (err instanceof DeferredQueueError) {
      throw err;
    }
    const failErr = new DeferredQueueError(
      'STORAGE_WRITE_FAILED',
      'تنبيه: فشل حفظ العملية محلياً في IndexedDB. لم يتم تجاهل الفشل بصمت.'
    );
    pushQueueAlert({ level: 'error', code: failErr.code, message: failErr.message });
    throw failErr;
  } finally {
    db.close();
  }
}

export async function amendPendingOperationPayload(
  clientOperationId: string,
  requesterId: string,
  patch: Record<string, unknown>
): Promise<DeferredOperationRecord> {
  if (
    'clientOperationId' in patch ||
    'createdAt' in patch ||
    'createdSeq' in patch ||
    'actorId' in patch ||
    'type' in patch
  ) {
    throw new DeferredQueueError(
      'IMMUTABLE_FIELDS_FORBIDDEN',
      'لا يُسمح بتعديل معرّف العملية أو وقت إنشائها الأصلي أو نوعها أو صاحبها.'
    );
  }

  const db = await openUniAxisDb();
  try {
    const existing = await new Promise<DeferredOperationRecord | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(clientOperationId);
        req.onsuccess = () =>
          resolve(req.result as DeferredOperationRecord | undefined);
        req.onerror = () => reject(req.error);
      }
    );

    if (!existing) {
      throw new DeferredQueueError('OPERATION_NOT_FOUND', 'العملية المطلوبة غير موجودة.');
    }
    if (existing.actorId !== requesterId) {
      throw new DeferredQueueError(
        'MUTATION_FORBIDDEN',
        'غير مصرح: صاحب العملية فقط يملك صلاحية تعديل بياناتها قبل الإرسال.'
      );
    }

    const mergedPayload = sanitizeData({ ...existing.payload, ...patch });
    const updated: DeferredOperationRecord = {
      ...existing,
      payload: mergedPayload,
      dedupeKey: buildDedupeKey(
        existing.actorId,
        existing.type,
        existing.targetLabel,
        mergedPayload
      ),
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(updated);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    notifyListeners();
    return updated;
  } finally {
    db.close();
  }
}

export async function removePendingOperation(
  clientOperationId: string,
  options: { requesterId: string; confirmed: boolean }
): Promise<void> {
  if (!options.confirmed) {
    throw new DeferredQueueError(
      'CONFIRMATION_REQUIRED',
      'يتطلب حذف العملية المؤجلة من الواجهة تأكيداً صريحاً من صاحبها قبل الإرسال.'
    );
  }

  const db = await openUniAxisDb();
  try {
    const existing = await new Promise<DeferredOperationRecord | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(clientOperationId);
        req.onsuccess = () =>
          resolve(req.result as DeferredOperationRecord | undefined);
        req.onerror = () => reject(req.error);
      }
    );

    if (!existing) {
      throw new DeferredQueueError('OPERATION_NOT_FOUND', 'العملية غير موجودة في الطابور.');
    }
    if (existing.actorId !== options.requesterId) {
      throw new DeferredQueueError(
        'DELETION_FORBIDDEN',
        'ممنوع حذف عملية مؤجلة تخص مستخدماً آخر.'
      );
    }

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(clientOperationId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    notifyListeners();
  } finally {
    db.close();
  }
}

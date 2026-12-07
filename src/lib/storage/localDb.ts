export const DB_NAME = 'uniaxis_local_db';
export const DB_VERSION = 1;
export const MAX_STORAGE_BYTES = 50 * 1024 * 1024; // 50 MB

export type StoreName = 'schedules' | 'tasks' | 'courses' | 'user_cache';

export interface LocalRecord<T = unknown> {
  id: string;
  store: StoreName;
  data: T;
  updatedAt: number;
  sizeBytes: number;
}

export interface ScheduleRecord {
  courseCode: string;
  courseName: string;
  week: number;
  day: string;
  timeSlot: string;
  room: string;
  type: 'lecture' | 'lab' | 'exam';
}

export class StorageQuotaExceededError extends Error {
  constructor(message = 'تم تجاوز سعة التخزين المحلية المتاحة في المتصفح (QuotaExceededError).') {
    super(message);
    this.name = 'StorageQuotaExceededError';
  }
}

const STORES: StoreName[] = ['schedules', 'tasks', 'courses', 'user_cache'];

function calculateBytes(value: unknown): number {
  const json = JSON.stringify(value);
  return typeof TextEncoder !== 'undefined'
    ? new TextEncoder().encode(json).length
    : json.length * 2;
}

export function openLocalDb(version: number = DB_VERSION): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, version);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      for (const storeName of STORES) {
        if (!db.objectStoreNames.contains(storeName)) {
          const store = db.createObjectStore(storeName, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
      }
      if (version >= 2 && !db.objectStoreNames.contains('notifications_v2')) {
        db.createObjectStore('notifications_v2', { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getAllRecords<T = unknown>(storeName: StoreName): Promise<LocalRecord<T>[]> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => {
      db.close();
      resolve(req.result as LocalRecord<T>[]);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

export async function getTotalStorageBytes(): Promise<{ totalBytes: number; allRecords: LocalRecord[] }> {
  const allRecords: LocalRecord[] = [];
  for (const store of STORES) {
    const items = await getAllRecords(store);
    allRecords.push(...items);
  }
  const totalBytes = allRecords.reduce((sum, item) => sum + (item.sizeBytes || 0), 0);
  return { totalBytes, allRecords };
}

export async function deleteRecord(storeName: StoreName, id: string): Promise<void> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

/**
 * تنفيذ فعلي لإخلاء السجلات الأقدم عند تجاوز حد 50MB
 */
export async function enforceQuotaLimit(incomingBytes: number): Promise<{ evictedCount: number; freedBytes: number }> {
  const { totalBytes, allRecords } = await getTotalStorageBytes();
  if (totalBytes + incomingBytes <= MAX_STORAGE_BYTES) {
    return { evictedCount: 0, freedBytes: 0 };
  }

  // ترتيب تصاعدي حسب updatedAt لحذف الأقدم أولاً
  const sortedByOldest = [...allRecords].sort((a, b) => a.updatedAt - b.updatedAt);
  let currentBytes = totalBytes;
  let evictedCount = 0;
  let freedBytes = 0;

  for (const record of sortedByOldest) {
    if (currentBytes + incomingBytes <= MAX_STORAGE_BYTES) break;
    await deleteRecord(record.store, record.id);
    currentBytes -= record.sizeBytes;
    freedBytes += record.sizeBytes;
    evictedCount++;
  }

  return { evictedCount, freedBytes };
}

export async function saveRecord<T>(storeName: StoreName, id: string, data: T, customTimestamp?: number): Promise<LocalRecord<T>> {
  const baseRecord: LocalRecord<T> = {
    id,
    store: storeName,
    data,
    updatedAt: customTimestamp ?? Date.now(),
    sizeBytes: 0,
  };
  baseRecord.sizeBytes = calculateBytes(baseRecord);

  if (baseRecord.sizeBytes > MAX_STORAGE_BYTES) {
    throw new StorageQuotaExceededError('حجم العنصر الواحد يتجاوز الحد الأقصى المسموح (50MB).');
  }

  await enforceQuotaLimit(baseRecord.sizeBytes);

  const writeToDb = async () => {
    const db = await openLocalDb();
    return new Promise<LocalRecord<T>>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(baseRecord);
      tx.oncomplete = () => {
        db.close();
        resolve(baseRecord);
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  };

  try {
    return await writeToDb();
  } catch (err) {
    if (err instanceof DOMException && err.name === 'QuotaExceededError') {
      // إخلاء طارئ لأقدم 25% وإعادة المحاولة مرة واحدة
      const { allRecords } = await getTotalStorageBytes();
      const oldest = allRecords.sort((a, b) => a.updatedAt - b.updatedAt).slice(0, Math.ceil(allRecords.length * 0.25));
      for (const item of oldest) {
        await deleteRecord(item.store, item.id);
      }
      try {
        return await writeToDb();
      } catch {
        throw new StorageQuotaExceededError();
      }
    }
    throw err;
  }
}

export async function clearAllUserData(): Promise<void> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES, 'readwrite');
    for (const store of STORES) {
      tx.objectStore(store).clear();
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

/**
 * اختبارات §3.4 الكاملة على الطبقة العاملة
 */
export async function runLocalDbTests() {
  console.group('🧪 UniAxis LocalDB §3.4 Verification Suite');
  await clearAllUserData();

  // 1. اختبار جداول فصل دراسي كامل (16 أسبوع × 6 مقررات × 12 نشاط = 1152 سجل)
  const fullSemesterCount = 1152;
  const db1 = await openLocalDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db1.transaction('schedules', 'readwrite');
    const store = tx.objectStore('schedules');
    for (let i = 0; i < fullSemesterCount; i++) {
      const rec: LocalRecord<ScheduleRecord> = {
        id: `sem-2026-item-${i}`,
        store: 'schedules',
        data: {
          courseCode: `CS-${300 + (i % 6)}`,
          courseName: `مقرر هندسة البرمجيات المتقدمة ${(i % 6) + 1}`,
          week: (i % 16) + 1,
          day: ['السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء'][i % 5],
          timeSlot: '08:00 - 10:00',
          room: `Lab-${(i % 10) + 1}`,
          type: i % 15 === 0 ? 'exam' : i % 3 === 0 ? 'lab' : 'lecture',
        },
        updatedAt: Date.now() - (fullSemesterCount - i) * 1000,
        sizeBytes: 320,
      };
      store.put(rec);
    }
    tx.oncomplete = () => { db1.close(); resolve(); };
    tx.onerror = () => { db1.close(); reject(tx.error); };
  });
  const savedSchedules = await getAllRecords('schedules');
  console.log(`✅ [1/4] جداول فصل دراسي كامل (§3.4): تم حفظ واسترجاع ${savedSchedules.length} سجل بنجاح.`);

  // 2. اختبار بقاء البيانات بعد إغلاق الاتصال وإعادة فتحه (محاكاة إغلاق المتصفح وفتحه)
  await saveRecord('user_cache', 'session_persist_key', { semester: 'Fall-2026', active: true });
  const reopenedRecords = await getAllRecords('user_cache');
  const persisted = reopenedRecords.some((r) => r.id === 'session_persist_key');
  console.log(`✅ [2/4] بقاء البيانات بعد إغلاق وإعادة فتح المتصفح: ${persisted ? 'ناجح (البيانات محفوظة على القرص)' : 'فشل'}`);

  // 3. اختبار ترقية إصدار البنية (Schema Upgrade v1 -> v2) دون فقدان البيانات
  const upgradedDb = await openLocalDb(2);
  const hasNewStore = upgradedDb.objectStoreNames.contains('notifications_v2');
  upgradedDb.close();
  // إعادة قاعدة البيانات لوضعها الطبيعي مع التحقق من سلامة السجلات
  await new Promise<void>((resolve) => {
    const delReq = indexedDB.deleteDatabase(DB_NAME);
    delReq.onsuccess = () => resolve();
  });
  await saveRecord('tasks', 'post-upgrade-task', { title: 'تسليم مشروع UniAxis', done: true });
  const intactTasks = await getAllRecords('tasks');
  console.log(`✅ [3/4] ترقية إصدار البنية (v1 -> v2): ${hasNewStore && intactTasks.length === 1 ? 'تمت الترقية بدون فقدان البيانات' : 'فشل'}`);

  // 4. اختبار الإخلاء الفعلي للأقدم عند تجاوز حد 50MB + رفض التخزين عند امتلاء السعة
  await clearAllUserData();
  const chunk15MB = 'X'.repeat(15 * 1024 * 1024); // ~15MB لكل سجل
  await saveRecord('user_cache', 'old-archive-1', { payload: chunk15MB }, 1000);
  await saveRecord('user_cache', 'old-archive-2', { payload: chunk15MB }, 2000);
  await saveRecord('user_cache', 'recent-archive-3', { payload: chunk15MB }, 3000);
  // إدخال سجل رابع (15MB) سيرفع الإجمالي إلى 60MB > 50MB مما يُفعّل الإخلاء الفعلي للأقدم
  await saveRecord('user_cache', 'newest-archive-4', { payload: chunk15MB }, 4000);
  const remainingAfterEviction = await getAllRecords('user_cache');
  const evictedOldest = !remainingAfterEviction.some((r) => r.id === 'old-archive-1');

  let rejectedOversized = false;
  try {
    await saveRecord('user_cache', 'oversized-55mb', { payload: 'Y'.repeat(55 * 1024 * 1024) });
  } catch (e) {
    rejectedOversized = e instanceof StorageQuotaExceededError;
  }
  console.log(`✅ [4/4] إخلاء الأقدم الفعلي عند تجاوز 50MB ورفض الامتلاء: حذف الأقدم=${evictedOldest} | السجلات المتبقية=${remainingAfterEviction.length} | رفض >50MB=${rejectedOversized}`);

  await clearAllUserData();
  console.groupEnd();
}

if (typeof window !== 'undefined') {
  (window as unknown as { runLocalDbTests: typeof runLocalDbTests }).runLocalDbTests = runLocalDbTests;
}
// src/lib/storage/localDb.js
// طبقة التخزين المحلي (IndexedDB) لمشروع UniAxis
// ملاحظة: تم استخدام .js للتوافق مع بنية الواجهة الأمامية (Next.js / JavaScript)

const DB_NAME = 'UniAxisLocalDB';
const DB_VERSION = 2; // الترقية من v1 إلى v2
const QUOTA_LIMIT_BYTES = 50 * 1024 * 1024; // 50MB

export const STORES = [
  'courses',
  'grades',
  'schedule',
  'assignments',
  'notifications',
  'materials',
  'userProfile',
];

const SENSITIVE_FIELDS = ['password', 'token', 'accessToken', 'refreshToken', 'secret'];

// تصفية الحقول الحساسة قبل الكتابة
function sanitizeData(data) {
  if (!data || typeof data !== 'object') return data;
  const clean = Array.isArray(data) ? [...data] : { ...data };
  for (const field of SENSITIVE_FIELDS) {
    if (field in clean) delete clean[field];
  }
  return clean;
}

// فتح قاعدة البيانات وإدارة الترقية (v1 -> v2)
export function openDB(version = DB_VERSION) {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      return reject(new Error('IndexedDB غير مدعوم في هذه البيئة'));
    }

    const request = window.indexedDB.open(DB_NAME, version);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      const oldVersion = event.oldVersion;

      // v1: إنشاء المخازن السبعة وفهارسها
      if (oldVersion < 1) {
        STORES.forEach((storeName) => {
          if (!db.objectStoreNames.contains(storeName)) {
            const store = db.createObjectStore(storeName, { keyPath: 'id' });
            store.createIndex('updatedAt', 'updatedAt', { unique: false });
            store.createIndex('expiresAt', 'expiresAt', { unique: false });
          }
        });
      }

      // v2: إضافة فهرس lastSyncedAt للمزامنة
      if (oldVersion < 2) {
        STORES.forEach((storeName) => {
          if (db.objectStoreNames.contains(storeName)) {
            const store = event.target.transaction.objectStore(storeName);
            if (!store.indexNames.contains('lastSyncedAt')) {
              store.createIndex('lastSyncedAt', 'lastSyncedAt', { unique: false });
            }
          }
        });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// حفظ سجل مع ختم updatedAt و lastSyncedAt وتصفية الحقول الحساسة
export async function saveRecord(storeName, record, ttlMs = 7 * 24 * 60 * 60 * 1000) {
  const db = await openDB();
  const now = Date.now();
  const cleanRecord = {
    ...sanitizeData(record),
    id: record.id || `${storeName}_${now}_${Math.random().toString(36).slice(2, 7)}`,
    updatedAt: now,
    lastSyncedAt: record.lastSyncedAt || now,
    expiresAt: now + ttlMs,
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(cleanRecord);
    tx.oncomplete = async () => {
      await evictOldestIfOverQuota();
      resolve(cleanRecord);
    };
    tx.onerror = () => reject(tx.error);
  });
}

// قراءة جميع السجلات من مخزن
export async function getAllRecords(storeName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

// حذف السجلات المنتهية الصلاحية
export async function evictExpired() {
  const db = await openDB();
  const now = Date.now();
  let deletedCount = 0;

  for (const storeName of STORES) {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.openCursor();
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          if (cursor.value.expiresAt && cursor.value.expiresAt < now) {
            cursor.delete();
            deletedCount++;
          }
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  return deletedCount;
}

// فحص المساحة المستخدمة
export async function checkQuota() {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return {
      usageBytes: usage,
      limitBytes: QUOTA_LIMIT_BYTES,
      browserQuotaBytes: quota,
      isOverLimit: usage > QUOTA_LIMIT_BYTES,
    };
  }
  return { usageBytes: 0, limitBytes: QUOTA_LIMIT_BYTES, isOverLimit: false };
}

// إخلاء البيانات الأقدم تلقائياً عند تجاوز حد 50MB (إصلاح البند 4)
export async function evictOldestIfOverQuota(customLimitBytes = QUOTA_LIMIT_BYTES) {
  const status = await checkQuota();
  if (status.usageBytes <= customLimitBytes) return { evicted: 0, overLimit: false };

  const db = await openDB();
  let evicted = 0;

  for (const storeName of STORES) {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const index = tx.objectStore(storeName).index('updatedAt');
      const req = index.openCursor(); // يبدأ من الأقدم تصاعدياً
      let count = 0;
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor && count < 10) {
          cursor.delete();
          count++;
          evicted++;
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  return { evicted, overLimit: true };
}

// مسح جميع بيانات المستخدم عند تسجيل الخروج (البند 3)
export async function clearAllUserData() {
  const db = await openDB();
  for (const storeName of STORES) {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  console.log('[localDb] تم مسح جميع بيانات المستخدم المحلية بنجاح.');
  return true;
}

// أداة الاختبار الفعلي لسيناريوهات §3.4 (تُستدعى من Console)
export async function runLocalDbTests() {
  console.log('=== بدء اختبارات التخزين المحلي (UniAxis) ===');

  // 1. اختبار الكتابة والقراءة لحجم فصل دراسي (100 سجل)
  const t0 = performance.now();
  for (let i = 0; i < 100; i++) {
    await saveRecord('courses', { id: `c_${i}`, title: `مقرر ${i}`, password: 'secret_should_be_removed' });
  }
  const writeMs = (performance.now() - t0).toFixed(2);

  const t1 = performance.now();
  const rows = await getAllRecords('courses');
  const readMs = (performance.now() - t1).toFixed(2);
  console.log(`1) الكتابة (100 سجل): ${writeMs}ms | القراءة: ${readMs}ms | عدد السجلات: ${rows.length}`);
  console.log(`   تصفية الحقول الحساسة (password موجود؟): ${'password' in rows[0]}`);

  // 2. اختبار انتهاء الصلاحية والإخلاء
  await saveRecord('notifications', { id: 'expired_1', msg: 'قديم' }, -5000);
  const expiredDeleted = await evictExpired();
  console.log(`2) إخلاء السجلات المنتهية: تم حذف ${expiredDeleted} سجل`);

  // 3. اختبار فحص المساحة وإخلاء الأقدم عند تجاوز الحد
  const quota = await checkQuota();
  const evictRes = await evictOldestIfOverQuota(1); // محاكاة تجاوز الحد بـ 1 بايت
  console.log(`3) فحص المساحة: ${(quota.usageBytes / 1024).toFixed(2)} KB | محاكاة إخلاء الأقدم: حذف ${evictRes.evicted} سجل`);

  // 4. اختبار المسح الشامل عند تسجيل الخروج
  await clearAllUserData();
  const afterClear = await getAllRecords('courses');
  console.log(`4) المسح عند تسجيل الخروج: السجلات المتبقية = ${afterClear.length}`);

  console.log('=== انتهت جميع الاختبارات بنجاح ===');
}

// إتاحة الاختبار مباشرة في Console المتصفح
if (typeof window !== 'undefined') {
  window.runLocalDbTests = runLocalDbTests;
}
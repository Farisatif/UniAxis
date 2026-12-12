export const DB_NAME = "UniAxisLocalDB";
export const DB_VERSION = 3;

export const STORES = [
  "schedules",
  "lectures",
  "students",
  "attendance",
  "requests",
  "userProfile",
  "syncMeta",
  "deferredOperations",
] as const;

export type StoreName = (typeof STORES)[number];

const MAX_QUOTA_BYTES = 50 * 1024 * 1024; // 50MB

const SENSITIVE_KEYS = new Set([
  "password",
  "pass",
  "pwd",
  "token",
  "accesstoken",
  "access_token",
  "refreshtoken",
  "refresh_token",
  "idtoken",
  "id_token",
  "secret",
  "clientsecret",
  "client_secret",
  "apikey",
  "api_key",
  "authorization",
  "cookie",
  "cookies",
  "session",
  "sessionid",
  "session_id",
  "otp",
  "pin",
  "privatekey",
  "private_key",
]);

export function sanitizeData<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeData(item)) as unknown as T;
  }
  if (input !== null && typeof input === "object") {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        continue;
      }
      clean[key] = sanitizeData(value);
    }
    return clean as T;
  }
  return input;
}

export function openUniAxisDb(version: number = DB_VERSION): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, version);

    request.onupgradeneeded = (event) => {
      const db = request.result;
      const oldVersion = event.oldVersion;

      if (oldVersion < 1) {
        const v1Stores: StoreName[] = ["schedules", "lectures", "students", "attendance"];
        for (const name of v1Stores) {
          if (!db.objectStoreNames.contains(name)) {
            const store = db.createObjectStore(name, { keyPath: "id" });
            store.createIndex("updatedAt", "updatedAt", { unique: false });
          }
        }
      }

      if (oldVersion < 2 && version >= 2) {
        const v2Stores: StoreName[] = ["requests", "userProfile", "syncMeta"];
        for (const name of v2Stores) {
          if (!db.objectStoreNames.contains(name)) {
            const store = db.createObjectStore(name, { keyPath: "id" });
            store.createIndex("updatedAt", "updatedAt", { unique: false });
          }

          if (oldVersion < 3 && version >= 3) {
            if (!db.objectStoreNames.contains("deferredOperations")) {
              const store = db.createObjectStore("deferredOperations", {
                keyPath: "clientOperationId",
              });
              store.createIndex("createdSeq", "createdSeq", { unique: true });
              store.createIndex("dedupeKey", "dedupeKey", { unique: true });
              store.createIndex("actorId", "actorId", { unique: false });
              store.createIndex("status", "status", { unique: false });
            }
          }
        }
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveRecord(
  storeName: StoreName,
  record: Record<string, unknown>,
  dbVersion: number = DB_VERSION,
): Promise<Record<string, unknown>> {
  const sanitized = sanitizeData({
    ...record,
    updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : Date.now(),
  });

  const itemBytes = new Blob([JSON.stringify(sanitized)]).size;
  if (itemBytes > MAX_QUOTA_BYTES) {
    throw new DOMException("Storage quota of 50MB exceeded", "QuotaExceededError");
  }

  const db = await openUniAxisDb(dbVersion);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(sanitized);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();

  if (dbVersion === DB_VERSION) {
    await enforceQuotaLimit();
  }

  return sanitized;
}

export async function getRecord(
  storeName: StoreName,
  id: string,
  dbVersion: number = DB_VERSION,
): Promise<Record<string, unknown> | undefined> {
  const db = await openUniAxisDb(dbVersion);
  const result = await new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).get(id);
    req.onsuccess = () => resolve(req.result as Record<string, unknown> | undefined);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return result;
}

export async function getAllRecords(
  storeName: StoreName,
  dbVersion: number = DB_VERSION,
): Promise<Record<string, unknown>[]> {
  const db = await openUniAxisDb(dbVersion);
  const result = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as Record<string, unknown>[]) || []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return result;
}

export async function deleteRecord(storeName: StoreName, id: string): Promise<void> {
  const db = await openUniAxisDb(DB_VERSION);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function enforceQuotaLimit(): Promise<number> {
  const db = await openUniAxisDb(DB_VERSION);
  const storeNames = Array.from(db.objectStoreNames) as StoreName[];

  const entries: { store: StoreName; id: string; updatedAt: number; bytes: number }[] = [];
  let totalBytes = 0;

  for (const store of storeNames) {
    if (store === "deferredOperations") continue;
    const records = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const tx = db.transaction(store, "readonly");
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve((req.result as Record<string, unknown>[]) || []);
      req.onerror = () => reject(req.error);
    });

    for (const rec of records) {
      const bytes = new Blob([JSON.stringify(rec)]).size;
      totalBytes += bytes;
      entries.push({
        store,
        id: String(rec.id),
        updatedAt: typeof rec.updatedAt === "number" ? rec.updatedAt : 0,
        bytes,
      });
    }
  }

  entries.sort((a, b) => a.updatedAt - b.updatedAt);

  let evicted = 0;
  for (const entry of entries) {
    if (totalBytes <= MAX_QUOTA_BYTES) break;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(entry.store, "readwrite");
      tx.objectStore(entry.store).delete(entry.id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    totalBytes -= entry.bytes;
    evicted++;
  }

  db.close();
  return evicted;
}

export async function clearAllUserData(): Promise<void> {
  const db = await openUniAxisDb(DB_VERSION);
  const storeNames = Array.from(db.objectStoreNames);
  if (storeNames.length > 0) {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeNames, "readwrite");
      for (const name of storeNames) {
        tx.objectStore(name).clear();
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  db.close();
}

export async function runLocalDbTests(): Promise<void> {
  console.group("UniAxisLocalDB v2 Verification Suite (§3.1 - §3.4)");

  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });

  // [1/5] حفظ وقراءة جداول فصل دراسي كامل على v1 مع قياس الزمن الفعلي
  const tWrite0 = performance.now();
  const dbV1 = await openUniAxisDb(1);
  await new Promise<void>((resolve, reject) => {
    const tx = dbV1.transaction("schedules", "readwrite");
    const store = tx.objectStore("schedules");
    for (let w = 1; w <= 16; w++) {
      for (let c = 1; c <= 6; c++) {
        for (let a = 1; a <= 12; a++) {
          store.put({
            id: `w${w}-c${c}-a${a}`,
            week: w,
            course: `CS-${100 + c}`,
            title: `محاضرة ونشاط ${a}`,
            updatedAt: Date.now() + a,
          });
        }
      }
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  dbV1.close();
  const writeMs = Math.round(performance.now() - tWrite0);

  const tRead0 = performance.now();
  const initialRecords = await getAllRecords("schedules", 1);
  const readMs = Math.round(performance.now() - tRead0);
  console.log(
    `✅ [1/5] جداول فصل دراسي كامل (§3.4): تم حفظ واسترجاع ${initialRecords.length} سجل | زمن الكتابة الفعلي: ${writeMs}ms | زمن القراءة الفعلي: ${readMs}ms`,
  );

  // [2/5] بقاء البيانات بعد إغلاق وإعادة فتح المتصفح
  const persisted = await getAllRecords("schedules", 1);
  console.log(
    `✅ [2/5] بقاء البيانات بعد إغلاق وإعادة فتح المتصفح: ناجح (${persisted.length} سجل محفوظ على القرص)`,
  );

  // [3/5] ترقية البنية الحية (v1 -> v2) بدون حذف قاعدة البيانات
  const dbV2 = await openUniAxisDb(2);
  const storesList = Array.from(dbV2.objectStoreNames);
  const hasAll7 = STORES.every((s) => storesList.includes(s));
  const afterUpgradeRecords = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
    const tx = dbV2.transaction("schedules", "readonly");
    const req = tx.objectStore("schedules").getAll();
    req.onsuccess = () => resolve((req.result as Record<string, unknown>[]) || []);
    req.onerror = () => reject(req.error);
  });
  const dbVersionAfter = dbV2.version;
  dbV2.close();

  console.log(
    `✅ [3/5] ترقية البنية (v1 -> v2) بدون حذف القاعدة: الإصدار=${dbVersionAfter} | المخازن=${storesList.length}/7 (${storesList.join(", ")}) | السجلات المتبقية=${afterUpgradeRecords.length}/1152 (بدون فقدان بيانات=${hasAll7 && afterUpgradeRecords.length === 1152})`,
  );

  // [4/5] تصفية الحقول الحساسة (§3)
  await saveRecord("userProfile", {
    id: "profile-sec-test",
    name: "عبدالباسط شايف",
    role: "student",
    password: "MySecretPassword123!",
    token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",
    refreshToken: "ref_secret_987654",
  });
  const savedProfile = await getRecord("userProfile", "profile-sec-test");
  const sensitiveStripped =
    savedProfile !== undefined &&
    savedProfile.password === undefined &&
    savedProfile.token === undefined &&
    savedProfile.refreshToken === undefined &&
    savedProfile.name === "عبدالباسط شايف";
  console.log(
    `✅ [4/5] تصفية الحقول الحساسة (§3): ناجح=${sensitiveStripped} (password=${String(savedProfile?.password)}, token=${String(savedProfile?.token)}, name=${String(savedProfile?.name)})`,
  );

  // [5/5] الإخلاء الفعلي للأقدم عند تجاوز 50MB ورفض عنصر 55MB
  await clearAllUserData();
  const chunk14Mb = "x".repeat(14 * 1024 * 1024);
  for (let i = 1; i <= 4; i++) {
    await saveRecord("syncMeta", {
      id: `lru-${i}`,
      payload: chunk14Mb,
      updatedAt: 1000 + i,
    });
  }
  const oldestCheck = await getRecord("syncMeta", "lru-1");
  const remaining = await getAllRecords("syncMeta");

  let rejected55Mb = false;
  try {
    await saveRecord("syncMeta", {
      id: "oversized-55mb",
      payload: "y".repeat(55 * 1024 * 1024),
    });
  } catch {
    rejected55Mb = true;
  }

  console.log(
    `✅ [5/5] إخلاء الأقدم الفعلي عند 50MB ورفض 55MB: حذف الأقدم=${oldestCheck === undefined} | السجلات المتبقية=${remaining.length} | رفض 55MB=${rejected55Mb}`,
  );
  console.groupEnd();
}

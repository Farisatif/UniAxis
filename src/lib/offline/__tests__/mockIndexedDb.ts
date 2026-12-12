// Spec-faithful persistent in-memory IndexedDB shim for Node/Vitest verification
type RecordItem = Record<string, unknown>;

interface StoreSchema {
  keyPath: string;
  records: Map<string, RecordItem>;
  indexes: Map<string, { keyPath: string; unique: boolean }>;
}

const databases = new Map<string, { version: number; stores: Map<string, StoreSchema> }>();
let forceNextWriteError: Error | null = null;

export function setForceNextWriteError(err: Error | null): void {
  forceNextWriteError = err;
}

export function resetMockIndexedDb(): void {
  databases.clear();
  forceNextWriteError = null;
}

function makeRequest<T>(executor: () => T, tx?: Record<string, unknown>): IDBRequest<T> {
  const req: Record<string, unknown> = {
    result: undefined,
    error: null,
    onsuccess: null,
    onerror: null,
  };
  queueMicrotask(() => {
    try {
      req.result = executor();
      if (typeof req.onsuccess === "function") {
        (req.onsuccess as (ev: unknown) => void)({ target: req });
      }
    } catch (e) {
      req.error = e;
      if (tx) tx.error = e;
      if (typeof req.onerror === "function") {
        (req.onerror as (ev: unknown) => void)({ target: req });
      }
    }
  });
  return req as unknown as IDBRequest<T>;
}

export function installMockIndexedDb(): void {
  const factory = {
    open(name: string, version: number = 1) {
      const openReq: Record<string, unknown> = {
        result: null,
        error: null,
        onsuccess: null,
        onerror: null,
        onupgradeneeded: null,
      };

      queueMicrotask(() => {
        let entry = databases.get(name);
        const oldVersion = entry ? entry.version : 0;
        if (!entry) {
          entry = { version, stores: new Map() };
          databases.set(name, entry);
        }

        const dbApi: Record<string, unknown> = {
          name,
          version,
          get objectStoreNames() {
            const list = Array.from(entry!.stores.keys());
            return {
              length: list.length,
              contains: (n: string) => entry!.stores.has(n),
              item: (i: number) => list[i] ?? null,
              [Symbol.iterator]: () => list[Symbol.iterator](),
            };
          },
          createObjectStore(storeName: string, opts?: { keyPath?: string }) {
            const schema: StoreSchema = {
              keyPath: opts?.keyPath ?? "id",
              records: new Map(),
              indexes: new Map(),
            };
            entry!.stores.set(storeName, schema);
            return {
              createIndex(idxName: string, keyPath: string, idxOpts?: { unique?: boolean }) {
                schema.indexes.set(idxName, { keyPath, unique: Boolean(idxOpts?.unique) });
              },
            };
          },
          transaction(storeNames: string | string[]) {
            const names = Array.isArray(storeNames) ? storeNames : [storeNames];
            const tx: Record<string, unknown> = {
              error: null,
              oncomplete: null,
              onerror: null,
              onabort: null,
              objectStore(sName: string) {
                if (!names.includes(sName)) {
                  throw new Error(`Store ${sName} not in transaction`);
                }
                const schema = entry!.stores.get(sName);
                if (!schema) {
                  throw new Error(`Store ${sName} does not exist`);
                }
                return {
                  put(val: RecordItem) {
                    return makeRequest(() => {
                      if (forceNextWriteError) {
                        const err = forceNextWriteError;
                        forceNextWriteError = null;
                        throw err;
                      }
                      const key = String(val[schema.keyPath]);
                      schema.records.set(key, structuredClone(val));
                      return key;
                    }, tx);
                  },
                  add(val: RecordItem) {
                    return makeRequest(() => {
                      if (forceNextWriteError) {
                        const err = forceNextWriteError;
                        forceNextWriteError = null;
                        throw err;
                      }
                      const key = String(val[schema.keyPath]);
                      if (schema.records.has(key)) {
                        throw new Error("ConstraintError: Key already exists");
                      }
                      for (const [, idx] of schema.indexes) {
                        if (idx.unique) {
                          const idxVal = val[idx.keyPath];
                          for (const existing of schema.records.values()) {
                            if (existing[idx.keyPath] === idxVal) {
                              throw new Error(`ConstraintError: Unique index ${idx.keyPath}`);
                            }
                          }
                        }
                      }
                      schema.records.set(key, structuredClone(val));
                      return key;
                    }, tx);
                  },
                  get(key: string) {
                    return makeRequest(() => {
                      const found = schema.records.get(String(key));
                      return found ? structuredClone(found) : undefined;
                    });
                  },
                  getAll() {
                    return makeRequest(() =>
                      Array.from(schema.records.values()).map((r) => structuredClone(r)),
                    );
                  },
                  delete(key: string) {
                    return makeRequest(() => {
                      schema.records.delete(String(key));
                      return undefined;
                    });
                  },
                  clear() {
                    return makeRequest(() => {
                      schema.records.clear();
                      return undefined;
                    });
                  },
                };
              },
            };

            setTimeout(() => {
              if (tx.error && typeof tx.onerror === "function") {
                (tx.onerror as (ev: unknown) => void)({ target: tx });
              } else if (typeof tx.oncomplete === "function") {
                (tx.oncomplete as (ev: unknown) => void)({ target: tx });
              }
            }, 0);

            return tx;
          },
          close() {
            // closing handle preserves persisted database state
          },
        };

        openReq.result = dbApi;
        if (oldVersion < version) {
          entry.version = version;
          if (typeof openReq.onupgradeneeded === "function") {
            (openReq.onupgradeneeded as (ev: unknown) => void)({
              oldVersion,
              newVersion: version,
              target: openReq,
            });
          }
        }
        if (typeof openReq.onsuccess === "function") {
          (openReq.onsuccess as (ev: unknown) => void)({ target: openReq });
        }
      });

      return openReq;
    },
    deleteDatabase(name: string) {
      databases.delete(name);
      return makeRequest(() => undefined);
    },
  };

  Object.defineProperty(globalThis, "indexedDB", {
    value: factory,
    configurable: true,
    writable: true,
  });
}

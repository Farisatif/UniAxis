import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  AUTH_TOKEN_KEY,
  AUTH_USER_KEY,
  clearSession,
  getSession,
  saveSession,
  type StoredSession,
} from "./session";
import type { LoginUser } from "./loginAdapter";

/** محاكاة sessionStorage في الذاكرة داخل ملف الاختبار. */
function createMemoryStorage() {
  const store = new Map<string, string>();
  const storage = {
    get length() {
      return store.size;
    },
    clear: () => {
      store.clear();
    },
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    key: (index: number) => [...store.keys()][index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  } as Storage;
  return { store, storage };
}

const demoUser: LoginUser = {
  id: "00000000-0000-0000-0000-000000000001",
  email: "student@uniaxis.edu",
  name: "طالب تجريبي",
  roles: [{ id: "role-student", name: "student" }],
  departments: [{ id: "dept-cs", name: "علوم الحاسب" }],
};

let store: Map<string, string>;

beforeEach(() => {
  const created = createMemoryStorage();
  store = created.store;
  // session.ts تتحقق من `typeof window`، فنوفّر نافذة بمحاكاة sessionStorage.
  vi.stubGlobal("window", { sessionStorage: created.storage });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("جلسة الواجهة (sessionStorage)", () => {
  it("لا توجد جلسة قبل الحفظ", () => {
    expect(getSession()).toBeNull();
  });

  it("يحفظ الرمز وبيانات المستخدم بالمفتاحين المعتمدين ويعيد قراءتهما", () => {
    saveSession("real-token-abc", demoUser);
    expect(store.get(AUTH_TOKEN_KEY)).toBe("real-token-abc");
    expect(store.get(AUTH_USER_KEY)).toBe(JSON.stringify(demoUser));
    expect(AUTH_TOKEN_KEY).toBe("uniaxis.auth.token");
    expect(AUTH_USER_KEY).toBe("uniaxis.auth.user");

    const session: StoredSession | null = getSession();
    expect(session).toEqual({ token: "real-token-abc", user: demoUser });
  });

  it("يمسح الرمز وبيانات المستخدم معًا", () => {
    saveSession("real-token-abc", demoUser);
    clearSession();
    expect(getSession()).toBeNull();
    expect(store.has(AUTH_TOKEN_KEY)).toBe(false);
    expect(store.has(AUTH_USER_KEY)).toBe(false);
  });

  it("بيانات مستخدم تالفة (JSON غير صالح) تعيد null", () => {
    store.set(AUTH_TOKEN_KEY, "real-token-abc");
    store.set(AUTH_USER_KEY, "{ليس JSON صالحًا");
    expect(getSession()).toBeNull();
  });

  it("رمز بلا بيانات مستخدم يعيد null", () => {
    store.set(AUTH_TOKEN_KEY, "real-token-abc");
    expect(getSession()).toBeNull();
  });

  it("بيانات مستخدم ناقصة الحقول تعيد null", () => {
    store.set(AUTH_TOKEN_KEY, "real-token-abc");
    store.set(AUTH_USER_KEY, JSON.stringify({ id: "u1", email: "a@b.edu" }));
    expect(getSession()).toBeNull();
  });

  it("لا تُحفظ كلمة المرور أبدًا في أي مفتاح تخزين", () => {
    saveSession("real-token-abc", demoUser);
    for (const value of store.values()) {
      expect(value).not.toContain("كلمة-مرور-سرية");
    }
    // لا يوجد أصلًا مفتاح لكلمة مرور.
    for (const key of store.keys()) {
      expect(key.toLowerCase()).not.toContain("password");
    }
  });
});

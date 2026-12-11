import type { DemoStoreName } from "./demoTypes";

const DB_NAME = "studyhub_demo_db_v2";
const DB_VERSION = 1;
const LS_FALLBACK_KEY = "studyhub_demo_db_v2_fallback";

export const ALL_DEMO_STORES: DemoStoreName[] = [
  "meta",
  "profiles",
  "subscription",
  "curricula",
  "knowledgeNodes",
  "lessons",
  "questions",
  "assessments",
  "assessmentAttempts",
  "mastery",
  "lessonProgress",
  "lessonNotes",
  "bookmarks",
  "studySessions",
  "dailyGoals",
  "dailyQuests",
  "todos",
  "notes",
  "calendarEvents",
  "learningPaths",
  "achievements",
  "aiConversations",
  "resources",
];

function hasIndexedDB(): boolean {
  return typeof indexedDB !== "undefined" && typeof indexedDB.open === "function";
}

function getFallbackStorage(): Storage | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage restrictions
  }
  return null;
}

class MemoryAndLocalFallbackStore {
  private stores = new Map<DemoStoreName, Map<string, any>>();
  private loaded = false;

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    for (const s of ALL_DEMO_STORES) {
      this.stores.set(s, new Map());
    }
    const ls = getFallbackStorage();
    if (!ls) return;
    try {
      const raw = ls.getItem(LS_FALLBACK_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, Array<[string, any]>>;
      for (const storeName of ALL_DEMO_STORES) {
        const entries = parsed[storeName];
        if (Array.isArray(entries)) {
          this.stores.set(storeName, new Map(entries));
        }
      }
    } catch {
      // Ignore corrupt fallback cache
    }
  }

  private persist(): void {
    const ls = getFallbackStorage();
    if (!ls) return;
    try {
      const serialized: Record<string, Array<[string, any]>> = {};
      for (const storeName of ALL_DEMO_STORES) {
        serialized[storeName] = Array.from(this.stores.get(storeName)?.entries() ?? []);
      }
      ls.setItem(LS_FALLBACK_KEY, JSON.stringify(serialized));
    } catch {
      // Ignore quota errors
    }
  }

  get<T>(store: DemoStoreName, key: string): T | null {
    this.ensureLoaded();
    const val = this.stores.get(store)?.get(key);
    return val ? structuredClone(val) : null;
  }

  getAll<T>(store: DemoStoreName): T[] {
    this.ensureLoaded();
    return Array.from(this.stores.get(store)?.values() ?? []).map((item) =>
      structuredClone(item)
    );
  }

  put<T extends { id: string }>(store: DemoStoreName, value: T): T {
    this.ensureLoaded();
    let map = this.stores.get(store);
    if (!map) {
      map = new Map();
      this.stores.set(store, map);
    }
    const copy = structuredClone(value);
    map.set(value.id, copy);
    this.persist();
    return structuredClone(copy);
  }

  putMany<T extends { id: string }>(store: DemoStoreName, values: T[]): void {
    this.ensureLoaded();
    let map = this.stores.get(store);
    if (!map) {
      map = new Map();
      this.stores.set(store, map);
    }
    for (const val of values) {
      map.set(val.id, structuredClone(val));
    }
    this.persist();
  }

  delete(store: DemoStoreName, key: string): void {
    this.ensureLoaded();
    this.stores.get(store)?.delete(key);
    this.persist();
  }

  clearStore(store: DemoStoreName): void {
    this.ensureLoaded();
    this.stores.set(store, new Map());
    this.persist();
  }

  clearAll(): void {
    for (const s of ALL_DEMO_STORES) {
      this.stores.set(s, new Map());
    }
    this.loaded = true;
    this.persist();
  }
}

export class DemoDatabase {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private fallback = new MemoryAndLocalFallbackStore();
  private indexedDbFailed = false;

  isUsingIndexedDB(): boolean {
    return hasIndexedDB() && !this.indexedDbFailed;
  }

  private openDatabase(): Promise<IDBDatabase> {
    if (!hasIndexedDB() || this.indexedDbFailed) {
      return Promise.reject(new Error("IndexedDB unavailable"));
    }
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          for (const storeName of ALL_DEMO_STORES) {
            if (!db.objectStoreNames.contains(storeName)) {
              db.createObjectStore(storeName, { keyPath: "id" });
            }
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => {
            db.close();
            this.dbPromise = null;
          };
          resolve(db);
        };
        req.onerror = () => {
          this.indexedDbFailed = true;
          this.dbPromise = null;
          reject(req.error ?? new Error("Failed to open DemoDatabase"));
        };
      } catch (err) {
        this.indexedDbFailed = true;
        this.dbPromise = null;
        reject(err);
      }
    });

    return this.dbPromise;
  }

  async get<T>(store: DemoStoreName, key: string): Promise<T | null> {
    if (!this.isUsingIndexedDB()) {
      return this.fallback.get<T>(store, key);
    }
    try {
      const db = await this.openDatabase();
      return await new Promise<T | null>((resolve, reject) => {
        const tx = db.transaction(store, "readonly");
        const req = tx.objectStore(store).get(key);
        req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      this.indexedDbFailed = true;
      return this.fallback.get<T>(store, key);
    }
  }

  async getAll<T>(store: DemoStoreName): Promise<T[]> {
    if (!this.isUsingIndexedDB()) {
      return this.fallback.getAll<T>(store);
    }
    try {
      const db = await this.openDatabase();
      return await new Promise<T[]>((resolve, reject) => {
        const tx = db.transaction(store, "readonly");
        const req = tx.objectStore(store).getAll();
        req.onsuccess = () => resolve((req.result as T[]) ?? []);
        req.onerror = () => reject(req.error);
      });
    } catch {
      this.indexedDbFailed = true;
      return this.fallback.getAll<T>(store);
    }
  }

  async put<T extends { id: string }>(store: DemoStoreName, value: T): Promise<T> {
    if (!this.isUsingIndexedDB()) {
      return this.fallback.put(store, value);
    }
    try {
      const db = await this.openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(store, "readwrite");
        tx.objectStore(store).put(value);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return structuredClone(value);
    } catch {
      this.indexedDbFailed = true;
      return this.fallback.put(store, value);
    }
  }

  async putMany<T extends { id: string }>(
    store: DemoStoreName,
    values: T[]
  ): Promise<void> {
    if (values.length === 0) return;
    if (!this.isUsingIndexedDB()) {
      this.fallback.putMany(store, values);
      return;
    }
    try {
      const db = await this.openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(store, "readwrite");
        const objectStore = tx.objectStore(store);
        for (const item of values) {
          objectStore.put(item);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this.indexedDbFailed = true;
      this.fallback.putMany(store, values);
    }
  }

  async delete(store: DemoStoreName, key: string): Promise<void> {
    if (!this.isUsingIndexedDB()) {
      this.fallback.delete(store, key);
      return;
    }
    try {
      const db = await this.openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(store, "readwrite");
        tx.objectStore(store).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this.indexedDbFailed = true;
      this.fallback.delete(store, key);
    }
  }

  async clearStore(store: DemoStoreName): Promise<void> {
    if (!this.isUsingIndexedDB()) {
      this.fallback.clearStore(store);
      return;
    }
    try {
      const db = await this.openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(store, "readwrite");
        tx.objectStore(store).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this.indexedDbFailed = true;
      this.fallback.clearStore(store);
    }
  }

  async clearAll(): Promise<void> {
    this.fallback.clearAll();
    if (!this.isUsingIndexedDB()) return;
    try {
      const db = await this.openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(ALL_DEMO_STORES, "readwrite");
        for (const storeName of ALL_DEMO_STORES) {
          tx.objectStore(storeName).clear();
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this.indexedDbFailed = true;
    }
  }
}

export const demoDatabase = new DemoDatabase();

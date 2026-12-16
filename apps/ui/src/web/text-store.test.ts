// Tests of the stores of the browser version (ADR 0168): localStorage with its prefix, memory, the
// probe of a usable storage, and the cache that reads each key once and coalesces writes.
import { describe, expect, test, vi } from "vitest";

import {
  cachedTextStore,
  memoryTextStore,
  STORAGE_PREFIX,
  storageTextStore,
  type TextStore,
  usableStorage,
} from "./text-store";

/** A `Storage` in memory, as jsdom's would be. */
function fakeStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => {
      items.clear();
    },
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => {
      items.delete(key);
    },
    setItem: (key, value) => {
      items.set(key, value);
    },
  };
}

describe.each([
  ["storageTextStore", () => storageTextStore(fakeStorage())],
  ["memoryTextStore", () => memoryTextStore()],
])("%s", (_name, create: () => TextStore) => {
  test("reads what it wrote, and nothing for an unknown or removed key", async () => {
    const store = create();
    expect(await store.read("slot-0")).toBeUndefined();
    await store.write("slot-0", "save");
    expect(await store.read("slot-0")).toBe("save");
    await store.remove("slot-0");
    await store.remove("slot-0");
    expect(await store.read("slot-0")).toBeUndefined();
  });
});

describe("storageTextStore", () => {
  test("keeps its keys under the game's prefix", async () => {
    const storage = fakeStorage();
    storage.setItem("other", "page");
    await storageTextStore(storage).write("settings", "{}");
    expect(storage.getItem(`${STORAGE_PREFIX}settings`)).toBe("{}");
    expect(await storageTextStore(storage).read("other")).toBeUndefined();
  });

  test("rejects a write the storage refuses", async () => {
    const storage = fakeStorage();
    storage.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    await expect(storageTextStore(storage).write("slot-0", "save")).rejects.toThrow("full");
  });
});

describe("usableStorage", () => {
  test("is the storage when it can store a text, and leaves no probe behind", () => {
    const storage = fakeStorage();
    expect(usableStorage(() => storage)).toBe(storage);
    expect(storage.length).toBe(0);
  });

  test("is undefined when getting or writing the storage throws", () => {
    expect(
      usableStorage(() => {
        throw new DOMException("blocked", "SecurityError");
      }),
    ).toBeUndefined();
    const full = fakeStorage();
    full.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    expect(usableStorage(() => full)).toBeUndefined();
  });
});

/** A store whose writes wait until the test lets them finish. */
function slowStore() {
  const inner = memoryTextStore();
  const writes: { key: string; text: string; finish: () => void; fail: () => void }[] = [];
  const store: TextStore = {
    read: vi.fn(inner.read),
    write: (key, text) =>
      new Promise<void>((resolve, reject) => {
        writes.push({
          key,
          text,
          finish: () => {
            void inner.write(key, text).then(resolve);
          },
          fail: () => {
            reject(new Error("offline"));
          },
        });
      }),
    remove: vi.fn(inner.remove),
  };
  return { store, writes, inner };
}

describe("cachedTextStore", () => {
  test("reads each key from the store once", async () => {
    const { store, inner } = slowStore();
    await inner.write("settings", "{}");
    const cached = cachedTextStore(store);
    expect(await cached.read("settings")).toBe("{}");
    expect(await cached.read("settings")).toBe("{}");
    expect(await cached.read("slot-0")).toBeUndefined();
    expect(await cached.read("slot-0")).toBeUndefined();
    expect(store.read).toHaveBeenCalledTimes(2);
  });

  test("answers reads with the newest text at once, before its write is done", async () => {
    const { store, writes } = slowStore();
    const cached = cachedTextStore(store);
    void cached.write("slot-0", "one");
    expect(await cached.read("slot-0")).toBe("one");
    expect(store.read).not.toHaveBeenCalled();
    writes[0]?.finish();
  });

  test("writes a key one write at a time and keeps only the newest waiting text", async () => {
    const { store, writes, inner } = slowStore();
    const cached = cachedTextStore(store);
    const settled: string[] = [];
    const first = cached.write("slot-0", "one").then(() => settled.push("one"));
    const second = cached.write("slot-0", "two").then(() => settled.push("two"));
    const third = cached.write("slot-0", "three").then(() => settled.push("three"));
    await Promise.resolve();
    expect(writes.map((write) => write.text)).toEqual(["one"]);
    writes[0]?.finish();
    await first;
    await vi.waitFor(() => {
      expect(writes.map((write) => write.text)).toEqual(["one", "three"]);
    });
    writes[1]?.finish();
    await Promise.all([second, third]);
    expect(settled).toEqual(["one", "two", "three"]);
    expect(await inner.read("slot-0")).toBe("three");
  });

  test("writes different keys side by side", async () => {
    const { store, writes } = slowStore();
    const cached = cachedTextStore(store);
    void cached.write("slot-0", "save");
    void cached.write("slot-0-backup", "old");
    await Promise.resolve();
    expect(writes.map((write) => write.key)).toEqual(["slot-0", "slot-0-backup"]);
  });

  test("rejects every caller of a failed write and goes on with the next one", async () => {
    const { store, writes } = slowStore();
    const cached = cachedTextStore(store);
    const failed = cached.write("slot-0", "one");
    await Promise.resolve();
    writes[0]?.fail();
    await expect(failed).rejects.toThrow("offline");
    const next = cached.write("slot-0", "two");
    await vi.waitFor(() => {
      expect(writes).toHaveLength(2);
    });
    writes[1]?.finish();
    await expect(next).resolves.toBeUndefined();
  });

  test("removes a key and reads it as gone", async () => {
    const { store, inner } = slowStore();
    await inner.write("slot-1", "save");
    const cached = cachedTextStore(store);
    await cached.remove("slot-1");
    expect(await cached.read("slot-1")).toBeUndefined();
    expect(await inner.read("slot-1")).toBeUndefined();
  });

  test("keeps a text written while the first read of its key ran", async () => {
    const inner = memoryTextStore();
    await inner.write("settings", "old");
    let finishRead: (() => void) | undefined;
    const store: TextStore = {
      ...inner,
      read: (key) =>
        new Promise((resolve) => {
          finishRead = () => {
            void inner.read(key).then(resolve);
          };
        }),
    };
    const cached = cachedTextStore(store);
    const reading = cached.read("settings");
    void cached.write("settings", "new");
    finishRead?.();
    expect(await reading).toBe("new");
  });
});

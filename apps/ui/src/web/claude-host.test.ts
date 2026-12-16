// Tests of the browser version inside a claude.ai artifact (ADR 0168): finding `window.claude`,
// waiting for a capability at most a while, checking what the platform hands over, and the
// player's private store of documents.
import { describe, expect, test, vi } from "vitest";

import {
  claudeHostOf,
  type HostDb,
  type HostDocument,
  hostDbTextStore,
  hostUserId,
  isHostDb,
  isHostDownloads,
  isHostUser,
  useCapability,
} from "./claude-host";

const never = (): Promise<void> => new Promise(() => undefined);
const atOnce = (): Promise<void> => Promise.resolve();

/** A document store in memory with the shape of the artifact's. */
function fakeDb() {
  const documents = new Map<string, Record<string, unknown>>();
  const db: HostDb = {
    doc: (path): HostDocument => ({
      get: () => {
        const body = documents.get(path);
        return Promise.resolve({ exists: body !== undefined, data: () => body });
      },
      set: (data) => {
        documents.set(path, data);
        return Promise.resolve();
      },
      delete: () => {
        documents.delete(path);
        return Promise.resolve();
      },
    }),
  };
  return { db, documents };
}

describe("claudeHostOf", () => {
  test("finds the platform's use and calls it on the platform's object", async () => {
    const claude = {
      tag: "platform",
      use(this: { tag: string }, name: string) {
        return Promise.resolve(`${this.tag}:${name}`);
      },
    };
    const host = claudeHostOf({ claude });
    expect(await host?.use("db")).toBe("platform:db");
  });

  test("is undefined outside an artifact or without use", () => {
    expect(claudeHostOf({})).toBeUndefined();
    expect(claudeHostOf({ claude: null })).toBeUndefined();
    expect(claudeHostOf({ claude: { use: "no" } })).toBeUndefined();
  });
});

describe("useCapability", () => {
  const db = { doc: () => undefined };

  test("gives the capability when the platform hands over its shape", async () => {
    const host = { use: vi.fn(() => Promise.resolve(db)) };
    expect(await useCapability(host, "db", isHostDb, never)).toBe(db);
    expect(host.use).toHaveBeenCalledWith("db");
  });

  test("is undefined for null, another shape, a failure or no answer in time", async () => {
    expect(await useCapability({ use: () => Promise.resolve(null) }, "db", isHostDb, never)).toBe(
      undefined,
    );
    expect(await useCapability({ use: () => Promise.resolve({}) }, "db", isHostDb, never)).toBe(
      undefined,
    );
    expect(
      await useCapability({ use: () => Promise.reject(new Error("x")) }, "db", isHostDb, never),
    ).toBeUndefined();
    expect(
      await useCapability({ use: () => new Promise(() => undefined) }, "db", isHostDb, atOnce),
    ).toBeUndefined();
  });

  test("waits the given time", async () => {
    const wait = vi.fn(atOnce);
    await useCapability({ use: () => new Promise(() => undefined) }, "x", isHostDb, wait, 42);
    expect(wait).toHaveBeenCalledWith(42);
  });
});

describe("the capability checks", () => {
  test("tell the shapes apart", () => {
    expect(isHostDb({ doc: () => undefined })).toBe(true);
    expect(isHostDownloads({ save: () => undefined })).toBe(true);
    expect(isHostUser({ id: () => undefined })).toBe(true);
    for (const check of [isHostDb, isHostDownloads, isHostUser]) {
      expect(check(null)).toBe(false);
      expect(check({})).toBe(false);
      expect(check("db")).toBe(false);
    }
  });
});

describe("hostUserId", () => {
  test("is the player's ID, or undefined when there is none or it fails", async () => {
    expect(await hostUserId({ id: () => Promise.resolve("u1") })).toBe("u1");
    expect(await hostUserId({ id: () => Promise.resolve(null) })).toBeUndefined();
    expect(await hostUserId({ id: () => Promise.resolve("") })).toBeUndefined();
    expect(await hostUserId({ id: () => Promise.reject(new Error("x")) })).toBeUndefined();
  });
});

describe("hostDbTextStore", () => {
  test("keeps each key as a private document with its text", async () => {
    const { db, documents } = fakeDb();
    const store = hostDbTextStore(db, "u1");
    expect(await store.read("slot-0")).toBeUndefined();
    await store.write("slot-0", "save");
    expect(documents.get("data/users/u1/slot-0")).toEqual({ text: "save" });
    expect(await store.read("slot-0")).toBe("save");
    await store.remove("slot-0");
    expect(documents.has("data/users/u1/slot-0")).toBe(false);
  });

  test("reads a document without a text as no text", async () => {
    const { db, documents } = fakeDb();
    documents.set("data/users/u1/settings", { text: 3 });
    expect(await hostDbTextStore(db, "u1").read("settings")).toBeUndefined();
  });
});

// @vitest-environment jsdom
// Tests of the choice where the browser version keeps its files (ADR 0168): the artifact's
// private store with its downloads, else localStorage, else memory.
import { describe, expect, test, vi } from "vitest";

import { chooseWebHost } from "./web-host";

const atOnce = (): Promise<void> => Promise.resolve();
const blocked = (): Storage => {
  throw new DOMException("blocked", "SecurityError");
};

/** A platform that hands over `capabilities` by name. */
function platform(capabilities: Readonly<Record<string, unknown>>) {
  return {
    claude: { use: (name: string) => Promise.resolve(capabilities[name] ?? null) },
  };
}

const documents = new Map<string, Record<string, unknown>>();
const db = {
  doc: (path: string) => ({
    get: () =>
      Promise.resolve({
        exists: documents.has(path),
        data: () => documents.get(path),
      }),
    set: (data: Record<string, unknown>) => {
      documents.set(path, data);
      return Promise.resolve();
    },
    delete: () => {
      documents.delete(path);
      return Promise.resolve();
    },
  }),
};
const user = { id: () => Promise.resolve("u1") };

describe("chooseWebHost", () => {
  test("keeps the files in the artifact's private store when it has one", async () => {
    const host = await chooseWebHost({
      window: platform({ db, user }),
      localStorage: blocked,
      wait: atOnce,
    });
    expect(host.storage).toBe("artifact");
    await host.store.write("settings", "{}");
    expect(documents.get("data/users/u1/settings")).toEqual({ text: "{}" });
    expect(host.saveFile).toBeUndefined();
  });

  test("offers downloads through the artifact, and a declined one as canceled", async () => {
    const save = vi.fn(() => Promise.resolve({ status: "saved" }));
    const host = await chooseWebHost({
      window: platform({ db, user, downloads: { save } }),
      localStorage: blocked,
      wait: atOnce,
    });
    expect(await host.saveFile?.("max.json", "{}")).toBe("saved");
    expect(save).toHaveBeenCalledWith({ filename: "max.json", data: "{}" });
    save.mockRejectedValueOnce({ code: "declined" });
    expect(await host.saveFile?.("max.json", "{}")).toBe("canceled");
  });

  test("uses localStorage in an artifact without a private store, and in any browser", async () => {
    const storage = window.localStorage;
    for (const window of [platform({ db }), platform({ user }), {}]) {
      const host = await chooseWebHost({ window, localStorage: () => storage, wait: atOnce });
      expect(host.storage).toBe("browser");
      expect(host.saveFile).toBeUndefined();
    }
  });

  test("keeps the files in memory when the browser blocks its storage", async () => {
    const host = await chooseWebHost({ window: {}, localStorage: blocked, wait: atOnce });
    expect(host.storage).toBe("memory");
  });
});

// @vitest-environment jsdom
// Tests of the desktop of the browser version (ADR 0168): save slots with their backups and the
// settings in a store, export and import through files, fullscreen, and quitting to the start.
import { afterEach, describe, expect, test, vi } from "vitest";

import type { ImportedFile } from "../desktop-api";
import {
  backupKey,
  type BrowserDesktopOptions,
  createBrowserDesktop,
  inputPickFile,
  linkSaveFile,
  MAX_IMPORT_LENGTH,
  readImportedFile,
  saveKey,
  SETTINGS_KEY,
} from "./browser-desktop";
import { memoryTextStore } from "./text-store";

function desktop(overrides: Partial<BrowserDesktopOptions> = {}) {
  const store = memoryTextStore();
  const options: BrowserDesktopOptions = {
    store,
    version: "1.2.3",
    document,
    saveFile: vi.fn(() => Promise.resolve("saved" as const)),
    pickFile: vi.fn(() =>
      Promise.resolve<ImportedFile>({ kind: "file", file: { kind: "text", text: "{}" } }),
    ),
    restart: vi.fn(),
    ...overrides,
  };
  return { api: createBrowserDesktop(options), store, options };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createBrowserDesktop", () => {
  test("names the game and its version, never in developer mode", async () => {
    expect(await desktop().api.getAppInfo()).toEqual({
      name: "PenguinOps",
      version: "1.2.3",
      developerMode: false,
    });
  });

  test("reads three empty slots from an empty store", async () => {
    expect(await desktop().api.saves.readSlots()).toEqual(
      Array.from({ length: 3 }, () => ({ save: { kind: "missing" }, backup: { kind: "missing" } })),
    );
  });

  test("keeps the save a new save replaces as the slot's backup", async () => {
    const { api, store } = desktop();
    await api.saves.writeSlot(1, "first");
    expect(await store.read(backupKey(1))).toBeUndefined();
    await api.saves.writeSlot(1, "second");
    expect(await store.read(saveKey(1))).toBe("second");
    expect(await store.read(backupKey(1))).toBe("first");
    expect((await api.saves.readSlots())[1]).toEqual({
      save: { kind: "text", text: "second" },
      backup: { kind: "text", text: "first" },
    });
  });

  test("restores the backup and keeps it, or throws without one", async () => {
    const { api, store } = desktop();
    await store.write(saveKey(0), "broken");
    await store.write(backupKey(0), "good");
    await api.saves.restoreBackup(0);
    expect(await store.read(saveKey(0))).toBe("good");
    expect(await store.read(backupKey(0))).toBe("good");
    await expect(api.saves.restoreBackup(2)).rejects.toThrow("Save slot 2 has no backup.");
  });

  test("deletes a slot's save and backup", async () => {
    const { api, store } = desktop();
    await api.saves.writeSlot(2, "one");
    await api.saves.writeSlot(2, "two");
    await api.saves.deleteSlot(2);
    expect(await store.read(saveKey(2))).toBeUndefined();
    expect(await store.read(backupKey(2))).toBeUndefined();
  });

  test.each([-1, 3, 1.5])("refuses the slot %s", async (slot) => {
    const { api } = desktop();
    await expect(api.saves.writeSlot(slot, "x")).rejects.toThrow(RangeError);
    await expect(api.saves.restoreBackup(slot)).rejects.toThrow(RangeError);
    await expect(api.saves.deleteSlot(slot)).rejects.toThrow(RangeError);
  });

  test("keeps the settings under their key", async () => {
    const { api, store } = desktop();
    expect(await api.settings.read()).toEqual({ kind: "missing" });
    await api.settings.write('{"format":1}');
    expect(await store.read(SETTINGS_KEY)).toBe('{"format":1}');
    expect(await api.settings.read()).toEqual({ kind: "text", text: '{"format":1}' });
  });

  test("exports and imports a save through the files it was given", async () => {
    const { api, options } = desktop();
    const texts = { title: "Export", fileType: "PenguinOps save" };
    expect(await api.saves.exportSave({ ...texts, text: "{}", fileName: "max.json" })).toBe(
      "saved",
    );
    expect(options.saveFile).toHaveBeenCalledWith("max.json", "{}");
    expect(await api.saves.importSave(texts)).toEqual({
      kind: "file",
      file: { kind: "text", text: "{}" },
    });
  });

  test("quits to the start after the close handler, also when it fails", async () => {
    const restart = vi.fn();
    const { api } = desktop({ restart });
    const order: string[] = [];
    api.setCloseHandler(() => {
      order.push("saved");
      return Promise.resolve();
    });
    api.quit();
    await vi.waitFor(() => {
      expect(restart).toHaveBeenCalledOnce();
    });
    expect(order).toEqual(["saved"]);

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    api.setCloseHandler(() => Promise.reject(new Error("offline")));
    api.quit();
    await vi.waitFor(() => {
      expect(restart).toHaveBeenCalledTimes(2);
    });
  });

  test("quits to the start without a close handler", async () => {
    const restart = vi.fn();
    desktop({ restart }).api.quit();
    await vi.waitFor(() => {
      expect(restart).toHaveBeenCalledOnce();
    });
  });
});

describe("saving when the page is hidden", () => {
  function setVisibility(state: DocumentVisibilityState) {
    Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }

  afterEach(() => {
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  });

  test("saves once when the page is hidden, and again after it was shown", () => {
    const { api } = desktop();
    const save = vi.fn(() => Promise.resolve());
    api.setCloseHandler(save);
    setVisibility("hidden");
    expect(save).toHaveBeenCalledOnce();
    // Leaving the page after it was hidden saves nothing more.
    window.dispatchEvent(new Event("pagehide"));
    expect(save).toHaveBeenCalledOnce();
    setVisibility("visible");
    setVisibility("hidden");
    expect(save).toHaveBeenCalledTimes(2);
  });

  test("saves when the page is left without being hidden first", () => {
    const { api } = desktop();
    const save = vi.fn(() => Promise.resolve());
    api.setCloseHandler(save);
    window.dispatchEvent(new Event("pagehide"));
    expect(save).toHaveBeenCalledOnce();
    // A page the browser shows again from its cache saves again when it is left again.
    window.dispatchEvent(new Event("pageshow"));
    window.dispatchEvent(new Event("pagehide"));
    expect(save).toHaveBeenCalledTimes(2);
  });

  test("does nothing before the game sets a close handler", () => {
    desktop();
    expect(() => {
      setVisibility("hidden");
    }).not.toThrow();
  });

  test("logs a save that fails", async () => {
    const { api } = desktop();
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    api.setCloseHandler(() => Promise.reject(new Error("quota exceeded")));
    setVisibility("hidden");
    await vi.waitFor(() => {
      expect(error).toHaveBeenCalledWith(
        "PenguinOps could not save when the page was hidden:",
        new Error("quota exceeded"),
      );
    });
  });
});

describe("the browser desktop's fullscreen", () => {
  /** A document whose fullscreen the test controls. */
  function fullscreenDocument(grant: boolean) {
    const target = new EventTarget();
    let element: Element | null = null;
    const root = document.createElement("html");
    const change = (on: boolean) => {
      element = on ? root : null;
      target.dispatchEvent(new Event("fullscreenchange"));
    };
    Object.assign(root, {
      requestFullscreen: () => {
        if (!grant) {
          return Promise.reject(new TypeError("needs a user gesture"));
        }
        change(true);
        return Promise.resolve();
      },
    });
    const fake = {
      addEventListener: target.addEventListener.bind(target),
      get fullscreenElement() {
        return element;
      },
      documentElement: root,
      exitFullscreen: () => {
        change(false);
        return Promise.resolve();
      },
    };
    return { document: fake as unknown as Document, change };
  }

  test("turns fullscreen on and off without telling the listener", async () => {
    const page = fullscreenDocument(true);
    const { api } = desktop({ document: page.document });
    const listener = vi.fn();
    api.display.setFullscreenListener(listener);
    await api.display.setFullscreen(true);
    expect(page.document.fullscreenElement).not.toBeNull();
    await api.display.setFullscreen(true);
    await api.display.setFullscreen(false);
    expect(page.document.fullscreenElement).toBeNull();
    expect(listener).not.toHaveBeenCalled();
  });

  test("tells the listener of a change the page did not ask for", () => {
    const page = fullscreenDocument(true);
    const { api } = desktop({ document: page.document });
    const listener = vi.fn();
    api.display.setFullscreenListener(listener);
    page.change(true);
    page.change(false);
    expect(listener.mock.calls).toEqual([[true], [false]]);
  });

  test("tells the listener that the window stayed when the browser refuses", async () => {
    const page = fullscreenDocument(false);
    const { api } = desktop({ document: page.document });
    const listener = vi.fn();
    api.display.setFullscreenListener(listener);
    await api.display.setFullscreen(true);
    expect(listener).toHaveBeenCalledExactlyOnceWith(false);
  });
});

describe("readImportedFile", () => {
  test("reads the text of a file", async () => {
    expect(await readImportedFile(new Blob(["{}"]))).toEqual({
      kind: "file",
      file: { kind: "text", text: "{}" },
    });
  });

  test("reads a text of the desktop's longest save, also when its bytes are more", async () => {
    const longest = "x".repeat(MAX_IMPORT_LENGTH);
    expect(await readImportedFile(new Blob([longest]))).toEqual({
      kind: "file",
      file: { kind: "text", text: longest },
    });
    // "ä" is two bytes in UTF-8: the file is 1.5 MiB, its text as long as the desktop allows.
    const umlauts = "ä".repeat(MAX_IMPORT_LENGTH);
    expect(await readImportedFile(new Blob([umlauts]))).toEqual({
      kind: "file",
      file: { kind: "text", text: umlauts },
    });
  });

  test("calls a file too large or that cannot be read unreadable", async () => {
    expect(await readImportedFile(new Blob(["x".repeat(MAX_IMPORT_LENGTH + 1)]))).toEqual({
      kind: "file",
      file: { kind: "unreadable" },
    });
    expect(await readImportedFile(new Blob(["ä".repeat(MAX_IMPORT_LENGTH + 1)]))).toEqual({
      kind: "file",
      file: { kind: "unreadable" },
    });
    const huge = new Blob(["x"]);
    Object.defineProperty(huge, "size", { value: MAX_IMPORT_LENGTH * 3 + 1 });
    const read = vi.fn(() => Promise.resolve("x"));
    huge.text = read;
    expect(await readImportedFile(huge)).toEqual({ kind: "file", file: { kind: "unreadable" } });
    expect(read).not.toHaveBeenCalled();
    const broken = new Blob(["{}"]);
    broken.text = () => Promise.reject(new Error("gone"));
    expect(await readImportedFile(broken)).toEqual({
      kind: "file",
      file: { kind: "unreadable" },
    });
  });
});

describe("linkSaveFile", () => {
  test("downloads the text as a file with the given name", async () => {
    const createObjectURL = vi.fn(() => "blob:save");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe("max.json");
      expect(this.href).toBe("blob:save");
    });
    expect(await linkSaveFile(document)("max.json", "{}")).toBe("saved");
    expect(click).toHaveBeenCalledOnce();
    await vi.waitFor(() => {
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:save");
    });
  });
});

describe("inputPickFile", () => {
  /** Picks with the file dialog, which `choose` answers. */
  function pick(choose: (input: HTMLInputElement) => void) {
    vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (
      this: HTMLInputElement,
    ) {
      choose(this);
    });
    return inputPickFile(document)();
  }

  test("reads the file the player chose", async () => {
    const result = pick((input) => {
      expect(input.type).toBe("file");
      expect(input.accept).toBe(".json,application/json");
      Object.defineProperty(input, "files", { value: [new File(["{}"], "max.json")] });
      input.dispatchEvent(new Event("change"));
    });
    expect(await result).toEqual({ kind: "file", file: { kind: "text", text: "{}" } });
  });

  test("is canceled when the player closes the dialog or chooses nothing", async () => {
    expect(await pick((input) => input.dispatchEvent(new Event("cancel")))).toEqual({
      kind: "canceled",
    });
    expect(
      await pick((input) => {
        Object.defineProperty(input, "files", { value: [] });
        input.dispatchEvent(new Event("change"));
      }),
    ).toEqual({ kind: "canceled" });
  });
});

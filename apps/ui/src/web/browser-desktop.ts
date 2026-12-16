// The desktop of the browser version (ADR 0168): the preload contract of the desktop app
// (`DesktopApi`, ADR 0033) built on a web page. The save slots and the settings are texts in a
// `TextStore` under the keys `slot-<n>`, `slot-<n>-backup` and `settings`, with the desktop's
// rules: a save replaces the slot's save and keeps the one before as its backup (ADR 0105). An
// export offers the save as a file to download, an import reads a file the player chooses, the
// display uses the browser's fullscreen, and quitting goes back to the start screen, because a
// page cannot close its tab.

import type {
  AppInfo,
  DesktopApi,
  ExportRequest,
  ImportedFile,
  StoredFile,
  StoredSlot,
} from "../desktop-api";
import { SAVE_SLOT_COUNT } from "../saves/save-slots";
import type { TextStore } from "./text-store";

/** The largest file an import reads, as on the desktop (`MAX_SAVE_TEXT_LENGTH`). */
export const MAX_IMPORT_BYTES = 1024 * 1024;

/** What the browser desktop is built on. */
export interface BrowserDesktopOptions {
  /** Where the save slots and the settings are kept. */
  readonly store: TextStore;
  /** The game's version, which the start screen shows. */
  readonly version: string;
  /** The page's document, for its fullscreen. */
  readonly document: Document;
  /** Offers `text` as a file named `fileName` to download; `canceled` when the player declines. */
  readonly saveFile: (fileName: string, text: string) => Promise<"saved" | "canceled">;
  /** Lets the player choose a file and reads it; `canceled` when they choose none. */
  readonly pickFile: () => Promise<ImportedFile>;
  /** Starts the page again, which shows the start screen. */
  readonly restart: () => void;
}

/** The store's key of a slot's save. */
export function saveKey(slot: number): string {
  return `slot-${String(slot)}`;
}

/** The store's key of a slot's backup. */
export function backupKey(slot: number): string {
  return `slot-${String(slot)}-backup`;
}

/** The store's key of the settings. */
export const SETTINGS_KEY = "settings";

function storedFile(text: string | undefined): StoredFile {
  return text === undefined ? { kind: "missing" } : { kind: "text", text };
}

function checkSlot(slot: number): void {
  if (!Number.isInteger(slot) || slot < 0 || slot >= SAVE_SLOT_COUNT) {
    throw new RangeError(`There is no save slot ${String(slot)}.`);
  }
}

export function createBrowserDesktop(options: BrowserDesktopOptions): DesktopApi {
  const { store, document } = options;
  const info: AppInfo = { name: "PenguinOps", version: options.version, developerMode: false };
  let closeHandler: (() => Promise<void>) | undefined;
  let fullscreenListener: ((on: boolean) => void) | undefined;
  // The fullscreen the page asked for, so that only other changes reach the listener.
  let requested: boolean | undefined;

  document.addEventListener("fullscreenchange", () => {
    const on = document.fullscreenElement !== null;
    if (requested === on) {
      requested = undefined;
      return;
    }
    requested = undefined;
    fullscreenListener?.(on);
  });

  return {
    getAppInfo: () => Promise.resolve(info),
    quit: () => {
      const handler = closeHandler ?? (() => Promise.resolve());
      void handler()
        .catch((error: unknown) => {
          console.error("PenguinOps could not save before quitting:", error);
        })
        .finally(options.restart);
    },
    setCloseHandler: (handler) => {
      closeHandler = handler;
    },
    saves: {
      readSlots: async () => {
        const slots: StoredSlot[] = [];
        for (let slot = 0; slot < SAVE_SLOT_COUNT; slot += 1) {
          slots.push({
            save: storedFile(await store.read(saveKey(slot))),
            backup: storedFile(await store.read(backupKey(slot))),
          });
        }
        return slots;
      },
      writeSlot: async (slot, text) => {
        checkSlot(slot);
        const before = await store.read(saveKey(slot));
        if (before !== undefined) {
          await store.write(backupKey(slot), before);
        }
        await store.write(saveKey(slot), text);
      },
      restoreBackup: async (slot) => {
        checkSlot(slot);
        const backup = await store.read(backupKey(slot));
        if (backup === undefined) {
          throw new Error(`Save slot ${String(slot)} has no backup.`);
        }
        await store.write(saveKey(slot), backup);
      },
      deleteSlot: async (slot) => {
        checkSlot(slot);
        // The save goes first, as on the desktop: a deletion that stops halfway shows the backup.
        await store.remove(saveKey(slot));
        await store.remove(backupKey(slot));
      },
      exportSave: (request: ExportRequest) => options.saveFile(request.fileName, request.text),
      importSave: () => options.pickFile(),
    },
    settings: {
      read: async () => storedFile(await store.read(SETTINGS_KEY)),
      write: (text) => store.write(SETTINGS_KEY, text),
    },
    display: {
      setFullscreen: async (on) => {
        if ((document.fullscreenElement !== null) === on) {
          return;
        }
        requested = on;
        try {
          await (on ? document.documentElement.requestFullscreen() : document.exitFullscreen());
        } catch {
          // A browser grants fullscreen only after a click or key, and a frame may not allow it
          // at all; the game then stays in the window and says so to the settings.
          requested = undefined;
          fullscreenListener?.(document.fullscreenElement !== null);
        }
      },
      setFullscreenListener: (listener) => {
        fullscreenListener = listener;
      },
    },
  };
}

/** Offers a file to download with a link, as a browser page does. */
export function linkSaveFile(document: Document) {
  return (fileName: string, text: string): Promise<"saved"> => {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    // The download has its own copy once it started.
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 0);
    return Promise.resolve("saved");
  };
}

/** Lets the player choose a save file with the browser's file dialog and reads it. */
export function inputPickFile(document: Document) {
  return (): Promise<ImportedFile> =>
    new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json,application/json";
      input.addEventListener("cancel", () => {
        resolve({ kind: "canceled" });
      });
      input.addEventListener("change", () => {
        const file = input.files?.[0];
        if (file === undefined) {
          resolve({ kind: "canceled" });
          return;
        }
        resolve(readImportedFile(file));
      });
      input.click();
    });
}

/** Reads a chosen file like the desktop does: too large or unreadable is `unreadable`. */
export async function readImportedFile(file: Blob): Promise<ImportedFile> {
  if (file.size > MAX_IMPORT_BYTES) {
    return { kind: "file", file: { kind: "unreadable" } };
  }
  try {
    return { kind: "file", file: { kind: "text", text: await file.text() } };
  } catch {
    return { kind: "file", file: { kind: "unreadable" } };
  }
}

// A stub of the desktop API (`window.penguinOps`, ADR 0033) for the screenshot tests (ROADMAP
// M3.15, ADR 0125): it lets the built renderer run in Playwright's Chromium without Electron, with
// fixed app facts, settings and save slots. It lives in this test workspace only, so it can never
// be part of the app; its type is the preload contract of apps/ui, so a change of the contract
// that the stub does not follow fails the type check.
import type { DesktopApi, StoredFile, StoredSlot } from "@penguin-ops/ui";

/** What the stub hands to the page. Plain data, so that Playwright can pass it into the page. */
export interface DesktopStubOptions {
  /** The app version that the start screen shows. */
  readonly version: string;
  /** Whether the developer mode is on (ADR 0127); off in the screenshot tests. */
  readonly developerMode: boolean;
  /** The settings file as the desktop would read it. */
  readonly settings: StoredFile;
  /** The files of the three save slots. */
  readonly slots: readonly StoredSlot[];
  /** The file that the import dialog "chooses". */
  readonly importedFile: StoredFile;
  /**
   * Whether the app facts hold a version that is no text, as only a broken desktop would send:
   * the start screen then fails while React draws it, and the error screen appears (ADR 0173).
   */
  readonly brokenVersion: boolean;
}

/**
 * Sets `window.penguinOps` to a desktop that answers from `options` and forgets every write.
 * Playwright runs this function in the page before the page's own scripts
 * (`page.addInitScript`), so it must not use anything outside its own body.
 */
export function installDesktopStub(options: DesktopStubOptions): void {
  const done = (): Promise<void> => Promise.resolve();
  // An object breaks the contract on purpose: React cannot draw it as text.
  const version: unknown = options.brokenVersion ? { broken: true } : options.version;
  const api: DesktopApi = {
    getAppInfo: () =>
      Promise.resolve({
        name: "PenguinOps",
        version: version as string,
        developerMode: options.developerMode,
      }),
    quit: () => undefined,
    setCloseHandler: () => undefined,
    saves: {
      readSlots: () => Promise.resolve(options.slots),
      writeSlot: done,
      restoreBackup: done,
      deleteSlot: done,
      exportSave: () => Promise.resolve("saved"),
      importSave: () => Promise.resolve({ kind: "file", file: options.importedFile }),
    },
    settings: {
      read: () => Promise.resolve(options.settings),
      write: done,
    },
    display: {
      setFullscreen: done,
      setFullscreenListener: () => undefined,
    },
  };
  Object.defineProperty(window, "penguinOps", { value: api });
}

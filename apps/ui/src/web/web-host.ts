// What the browser version runs on (ADR 0168): inside a claude.ai artifact, the player's private
// store and the artifact's downloads; in any other browser, `localStorage` and a download link;
// in a browser that keeps nothing, a store in memory. The choice is made once, when the page
// starts.

import {
  type ClaudeHost,
  claudeHostOf,
  hostDbTextStore,
  hostUserId,
  isHostDb,
  isHostDownloads,
  isHostUser,
  useCapability,
} from "./claude-host";
import {
  cachedTextStore,
  memoryTextStore,
  storageTextStore,
  type TextStore,
  usableStorage,
} from "./text-store";

/** Where the browser version keeps its files and how it offers a download. */
export interface WebHost {
  /** Where the texts are kept: `artifact`, `browser` or `memory`. */
  readonly storage: "artifact" | "browser" | "memory";
  readonly store: TextStore;
  /**
   * Offers a file to download through the artifact, or `undefined` to use a download link.
   * `canceled` when the player declines it.
   */
  readonly saveFile:
    ((fileName: string, text: string) => Promise<"saved" | "canceled">) | undefined;
}

/** What choosing the host needs from the page. */
export interface WebHostEnvironment {
  /** The page's `window`, where a claude.ai artifact finds `claude`. */
  readonly window: object;
  /** Gets the browser's `localStorage`; it may throw. */
  readonly localStorage: () => Storage;
  /** Waits `milliseconds`. */
  readonly wait: (milliseconds: number) => Promise<void>;
}

/** Chooses where the browser version keeps its files (see the file's comment). */
export async function chooseWebHost(environment: WebHostEnvironment): Promise<WebHost> {
  const claude = claudeHostOf(environment.window);
  const artifact = claude === undefined ? undefined : await artifactHost(claude, environment.wait);
  if (artifact !== undefined) {
    return artifact;
  }
  const storage = usableStorage(environment.localStorage);
  return storage === undefined
    ? { storage: "memory", store: memoryTextStore(), saveFile: undefined }
    : { storage: "browser", store: storageTextStore(storage), saveFile: undefined };
}

/** The artifact's private store and downloads, or `undefined` when it has no private store. */
async function artifactHost(
  claude: ClaudeHost,
  wait: (milliseconds: number) => Promise<void>,
): Promise<WebHost | undefined> {
  const [db, user, downloads] = await Promise.all([
    useCapability(claude, "db", isHostDb, wait),
    useCapability(claude, "user", isHostUser, wait),
    useCapability(claude, "downloads", isHostDownloads, wait),
  ]);
  const userId = user === undefined ? undefined : await hostUserId(user);
  if (db === undefined || userId === undefined) {
    return undefined;
  }
  return {
    storage: "artifact",
    // The store answers over the network: every key is read once and autosaves are coalesced.
    store: cachedTextStore(hostDbTextStore(db, userId)),
    saveFile:
      downloads === undefined
        ? undefined
        : async (fileName, text) => {
            try {
              await downloads.save({ filename: fileName, data: text });
              return "saved";
            } catch {
              return "canceled";
            }
          },
  };
}

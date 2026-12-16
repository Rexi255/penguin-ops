// Where the browser version keeps its files (ADR 0168): a store of texts by key, the stand-in for
// the save slot files and the settings file of the desktop app. Three stores exist: the browser's
// `localStorage`, the private store of a claude.ai artifact (`claude-host.ts`), and one in memory
// for a browser that keeps nothing. Every store is asynchronous, like the desktop's files.

/** Texts by key. */
export interface TextStore {
  /** The text of `key`, or `undefined` when it has none. */
  readonly read: (key: string) => Promise<string | undefined>;
  /** Stores `text` as the text of `key`. Rejects when it cannot be stored. */
  readonly write: (key: string, text: string) => Promise<void>;
  /** Removes the text of `key`; a key without a text stays without one. */
  readonly remove: (key: string) => Promise<void>;
}

/** The prefix of the game's keys in a `Storage` that other pages of the origin may share. */
export const STORAGE_PREFIX = "penguin-ops:";

/**
 * A store in a `Storage` such as `localStorage`, under keys with `STORAGE_PREFIX`. A storage that
 * throws (full, or blocked by the browser) rejects the call.
 */
export function storageTextStore(storage: Storage): TextStore {
  return {
    read: (key) => attempt(() => storage.getItem(STORAGE_PREFIX + key) ?? undefined),
    write: (key, text) =>
      attempt(() => {
        storage.setItem(STORAGE_PREFIX + key, text);
      }),
    remove: (key) =>
      attempt(() => {
        storage.removeItem(STORAGE_PREFIX + key);
      }),
  };
}

/** Runs `work` and turns what it returns or throws into a promise. */
function attempt<T>(work: () => T): Promise<T> {
  try {
    return Promise.resolve(work());
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
}

/** A store that keeps its texts only while the page is open. */
export function memoryTextStore(): TextStore {
  const texts = new Map<string, string>();
  return {
    read: (key) => Promise.resolve(texts.get(key)),
    write: (key, text) => {
      texts.set(key, text);
      return Promise.resolve();
    },
    remove: (key) => {
      texts.delete(key);
      return Promise.resolve();
    },
  };
}

/**
 * The `Storage` of the browser if it can store a text, else `undefined`: a browser or a sandboxed
 * frame may block it, so that reading the property or writing to it throws.
 */
export function usableStorage(get: () => Storage): Storage | undefined {
  try {
    const storage = get();
    const probe = `${STORAGE_PREFIX}probe`;
    storage.setItem(probe, probe);
    storage.removeItem(probe);
    return storage;
  } catch {
    return undefined;
  }
}

/**
 * A store in front of a slow one (ADR 0168): it remembers every text it read or wrote, so that a
 * key is read from `store` at most once, and it writes each key one write at a time. While a write
 * of a key runs, a newer text of the key waits, and a still newer one replaces it, so a burst of
 * autosaves becomes at most two writes; every caller's promise settles when a write that holds
 * its text, or a newer one, is done.
 */
export function cachedTextStore(store: TextStore): TextStore {
  const known = new Map<string, string | undefined>();
  const writers = new Map<string, KeyWriter>();

  function writerOf(key: string): KeyWriter {
    let writer = writers.get(key);
    if (writer === undefined) {
      writer = new KeyWriter((change) =>
        change.kind === "write" ? store.write(key, change.text) : store.remove(key),
      );
      writers.set(key, writer);
    }
    return writer;
  }

  return {
    read: async (key) => {
      if (known.has(key)) {
        return known.get(key);
      }
      const text = await store.read(key);
      // A write that began while the read ran is newer than what the read found.
      if (!known.has(key)) {
        known.set(key, text);
      }
      return known.get(key);
    },
    write: (key, text) => {
      known.set(key, text);
      return writerOf(key).push({ kind: "write", text });
    },
    remove: (key) => {
      known.set(key, undefined);
      return writerOf(key).push({ kind: "remove" });
    },
  };
}

/** A change of one key. */
type Change = { readonly kind: "write"; readonly text: string } | { readonly kind: "remove" };

/** A change that waits for the running write, with the callers waiting for it. */
interface Waiting {
  change: Change;
  readonly settles: { resolve: () => void; reject: (error: unknown) => void }[];
}

/** Runs the changes of one key one at a time, keeping only the newest one that waits. */
class KeyWriter {
  private running = false;
  private waiting: Waiting | undefined = undefined;

  constructor(private readonly apply: (change: Change) => Promise<void>) {}

  push(change: Change): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (this.waiting === undefined) {
        this.waiting = { change, settles: [{ resolve, reject }] };
      } else {
        this.waiting.change = change;
        this.waiting.settles.push({ resolve, reject });
      }
      if (!this.running) {
        void this.run();
      }
    });
  }

  private async run(): Promise<void> {
    this.running = true;
    while (this.waiting !== undefined) {
      const { change, settles } = this.waiting;
      this.waiting = undefined;
      try {
        await this.apply(change);
        for (const settle of settles) {
          settle.resolve();
        }
      } catch (error) {
        for (const settle of settles) {
          settle.reject(error);
        }
      }
    }
    this.running = false;
  }
}

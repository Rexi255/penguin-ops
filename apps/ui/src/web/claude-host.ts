// The browser version as a claude.ai artifact (ADR 0168). An artifact's page finds the platform's
// capabilities behind `window.claude.use(name)`; the game uses three of them, each optional:
//
// - `db` with `user`: the player's private documents under `data/users/<id>/`, which survive
//   reloads and republishes, one document `{ text }` per key of the `TextStore`;
// - `downloads`: the file a save export offers, since the frame may not download by itself.
//
// Everything the platform hands over is checked at run time before it is used, because its types
// are not part of this repository; whatever is missing or does not answer leaves the game to the
// browser's own storage and downloads.

import type { TextStore } from "./text-store";

/** A document of the artifact's store as far as the game uses it. */
export interface HostDocument {
  readonly get: () => Promise<{ readonly exists: boolean; readonly data: () => unknown }>;
  readonly set: (data: Record<string, unknown>) => Promise<void>;
  readonly delete: () => Promise<void>;
}

/** The artifact's document store as far as the game uses it. */
export interface HostDb {
  readonly doc: (path: string) => HostDocument;
}

/** The artifact's downloads as far as the game uses them. */
export interface HostDownloads {
  readonly save: (request: {
    readonly filename: string;
    readonly data: string;
  }) => Promise<unknown>;
}

/** What the platform gives the page: `use(name)` resolves a capability or `null`. */
export interface ClaudeHost {
  readonly use: (name: string) => Promise<unknown>;
}

/** How long the game waits for a capability before it plays without it. */
export const CAPABILITY_TIMEOUT_MS = 10_000;

/** The platform's `window.claude`, or `undefined` outside a claude.ai artifact. */
export function claudeHostOf(window: object): ClaudeHost | undefined {
  const host: unknown = Reflect.get(window, "claude");
  if (!isObject(host)) {
    return undefined;
  }
  const use: unknown = Reflect.get(host, "use");
  if (typeof use !== "function") {
    return undefined;
  }
  return { use: (name) => Promise.resolve(Reflect.apply(use, host, [name]) as unknown) };
}

/**
 * The capability `name`, checked by `isCapability`, or `undefined` when the platform has none,
 * hands over something else, fails or does not answer within `timeoutMs`.
 */
export async function useCapability<T>(
  host: ClaudeHost,
  name: string,
  isCapability: (value: unknown) => value is T,
  wait: (milliseconds: number) => Promise<void>,
  timeoutMs = CAPABILITY_TIMEOUT_MS,
): Promise<T | undefined> {
  const timedOut = Symbol("timed out");
  try {
    const value = await Promise.race([host.use(name), wait(timeoutMs).then(() => timedOut)]);
    return value !== timedOut && isCapability(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Whether `value` offers the document store's `doc`. */
export function isHostDb(value: unknown): value is HostDb {
  return isObject(value) && typeof Reflect.get(value, "doc") === "function";
}

/** Whether `value` offers the downloads' `save`. */
export function isHostDownloads(value: unknown): value is HostDownloads {
  return isObject(value) && typeof Reflect.get(value, "save") === "function";
}

/** Whether `value` offers the user's `id`. */
export function isHostUser(value: unknown): value is { readonly id: () => Promise<unknown> } {
  return isObject(value) && typeof Reflect.get(value, "id") === "function";
}

/**
 * The player's private store in the artifact: the text of a key is the document
 * `data/users/<userId>/<key>` with the body `{ text }`. A document without a text field reads as
 * no text.
 */
export function hostDbTextStore(db: HostDb, userId: string): TextStore {
  const document = (key: string) => db.doc(`data/users/${userId}/${key}`);
  return {
    read: async (key) => {
      const snapshot = await document(key).get();
      if (!snapshot.exists) {
        return undefined;
      }
      const body = snapshot.data();
      const text: unknown = isObject(body) ? Reflect.get(body, "text") : undefined;
      return typeof text === "string" ? text : undefined;
    },
    write: (key, text) => document(key).set({ text }),
    remove: (key) => document(key).delete(),
  };
}

/** The ID of the player under which the artifact keeps their private documents, if any. */
export async function hostUserId(user: {
  readonly id: () => Promise<unknown>;
}): Promise<string | undefined> {
  try {
    const id = await user.id();
    return typeof id === "string" && id !== "" ? id : undefined;
  } catch {
    return undefined;
  }
}

function isObject(value: unknown): value is object {
  return (typeof value === "object" || typeof value === "function") && value !== null;
}

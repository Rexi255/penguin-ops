// Canonical paths for `realpath` and `readlink -f`, like gnulib's `canonicalize_filename_mode`.
// The game has no symbolic links, so resolving a path only removes `.`, `..` and repeated slashes;
// what differs between the modes is which components have to exist.

import { hostOf, resolveParent } from "../fs-tree";
import type { LookupError } from "../lookup";
import { joinAbsolute, splitPath } from "../path";
import type { Session } from "../session";
import type { World } from "../world";
import { statPath } from "./file-details";

/**
 * Which components have to exist: all (`existing`, `-e`), all but the last (`but-last`, the
 * default of `realpath` and `readlink -f`), or none (`missing`, `-m`).
 */
export type CanonicalizeMode = "existing" | "but-last" | "missing";

export type CanonicalizeResult =
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly error: LookupError };

/** The canonical absolute path of `name` for the session's user in its working directory. */
export function canonicalize(
  world: World,
  session: Session,
  name: string,
  mode: CanonicalizeMode,
): CanonicalizeResult {
  if (name === "") {
    return { ok: false, error: "ENOENT" };
  }
  if (mode === "missing") {
    return { ok: true, path: resolveByText(session.cwd, name) };
  }
  const found = statPath(world, session, name);
  if (found.ok || mode === "existing" || found.error !== "ENOENT") {
    return found;
  }
  const parent = resolveParent(hostOf(world, session).root, session, name);
  if (parent.kind !== "entry" || parent.directory.entries.has(parent.name)) {
    return found;
  }
  return { ok: true, path: resolveByText(parent.directoryPath, parent.name) };
}

/** `name` seen from the directory `cwd`, with `.` and `..` taken out by text. */
function resolveByText(cwd: string, name: string): string {
  const components: string[] = [];
  const parts = splitPath(name);
  for (const component of [
    ...(parts.absolute ? [] : splitPath(cwd).components),
    ...parts.components,
  ]) {
    if (component === "..") {
      components.pop();
    } else if (component !== ".") {
      components.push(component);
    }
  }
  return joinAbsolute(components);
}

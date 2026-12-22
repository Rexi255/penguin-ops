// Canonical paths for `realpath` and `readlink -f`, following gnulib's
// `canonicalize_filename_mode`: the components of the absolute name are read one by one, `.` and
// `..` are taken out, and a symbolic link continues with its target. The modes differ in which
// components have to exist.

import type { Session } from "../session";
import { hostOf } from "../fs-tree";
import { lookup, type LookupError, lookupLink, MAX_SYMLINKS } from "../lookup";
import { splitPath } from "../path";
import type { World } from "../world";
import { currentDirectory, directoryView } from "./directory-names";

/**
 * Which components have to exist: all (`existing`, `-e`), all but the last (`but-last`, the
 * default of `realpath` and `readlink -f`), or none (`missing`, `-m`).
 */
export type CanonicalizeMode = "existing" | "but-last" | "missing";

export type CanonicalizeResult =
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly error: LookupError };

/**
 * The canonical absolute path of `name` for the session's user in its working directory. With
 * `keepsLinks` (`CAN_NOLINKS`, `realpath -s`), symbolic links count as ordinary components.
 */
export function canonicalize(
  world: World,
  session: Session,
  name: string,
  mode: CanonicalizeMode,
  keepsLinks = false,
): CanonicalizeResult {
  if (name === "") {
    return { ok: false, error: "ENOENT" };
  }
  const { root } = hostOf(world, session);
  const { credentials } = session;
  const parts = splitPath(name);
  const cwd = currentDirectory(directoryView(world, session));
  if (!parts.absolute && cwd === undefined) {
    return { ok: false, error: "ENOENT" };
  }
  let resolved: string[] = parts.absolute ? [] : [...splitPath(cwd ?? "/").components];
  let links = 0;
  // The components still to resolve, the next one last; a trailing slash asks for a directory.
  const pending = [...parts.components, ...(parts.trailingSlash ? ["."] : [])].reverse();
  for (let component = pending.pop(); component !== undefined; component = pending.pop()) {
    if (component === ".") {
      continue;
    }
    if (component === "..") {
      resolved.pop();
      continue;
    }
    resolved.push(component);
    const path = `/${resolved.join("/")}`;
    const link = keepsLinks ? undefined : lookupLink(root, credentials, "/", path);
    if (link?.ok === true && link.node.kind === "symlink") {
      links += 1;
      if (links > MAX_SYMLINKS) {
        if (mode === "missing") {
          continue;
        }
        return { ok: false, error: "ELOOP" };
      }
      const target = splitPath(link.node.target);
      resolved = target.absolute ? [] : resolved.slice(0, -1);
      if (target.trailingSlash) {
        pending.push(".");
      }
      pending.push(...target.components.toReversed());
      continue;
    }
    if (mode === "missing") {
      continue;
    }
    const next = pending.at(-1);
    // `suffix_requires_dir_check`: what comes next only works in a directory.
    const needsDirectory = next === "." || next === "..";
    const found = lookup(root, credentials, "/", needsDirectory ? `${path}/` : path);
    const isLast = pending.every((rest) => rest === ".");
    if (!found.ok && !(mode === "but-last" && found.error === "ENOENT" && isLast)) {
      return { ok: false, error: found.error };
    }
  }
  return { ok: true, path: `/${resolved.join("/")}` };
}

// Names of the working directory (ADR 0053), as bash 5.2 keeps them for `cd` and `pwd`. Bash
// remembers the working directory as a text (`the_current_working_directory`, the session's
// `cwd`) and works out new names by text: `cd docs/..` removes the last component instead of
// asking the kernel for `..`. The kernel still has the final say through chdir(2). The logical name
// may lead through symbolic links; the physical one, as `pwd -P` and other programs show it, does
// not. They also differ in a leading `//`, which bash keeps as POSIX allows, and in directories that
// were removed.

import type { Credentials } from "../credentials";
import type { DirectoryNode } from "../fs-node";
import { lookup, type LookupError, lookupLink, workingDirectoryPath } from "../lookup";
import { splitPath } from "../path";
import { hasPermission } from "../permissions";
import type { Session } from "../session";
import { hostOf } from "../fs-tree";
import { type World } from "../world";

/** A file system and a user that names of directories are checked against. */
export interface DirectoryView {
  readonly root: DirectoryNode;
  readonly credentials: Credentials;
  /** The working directory, from which relative paths start. */
  readonly cwd: string;
}

/**
 * The view of `session` on the file system of its host. Throws an Error if the session's host
 * is not part of `world`.
 */
export function directoryView(world: World, session: Session): DirectoryView {
  const host = hostOf(world, session);
  return { root: host.root, credentials: session.credentials, cwd: session.cwd };
}

/**
 * Bash's `make_absolute`: `path` itself if it is absolute, else `path` after the working
 * directory `cwd` with one slash between them. `cd ""` gives `cwd` with a slash at the end.
 */
export function makeAbsolute(path: string, cwd: string): string {
  if (path.startsWith("/")) {
    return path;
  }
  return cwd.endsWith("/") ? cwd + path : `${cwd}/${path}`;
}

/**
 * Bash's `sh_canonpath` with `PATH_CHECKDOTDOT` and `PATH_CHECKEXISTS`, for the absolute
 * `path`: removes empty components, `.` and each `..` with the component before it, and returns
 * `undefined` as soon as the path so far is not a directory that `stat(2)` reaches. Exactly two
 * leading slashes stay (`//tmp`); more become one. `/..` is `/`.
 */
export function canonicalPath(view: DirectoryView, path: string): string | undefined {
  return resolveByText(path, (prefix) => {
    const found = lookup(view.root, view.credentials, "/", prefix);
    return found.ok && found.node.kind === "directory";
  });
}

/** The most symbolic links bash follows in one path (`MAXSYMLINKS`). */
const MAX_LINKS = 32;

/**
 * Bash's `sh_physpath` for the absolute `path`: like `canonicalPath`, but each symbolic link is
 * replaced by its target, `..` is removed without a check, and each path so far only has to exist
 * (`readlink(2)` fails only on lookup errors). Returns `undefined` if one does not, or after too
 * many links.
 */
export function physicalPath(view: DirectoryView, path: string): string | undefined {
  let start = hasDoubleSlash(path) ? "//" : "/";
  let components: string[] = [];
  let links = 0;
  // The components still to resolve, the next one last.
  const pending = splitPath(path).components.toReversed();
  for (let component = pending.pop(); component !== undefined; component = pending.pop()) {
    if (component === ".") {
      continue;
    }
    if (component === "..") {
      components.pop();
      continue;
    }
    components.push(component);
    const found = lookupLink(view.root, view.credentials, "/", start + components.join("/"));
    if (!found.ok) {
      return undefined;
    }
    if (found.node.kind === "symlink") {
      links += 1;
      if (links > MAX_LINKS) {
        return undefined;
      }
      const target = splitPath(found.node.target);
      components.pop();
      if (target.absolute) {
        components = [];
        start = "/";
      }
      pending.push(...target.components.toReversed());
    }
  }
  return start + components.join("/");
}

/**
 * Removes empty components, `.` and `..` from the absolute `path` by text. `exists` checks the
 * path so far after each real component; the first `false` gives `undefined`.
 */
function resolveByText(path: string, exists: (prefix: string) => boolean): string | undefined {
  const start = hasDoubleSlash(path) ? "//" : "/";
  const components: string[] = [];
  for (const component of splitPath(path).components) {
    if (component === "..") {
      // The path so far was checked when its last component was added.
      components.pop();
    } else if (component !== ".") {
      components.push(component);
      if (!exists(start + components.join("/"))) {
        return undefined;
      }
    }
  }
  return start + components.join("/");
}

/** POSIX's special case: a path that starts with exactly two slashes. */
function hasDoubleSlash(path: string): boolean {
  return path.startsWith("//") && !path.startsWith("///");
}

/** The result of `changeDirectory`: the canonical path of the new working directory, or why not. */
export type ChangeDirectoryResult =
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly error: LookupError };

/**
 * chdir(2): looks up `path` from the working directory; the result must be a directory (else
 * ENOTDIR) that the user may search (else EACCES). On success the path is what getcwd(3) would
 * return afterwards.
 */
export function changeDirectory(view: DirectoryView, path: string): ChangeDirectoryResult {
  const found = lookup(view.root, view.credentials, view.cwd, path);
  if (!found.ok) {
    return found;
  }
  if (found.node.kind !== "directory") {
    return { ok: false, error: "ENOTDIR" };
  }
  if (!hasPermission(found.node, view.credentials, "execute")) {
    return { ok: false, error: "EACCES" };
  }
  return { ok: true, path: found.path };
}

/**
 * getcwd(3): the physical name of the working directory, or `undefined` if the directory was
 * removed. Linux finds it without permission checks.
 */
export function currentDirectory(view: DirectoryView): string | undefined {
  return workingDirectoryPath(view.root, view.cwd);
}

/** The messages of the lookup errors, as `strerror(3)` writes them. */
export const LOOKUP_ERROR_MESSAGES: Readonly<Record<LookupError, string>> = {
  ENOENT: "No such file or directory",
  ENOTDIR: "Not a directory",
  EACCES: "Permission denied",
  ELOOP: "Too many levels of symbolic links",
};

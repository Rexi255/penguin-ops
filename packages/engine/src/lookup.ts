// Path lookup in a host's file system (ADR 0042), modelled on the Linux kernel's path walk:
// the path is resolved one component at a time, every directory on the way must allow searching
// (execute permission), and the first component that fails decides the error.

import type { Credentials } from "./credentials";
import type { DirectoryNode, FsNode, SymlinkNode } from "./fs-node";
import { joinAbsolute, splitPath } from "./path";
import { hasPermission } from "./permissions";

/**
 * Errors of a lookup, named like the Linux error codes. Commands turn them into the coreutils
 * messages "No such file or directory", "Not a directory", "Permission denied" and "Too many
 * levels of symbolic links".
 */
export type LookupError = "ENOENT" | "ENOTDIR" | "EACCES" | "ELOOP";

/** The result of `lookup`: the node and its canonical absolute path, or an error code. */
export type LookupResult =
  | { readonly ok: true; readonly node: FsNode; readonly path: string }
  | { readonly ok: false; readonly error: LookupError };

/** One step of the walk: the name of the entry and the node it points to ("" for the root). */
interface Step {
  readonly name: string;
  readonly node: FsNode;
}

/** The state of a walk: the current step and the steps above it, starting with the root. */
interface Walk {
  readonly ancestors: readonly Step[];
  readonly current: Step;
}

/** The most symbolic links the kernel follows in one path (`MAXSYMLINKS`); one more is ELOOP. */
export const MAX_SYMLINKS = 40;

/** The sticky bit and the write bit for others, as `/tmp` has them. */
const STICKY_WORLD_WRITABLE = 0o1002;

/**
 * Resolves `path` in the file system below `root`, as the user with `credentials` whose working
 * directory is the absolute path `cwd`:
 *
 * - an absolute path starts at `root`, a relative one at `cwd`;
 * - before each component, the current node must be a directory (else ENOTDIR) that
 *   `credentials` may search (else EACCES); `.` stays, `..` goes to the parent (the root is its
 *   own parent), any other name must be an entry (else ENOENT);
 * - a symbolic link, also as the last component, continues with its target, seen from the
 *   directory that holds the link; more than `MAX_SYMLINKS` links give ELOOP (ADR 0186);
 * - a trailing slash requires the result to be a directory (else ENOTDIR);
 * - the empty path fails with ENOENT.
 *
 * Like the kernel, the walk to `cwd` itself is not checked again: a process keeps its working
 * directory when a parent directory loses its execute permission later. From a `cwd` that was
 * removed, a relative path can only leave through `..` (see `walkOutOfCwd`).
 *
 * `~` is an ordinary name here; the shell expands it before (see `expandWords`). Throws an Error
 * if `cwd` is not an absolute path.
 */
export function lookup(
  root: DirectoryNode,
  credentials: Credentials,
  cwd: string,
  path: string,
): LookupResult {
  return resolve(root, credentials, cwd, path, true);
}

/**
 * Like `lookup`, but a symbolic link as the last component is the result itself, as for lstat(2).
 * A trailing slash still follows it.
 */
export function lookupLink(
  root: DirectoryNode,
  credentials: Credentials,
  cwd: string,
  path: string,
): LookupResult {
  return resolve(root, credentials, cwd, path, false);
}

function resolve(
  root: DirectoryNode,
  credentials: Credentials,
  cwd: string,
  path: string,
  followsLast: boolean,
): LookupResult {
  if (!cwd.startsWith("/")) {
    throw new Error(`the working directory must be an absolute path, got "${cwd}"`);
  }
  if (path === "") {
    return { ok: false, error: "ENOENT" };
  }
  const atRoot: Walk = { ancestors: [], current: { name: "", node: root } };
  const parts = splitPath(path);
  let start = atRoot;
  let components = parts.components;
  if (!path.startsWith("/")) {
    const fromCwd = walkOutOfCwd(atRoot, splitPath(cwd).components, components);
    if (fromCwd === undefined) {
      return { ok: false, error: "ENOENT" };
    }
    start = fromCwd.start;
    components = fromCwd.rest;
  }
  const result = walk(atRoot, start, components, credentials, followsLast || parts.trailingSlash);
  if (!("ancestors" in result)) {
    return { ok: false, error: result.error };
  }
  const node = result.current.node;
  if (parts.trailingSlash && node.kind !== "directory") {
    return { ok: false, error: "ENOTDIR" };
  }
  return { ok: true, node, path: pathOf(result) };
}

/**
 * getcwd(3): the canonical path of the working directory `cwd`, which may lead through symbolic
 * links, or `undefined` if the directory was removed. Nothing is checked, as on Linux.
 */
export function workingDirectoryPath(root: DirectoryNode, cwd: string): string | undefined {
  const atRoot: Walk = { ancestors: [], current: { name: "", node: root } };
  const found = walkOutOfCwd(atRoot, splitPath(cwd).components, []);
  return found === undefined ? undefined : pathOf(found.start);
}

/** The canonical absolute path of the current step of `result`. */
function pathOf(result: Walk): string {
  return joinAbsolute([...result.ancestors, result.current].slice(1).map((step) => step.name));
}

/**
 * The kernel's `may_follow_link` with `fs.protected_symlinks=1`, as systemd sets it on Debian 13:
 * in a sticky directory that everybody may write to, such as `/tmp`, only the owner of a link
 * follows it, unless the link belongs to the owner of the directory. That holds for root too.
 */
export function mayFollowLink(
  directory: DirectoryNode,
  link: SymlinkNode,
  credentials: Credentials,
): boolean {
  return (
    (directory.mode & STICKY_WORLD_WRITABLE) !== STICKY_WORLD_WRITABLE ||
    link.owner === credentials.uid ||
    link.owner === directory.owner
  );
}

/**
 * Returns the node at the canonical `components` below `root` (no `.`, `..` or empty names), or
 * `undefined` if there is none. Nothing is checked: this is for files that a redirection opened
 * before and that the kernel would reach through the open file instead of the path (ADR 0049).
 */
export function nodeAtCanonicalPath(
  root: DirectoryNode,
  components: readonly string[],
): FsNode | undefined {
  let current: FsNode = root;
  for (const component of components) {
    if (current.kind !== "directory") {
      return undefined;
    }
    const child = current.entries.get(component);
    if (child === undefined) {
      return undefined;
    }
    current = child;
  }
  return current;
}

/**
 * The start of a relative lookup from the working directory `cwd` (components as bash remembers
 * them, so some may be symbolic links) and the path components left to walk from there, or
 * `undefined` for ENOENT.
 *
 * If `cwd` still leads to a directory, the walk starts there with all of `path`. If it was
 * removed, the kernel still holds the removed directory, and each removed directory still knows
 * its old parent: `.` stays in it, `..` goes up to the old parent, and any other name fails with
 * ENOENT. A path that ends in a removed directory fails too, because the game keeps no node of
 * it. The modes of removed directories are gone, so their search permission is not checked.
 */
function walkOutOfCwd(
  atRoot: Walk,
  cwd: readonly string[],
  path: readonly string[],
): { readonly start: Walk; readonly rest: readonly string[] } | undefined {
  let ancestors: Step[] = [];
  let current = atRoot.current;
  // How many removed directories lie below `current` on the way to the working directory.
  let removed = 0;
  const step = (component: string): boolean => {
    if (component === ".") {
      return true;
    }
    if (component === "..") {
      if (removed > 0) {
        removed -= 1;
      } else {
        current = ancestors.pop() ?? current;
      }
      return true;
    }
    if (removed > 0) {
      return false;
    }
    const next = walk(atRoot, { ancestors, current }, [component], undefined, true);
    if (!("ancestors" in next) || next.current.node.kind !== "directory") {
      return false;
    }
    ancestors = [...next.ancestors];
    current = next.current;
    return true;
  };
  for (const component of cwd) {
    if (!step(component)) {
      removed += 1;
    }
  }
  let index = 0;
  for (; removed > 0; index += 1) {
    const component = path[index];
    if (component !== "." && component !== "..") {
      return undefined;
    }
    step(component);
  }
  return { start: { ancestors, current }, rest: path.slice(index) };
}

/**
 * Walks `components` from `from` in the tree of `atRoot`; every directory must allow `credentials`
 * to search it (`undefined` skips all permission checks). A symbolic link continues with the
 * components of its target; the last component does so only with `followsLast`.
 */
function walk(
  atRoot: Walk,
  from: Walk,
  components: readonly string[],
  credentials: Credentials | undefined,
  followsLast: boolean,
): Walk | { readonly error: LookupError } {
  let ancestors = [...from.ancestors];
  let current = from.current;
  let followed = 0;
  // The components still to walk, the next one last.
  const pending = components.toReversed();
  for (let component = pending.pop(); component !== undefined; component = pending.pop()) {
    const directory = current.node;
    if (directory.kind !== "directory") {
      return { error: "ENOTDIR" };
    }
    if (credentials !== undefined && !hasPermission(directory, credentials, "execute")) {
      return { error: "EACCES" };
    }
    if (component === "..") {
      current = ancestors.pop() ?? current;
    } else if (component !== ".") {
      const child = directory.entries.get(component);
      if (child === undefined) {
        return { error: "ENOENT" };
      }
      if (child.kind === "symlink" && (followsLast || pending.length > 0)) {
        if (credentials !== undefined && !mayFollowLink(directory, child, credentials)) {
          return { error: "EACCES" };
        }
        followed += 1;
        if (followed > MAX_SYMLINKS) {
          return { error: "ELOOP" };
        }
        const target = splitPath(child.target);
        if (target.absolute) {
          ancestors = [];
          current = atRoot.current;
        }
        if (target.trailingSlash) {
          // Like the kernel, a target with a trailing slash must be a directory.
          pending.push(".");
        }
        pending.push(...target.components.toReversed());
        continue;
      }
      ancestors.push(current);
      current = { name: component, node: child };
    }
  }
  return { ancestors, current };
}

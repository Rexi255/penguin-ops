// Creating links in a host's file system (ADR 0186), modelled on the Linux kernel's symlink(2) and
// linkat(2). A symbolic link is a node of its own that holds a path. A hard link is a second name
// of a file: the tree has no inodes, so both names hold equal copies of the node with the same
// `hardLinks`, and `replaceNode` changes them together.

import type { Clock } from "./clock";
import { type DirectoryNode, type FsNode, type LeafNode, SYMLINK_MODE } from "./fs-node";
import {
  hostOf,
  type Parent,
  replaceDirectory,
  replaceEntry,
  replaceNode,
  resolveParent,
  withEntry,
} from "./fs-tree";
import { FIRST_INODE, INODE_COUNT, inodeOfPath } from "./inode";
import { lookup, type LookupError, lookupLink, nodeAtCanonicalPath } from "./lookup";
import { splitPath } from "./path";
import { hasPermission } from "./permissions";
import type { Session } from "./session";
import { replaceHostRoot, type World } from "./world";

/**
 * Errors of symlink(2) and linkat(2), named like the Linux error codes: the lookup errors, EEXIST
 * (the new name exists) and EPERM (a hard link to a directory or to a protected file).
 */
export type LinkError = LookupError | "EEXIST" | "EPERM";

/** The result of `createSymlink` and `createHardLink`: the changed world, or an error code. */
export type LinkResult =
  { readonly ok: true; readonly world: World } | { readonly ok: false; readonly error: LinkError };

/** The setgid bit. In a directory with it, new entries get the directory's group. */
const SETGID = 0o2000;

/** The setuid bit. */
const SETUID = 0o4000;

/** The setgid bit together with the execute bit of the group: a program that changes the group. */
const SETGID_EXECUTABLE = 0o2010;

/**
 * Creates a symbolic link at `path` that points to `target` like symlink(2), as the session's user
 * with its working directory. The target is stored as written and need not exist, but an empty one
 * gives ENOENT. The directory of `path` resolves like `lookup` and needs write permission
 * (EACCES); an existing entry of any kind gives EEXIST, a missing name with a trailing slash ENOENT.
 *
 * Throws an Error if the session's host is not part of `world`.
 */
export function createSymlink(
  world: World,
  session: Session,
  target: string,
  path: string,
  clock: Clock,
): LinkResult {
  if (target === "") {
    return { ok: false, error: "ENOENT" };
  }
  const host = hostOf(world, session);
  const parent = newEntry(host.root, session, path);
  if (!parent.ok) {
    return parent;
  }
  const { directory } = parent.entry;
  const link: FsNode = {
    kind: "symlink",
    owner: session.credentials.uid,
    group: (directory.mode & SETGID) !== 0 ? directory.group : session.credentials.gid,
    mode: SYMLINK_MODE,
    mtime: clock.now(),
    target,
  };
  const root = addEntry(host.root, parent.entry, link, clock);
  return { ok: true, world: replaceHostRoot(world, host.name, root) };
}

/**
 * Gives the file at `from` the second name `to` like linkat(2), as the session's user with its
 * working directory. A symbolic link at `from` gets the name itself, or with `follow` the file it
 * points to. After the errors of the lookups: an existing `to` gives EEXIST, a directory at `from`
 * EPERM, and so does a file the user neither owns nor may read and write (and one that is setuid
 * or an executable setgid), because Debian sets `fs.protected_hardlinks=1`. The directory of `to`
 * needs write permission (EACCES).
 *
 * Throws an Error if the session's host is not part of `world`.
 */
export function createHardLink(
  world: World,
  session: Session,
  from: string,
  to: string,
  follow: boolean,
  clock: Clock,
): LinkResult {
  const host = hostOf(world, session);
  const find = follow ? lookup : lookupLink;
  const found = find(host.root, session.credentials, session.cwd, from);
  if (!found.ok) {
    return found;
  }
  const parent = newEntry(host.root, session, to);
  if (!parent.ok) {
    return parent;
  }
  const { node } = found;
  if (node.kind === "directory" || !mayLink(node, session)) {
    return { ok: false, error: "EPERM" };
  }
  const id = node.hardLinks?.id ?? freeInode(host.root, inodeOfPath(found.path));
  const linked: LeafNode = {
    ...node,
    hardLinks: { id, count: (node.hardLinks?.count ?? 1) + 1 },
  };
  const components = splitPath(found.path).components;
  const root =
    node.hardLinks === undefined
      ? replaceEntry(host.root, components, linked)
      : replaceNode(host.root, components, linked);
  const directory = nodeAtCanonicalPath(root, splitPath(parent.entry.directoryPath).components);
  if (directory?.kind !== "directory") {
    throw new Error(`the directory "${parent.entry.directoryPath}" is gone during a link`);
  }
  const changed = addEntry(root, { ...parent.entry, directory }, linked, clock);
  return { ok: true, world: replaceHostRoot(world, host.name, changed) };
}

/** The kernel's `may_linkat` for `fs.protected_hardlinks=1`. */
function mayLink(node: LeafNode, session: Session): boolean {
  const { credentials } = session;
  if (credentials.uid === 0 || credentials.uid === node.owner) {
    return true;
  }
  return (
    node.kind === "file" &&
    (node.mode & SETUID) === 0 &&
    (node.mode & SETGID_EXECUTABLE) !== SETGID_EXECUTABLE &&
    hasPermission(node, credentials, "read") &&
    hasPermission(node, credentials, "write")
  );
}

type NewEntry =
  | { readonly ok: true; readonly entry: Extract<Parent, { kind: "entry" }> }
  | { readonly ok: false; readonly error: LinkError };

/** The kernel's `filename_create`: the directory for a new name, which must not exist yet. */
function newEntry(root: DirectoryNode, session: Session, path: string): NewEntry {
  const parent = resolveParent(root, session, path);
  switch (parent.kind) {
    case "error":
      return { ok: false, error: parent.error };
    case "directory-itself":
      return { ok: false, error: "EEXIST" };
    case "entry":
      break;
  }
  if (parent.directory.entries.has(parent.name)) {
    return { ok: false, error: "EEXIST" };
  }
  if (parent.trailingSlash) {
    return { ok: false, error: "ENOENT" };
  }
  if (!hasPermission(parent.directory, session.credentials, "write")) {
    return { ok: false, error: "EACCES" };
  }
  return { ok: true, entry: parent };
}

/** Adds `node` as `entry` to its directory, whose mtime becomes the clock's time. */
function addEntry(
  root: DirectoryNode,
  entry: Extract<Parent, { kind: "entry" }>,
  node: FsNode,
  clock: Clock,
): DirectoryNode {
  const changed = withEntry(entry.directory, entry.name, node, clock.now());
  return replaceDirectory(root, splitPath(entry.directoryPath).components, changed);
}

/** The first inode number from `wanted` on that no hard link of the tree uses. */
function freeInode(root: DirectoryNode, wanted: number): number {
  const used = new Set<number>();
  collectInodes(root, used);
  let id = wanted;
  while (used.has(id)) {
    id = FIRST_INODE + ((id - FIRST_INODE + 1) % INODE_COUNT);
  }
  return id;
}

function collectInodes(directory: DirectoryNode, used: Set<number>): void {
  for (const child of directory.entries.values()) {
    if (child.kind === "directory") {
      collectInodes(child, used);
    } else if (child.hardLinks !== undefined) {
      used.add(child.hardLinks.id);
    }
  }
}

// Nodes of a host's file system (ADR 0041). The file system is an immutable tree: a directory
// maps entry names to nodes, and a change creates new nodes along the changed path instead of
// modifying the old ones. As in Linux, a node does not know its own name; the name belongs to
// the directory entry that points to the node.

import type { Gid, Uid } from "./ids";

/** Attributes that every kind of node has, like the inode fields shown by `ls -l`. */
export interface NodeAttributes {
  /** The owning user. The ID may belong to no user, for example after the user was deleted. */
  readonly owner: Uid;
  /** The owning group. The ID may belong to no group. */
  readonly group: Gid;
  /** Permission bits from 0 to 0o7777 (setuid, setgid, sticky, rwx for user, group, other). */
  readonly mode: number;
  /** Time of the last content change, in whole milliseconds since 1970-01-01T00:00:00Z. */
  readonly mtime: number;
}

/**
 * The inode of a node with more than one name (or that had more than one, ADR 0186). The tree is
 * immutable and has no inodes, so each name of such a node holds an equal copy of it; the `id`
 * tells which copies are the same file, and `fs-tree.ts` changes all of them together.
 */
export interface HardLinks {
  /** The inode number, unique among the inodes of the host's tree. */
  readonly id: number;
  /** The number of names (`st_nlink`), at least 1. */
  readonly count: number;
}

/** Attributes of the nodes that `ln` can give a second name: all but directories. */
export interface LinkableAttributes extends NodeAttributes {
  /** Missing for a node that never had a second name. */
  readonly hardLinks?: HardLinks;
}

/** A regular file with text content. */
export interface FileNode extends LinkableAttributes {
  readonly kind: "file";
  readonly content: string;
}

/** A symbolic link. Its mode is always 0o777 (`SYMLINK_MODE`), as on Linux. */
export interface SymlinkNode extends LinkableAttributes {
  readonly kind: "symlink";
  /** The path the link points to, as written; it does not have to exist. Never empty. */
  readonly target: string;
}

/**
 * A character device. The game has only `/dev/null` (major 1, minor 3): writes to it are
 * discarded, and reads from it give the end of the file at once.
 */
export interface CharacterDeviceNode extends LinkableAttributes {
  readonly kind: "character-device";
  readonly major: number;
  readonly minor: number;
}

/** A directory. Its entries map names to nodes; "." and ".." are implicit and never stored. */
export interface DirectoryNode extends NodeAttributes {
  readonly kind: "directory";
  readonly entries: ReadonlyMap<string, FsNode>;
}

/** A node that is no directory, so it may have several names (hard links). */
export type LeafNode = FileNode | SymlinkNode | CharacterDeviceNode;

/** Any node of the file system. */
export type FsNode = LeafNode | DirectoryNode;

/** The mode of every symbolic link; permission checks look at the node it points to instead. */
export const SYMLINK_MODE = 0o777;

/** The largest valid mode: all permission bits plus setuid, setgid and sticky. */
export const MAX_MODE = 0o7777;

/**
 * Returns whether `name` can be stored as a directory entry. Like Linux, it must not be empty,
 * "." or "..", and must not contain "/" or the NUL character.
 */
export function isValidEntryName(name: string): boolean {
  return name !== "" && name !== "." && name !== ".." && !/[/\0]/u.test(name);
}

/** Returns whether `mode` is an integer from 0 to MAX_MODE. */
export function isValidMode(mode: number): boolean {
  return Number.isInteger(mode) && mode >= 0 && mode <= MAX_MODE;
}

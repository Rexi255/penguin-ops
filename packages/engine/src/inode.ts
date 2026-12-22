// Inode numbers (ADR 0186). The game's tree has no inodes. The number of a file is derived from its
// canonical path, so it is the same in every command and every game, but unlike on a real system
// it changes when the file is renamed. A node that got a second name with `ln` keeps the number it
// had then under all its names.

import type { FsNode } from "./fs-node";

/** The inode of the root directory of an ext4 file system. */
const ROOT_INODE = 2;

/** The first inode number the game gives to other files, and how many there are. */
export const FIRST_INODE = 131_073;
export const INODE_COUNT = 1_900_000;

/** The inode number of `node` at the canonical absolute `path`. */
export function inodeNumber(node: FsNode, path: string): number {
  const id = node.kind === "directory" ? undefined : node.hardLinks?.id;
  return id ?? inodeOfPath(path);
}

/** The inode number of a node that never had a second name (FNV-1a of its canonical path). */
export function inodeOfPath(path: string): number {
  if (path === "/") {
    return ROOT_INODE;
  }
  let hash = 0x811c9dc5;
  for (const character of path) {
    hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  }
  return FIRST_INODE + (hash % INODE_COUNT);
}

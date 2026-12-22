// A file that `find` visits, as its tests and its `-printf` format see it.

import type { FsNode } from "../fs-node";
import type { FileStatus } from "../file-status";

/** The letters of the kinds of files, as `-type` and `%y` name them. */
export const TYPE_LETTERS: Readonly<Record<FsNode["kind"], string>> = {
  file: "f",
  directory: "d",
  symlink: "l",
  "character-device": "c",
};

export interface FindFile {
  /** The path that `find` writes: the starting point and the names below it. */
  readonly path: string;
  /** The last component without trailing slashes, which `-name` tests. */
  readonly base: string;
  /** The starting point as written. */
  readonly start: string;
  /** How far below the starting point the file is. */
  readonly depth: number;
  readonly node: FsNode;
  readonly status: FileStatus;
  /**
   * The letter of `-xtype` and `%Y`, the kind that `find` sees when it treats a symbolic link the
   * other way than for `node`: `N` for a missing target and `L` for a loop, else as for `-type`.
   */
  readonly otherType: () => string;
  /** The canonical absolute path. */
  readonly canonicalPath: string;
}

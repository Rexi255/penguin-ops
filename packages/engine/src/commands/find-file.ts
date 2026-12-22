// A file that `find` visits, as its tests and its `-printf` format see it.

import type { FsNode } from "../fs-node";
import type { FileStatus } from "../file-status";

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
  /** The canonical absolute path. */
  readonly canonicalPath: string;
}

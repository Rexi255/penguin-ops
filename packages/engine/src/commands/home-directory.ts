// The home directory of a new account (ADR 0188): `useradd -m` and `adduser` make it with the files
// of `/etc/skel`, all of which belong to the new user.

import type { DirectoryNode, FsNode } from "../fs-node";
import { hostOf, replaceDirectory, withEntry } from "../fs-tree";
import { nodeAtCanonicalPath } from "../lookup";
import { splitPath } from "../path";
import type { Session } from "../session";
import { replaceHostRoot, type User, type World } from "../world";

/** `HOME_MODE` of Debian's `/etc/login.defs` and `DIR_MODE` of `adduser`. */
const HOME_MODE = 0o700;
const PARENT_MODE = 0o755;

/** Whether something is at the absolute path `path`. */
export function pathExists(world: World, session: Session, path: string): boolean {
  const { root } = hostOf(world, session);
  return nodeAtCanonicalPath(root, splitPath(path).components) !== undefined;
}

/** `node` and everything in it as a new copy that belongs to `user`. */
function ownedBy(node: FsNode, user: User, now: number): FsNode {
  const owner = { owner: user.uid, group: user.gid, mtime: now };
  const { mode } = node;
  switch (node.kind) {
    case "character-device":
      return node;
    case "file":
      return { kind: "file", mode, content: node.content, ...owner };
    case "symlink":
      return { kind: "symlink", mode, target: node.target, ...owner };
    case "directory":
      break;
  }
  const entries = [...node.entries].map(([name, child]): [string, FsNode] => [
    name,
    ownedBy(child, user, now),
  ]);
  return { ...node, ...owner, entries: new Map(entries) };
}

/** Makes the home directory of `user`, and the directories above it if they are missing. */
export function createHome(world: World, session: Session, user: User, now: number): World {
  const host = hostOf(world, session);
  const { components } = splitPath(user.home);
  let { root } = host;
  const skeleton = nodeAtCanonicalPath(root, ["etc", "skel"]);
  components.forEach((name, index) => {
    const above = components.slice(0, index);
    const parent = nodeAtCanonicalPath(root, above);
    if (parent?.kind !== "directory" || parent.entries.has(name)) {
      return;
    }
    const isHome = index === components.length - 1;
    const directory: DirectoryNode = {
      kind: "directory",
      owner: root.owner,
      group: root.group,
      mode: PARENT_MODE,
      mtime: now,
      entries: new Map(),
    };
    const files = skeleton?.kind === "directory" ? skeleton : directory;
    const created = isHome ? { ...ownedBy(files, user, now), mode: HOME_MODE } : directory;
    root = replaceDirectory(root, above, withEntry(parent, name, created, now));
  });
  return replaceHostRoot(world, host.name, root);
}

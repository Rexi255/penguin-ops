import { describe, expect, test } from "vitest";

import { createGameClock } from "./clock";
import type { DirectoryNode, FsNode } from "./fs-node";
import { replaceDirectory, replaceNode } from "./fs-tree";
import { nodeAtCanonicalPath } from "./lookup";
import { buildWorld } from "./world-builder";
import { findHost } from "./world";

const world = buildWorld(
  {
    hosts: [
      {
        name: "ws01",
        groups: [{ name: "root", gid: 0 }],
        users: [{ name: "root", uid: 0 }],
        files: { "/etc/hostname": "ws01\n", "/srv/": {} },
      },
    ],
  },
  createGameClock(0),
);

function rootOf(): DirectoryNode {
  const host = findHost(world, "ws01");
  if (host === undefined) {
    throw new Error("no host ws01");
  }
  return host.root;
}

function nodeAt(root: DirectoryNode, components: readonly string[]): FsNode {
  const node = nodeAtCanonicalPath(root, components);
  if (node === undefined) {
    throw new Error(`nothing at /${components.join("/")}`);
  }
  return node;
}

describe("replaceNode", () => {
  test("puts the node at its path and shares every other node", () => {
    const root = rootOf();
    const file = nodeAt(root, ["etc", "hostname"]);
    const replaced = replaceNode(root, ["srv", "copy"], file);
    expect(nodeAt(replaced, ["srv", "copy"])).toBe(file);
    expect(nodeAt(replaced, ["etc"])).toBe(nodeAt(root, ["etc"]));
    expect(nodeAtCanonicalPath(root, ["srv", "copy"])).toBeUndefined();
  });

  test("replaces the root only with a directory", () => {
    const root = rootOf();
    const srv = nodeAt(root, ["srv"]);
    expect(replaceNode(root, [], srv)).toBe(srv);
    expect(() => replaceNode(root, [], nodeAt(root, ["etc", "hostname"]))).toThrow(
      "the root of a file system must be a directory",
    );
  });

  test("throws if no directory holds the path", () => {
    const root = rootOf();
    const srv = nodeAt(root, ["srv"]);
    expect(() => replaceNode(root, ["etc", "hostname", "x"], srv)).toThrow(
      'the canonical path component "x" has no directory above it',
    );
    expect(() => replaceNode(root, ["nosuch", "x"], srv)).toThrow(
      'the canonical path component "x" has no directory above it',
    );
  });
});

describe("replaceDirectory", () => {
  test("throws if a component on the way is not a directory", () => {
    const root = rootOf();
    const srv = nodeAt(root, ["srv"]);
    if (srv.kind !== "directory") {
      throw new Error("/srv is not a directory");
    }
    expect(() => replaceDirectory(root, ["etc", "hostname"], srv)).toThrow(
      'the canonical path component "hostname" is not a directory',
    );
    expect(() => replaceDirectory(root, ["nosuch"], srv)).toThrow(
      'the canonical path component "nosuch" is not a directory',
    );
  });
});

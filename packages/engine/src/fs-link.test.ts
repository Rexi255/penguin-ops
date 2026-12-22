import { describe, expect, test } from "vitest";

import { createGameClock } from "./clock";
import { createHardLink, createSymlink, type LinkResult } from "./fs-link";
import type { FsNode } from "./fs-node";
import { removeEntry } from "./fs-remove";
import { renameEntry } from "./fs-rename";
import { changeMode, writeFile } from "./fs-write";
import { inodeNumber, inodeOfPath } from "./inode";
import { lookup, lookupLink, MAX_SYMLINKS, workingDirectoryPath } from "./lookup";
import { createSession, type Session } from "./session";
import { findHost, type World } from "./world";
import { buildWorld, type NodeSpec } from "./world-builder";

const NOW = 5_000;
const clock = createGameClock(NOW);

function build(files: Readonly<Record<string, NodeSpec>>): World {
  return buildWorld(
    {
      hosts: [
        {
          name: "ws01",
          groups: [
            { name: "root", gid: 0 },
            { name: "alice", gid: 1000 },
            { name: "bob", gid: 1001 },
            { name: "devs", gid: 2000, members: ["alice", "bob"] },
          ],
          users: [
            { name: "root", uid: 0 },
            { name: "alice", uid: 1000 },
            { name: "bob", uid: 1001 },
          ],
          files: { "/home/alice/": {}, "/home/bob/": {}, "/tmp/": { mode: 0o1777 }, ...files },
        },
      ],
    },
    createGameClock(1_000),
  );
}

const world = build({
  "/home/alice/a.txt": "a\n",
  "/home/alice/docs/one.txt": "one\n",
  "/home/alice/readonly/": { mode: 0o555 },
  "/home/alice/link": { linkTo: "a.txt" },
  "/etc/hosts": "x\n",
  "/srv/open.txt": { mode: 0o666 },
  "/srv/setuid": { mode: 0o4777 },
  "/srv/setgid": { mode: 0o2777 },
  "/srv/shared/": { group: "devs", mode: 0o2775 },
});
const alice = createSession(world, "ws01", "alice");
const bob = createSession(world, "ws01", "bob");
const root = createSession(world, "ws01", "root");

function rootOf(state: World) {
  const host = findHost(state, "ws01");
  if (host === undefined) {
    throw new Error("the host ws01 is missing");
  }
  return host.root;
}

/** lstat(2) of `path` as root. */
function lstat(state: World, path: string): FsNode | undefined {
  const found = lookupLink(rootOf(state), root.credentials, "/", path);
  return found.ok ? found.node : undefined;
}

function changed(result: LinkResult): World {
  if (!result.ok) {
    throw new Error(`the link failed with ${result.error}`);
  }
  return result.world;
}

const errorOf = (result: LinkResult) => (result.ok ? "ok" : result.error);

describe("createSymlink", () => {
  const symlink = (target: string, path: string, session: Session = alice) =>
    createSymlink(world, session, target, path, clock);

  test("stores the target as written, also when nothing is there", () => {
    const state = changed(symlink("no/../such//file", "new"));
    expect(lstat(state, "/home/alice/new")).toEqual({
      kind: "symlink",
      owner: 1000,
      group: 1000,
      mode: 0o777,
      mtime: NOW,
      target: "no/../such//file",
    });
    expect(lstat(state, "/home/alice")?.mtime).toBe(NOW);
  });

  test("takes the group of a setgid directory", () => {
    expect(lstat(changed(symlink("x", "/srv/shared/new")), "/srv/shared/new")?.group).toBe(2000);
  });

  test.each([
    ["", "new", "ENOENT"],
    ["x", "a.txt", "EEXIST"],
    ["x", "link", "EEXIST"],
    ["x", "docs", "EEXIST"],
    ["x", ".", "EEXIST"],
    ["x", "new/", "ENOENT"],
    ["x", "nope/new", "ENOENT"],
    ["x", "a.txt/new", "ENOTDIR"],
    ["x", "readonly/new", "EACCES"],
    ["x", "/etc/new", "EACCES"],
  ])("to %j at %j fails with %s", (target, path, error) => {
    expect(errorOf(symlink(target, path))).toBe(error);
  });
});

describe("createHardLink", () => {
  const link = (from: string, to: string, session: Session = alice, follow = false) =>
    createHardLink(world, session, from, to, follow, clock);

  test("gives the file a second name with the same number", () => {
    const state = changed(link("a.txt", "docs/b.txt"));
    const first = lstat(state, "/home/alice/a.txt");
    const second = lstat(state, "/home/alice/docs/b.txt");
    expect(second).toEqual(first);
    expect(first).toMatchObject({
      hardLinks: { id: inodeOfPath("/home/alice/a.txt"), count: 2 },
    });
    if (second === undefined) {
      throw new Error("the second name is missing");
    }
    expect(inodeNumber(second, "/home/alice/docs/b.txt")).toBe(inodeOfPath("/home/alice/a.txt"));
  });

  test("a change through one name shows under all of them", () => {
    let state = changed(link("a.txt", "b.txt"));
    state = changed(createHardLink(state, alice, "b.txt", "docs/c.txt", false, clock));
    const written = writeFile(
      state,
      alice,
      { path: "docs/c.txt", text: "new\n", mode: "append" },
      clock,
    );
    if (!written.ok) {
      throw new Error(written.error);
    }
    const moded = changeMode(written.world, alice, "b.txt", 0o600);
    if (!moded.ok) {
      throw new Error(moded.error);
    }
    for (const path of ["/home/alice/a.txt", "/home/alice/b.txt", "/home/alice/docs/c.txt"]) {
      expect(lstat(moded.world, path)).toMatchObject({
        content: "a\nnew\n",
        mode: 0o600,
        hardLinks: { count: 3 },
      });
    }
  });

  test("a removed or replaced name lowers the count, and the last one keeps the number", () => {
    const state = changed(link("a.txt", "b.txt"));
    const removed = removeEntry(state, alice, "a.txt", "file", clock);
    if (!removed.ok) {
      throw new Error(removed.error);
    }
    expect(lstat(removed.world, "/home/alice/b.txt")).toMatchObject({
      hardLinks: { id: inodeOfPath("/home/alice/a.txt"), count: 1 },
    });
    const replaced = renameEntry(state, alice, "docs/one.txt", "b.txt", false, clock);
    if (!replaced.ok) {
      throw new Error(replaced.error);
    }
    expect(lstat(replaced.world, "/home/alice/a.txt")).toMatchObject({ hardLinks: { count: 1 } });
  });

  test("a new file with links at the old path gets another number", () => {
    let state = changed(link("a.txt", "b.txt"));
    const moved = renameEntry(state, alice, "a.txt", "moved.txt", false, clock);
    if (!moved.ok) {
      throw new Error(moved.error);
    }
    const written = writeFile(
      moved.world,
      alice,
      { path: "a.txt", text: "other\n", mode: "truncate" },
      clock,
    );
    if (!written.ok) {
      throw new Error(written.error);
    }
    state = changed(createHardLink(written.world, alice, "a.txt", "c.txt", false, clock));
    expect(lstat(state, "/home/alice/c.txt")).toMatchObject({
      hardLinks: { id: inodeOfPath("/home/alice/a.txt") + 1, count: 2 },
    });
    expect(lstat(state, "/home/alice/b.txt")).toMatchObject({ content: "a\n" });
  });

  test("links a symbolic link itself or the file behind it", () => {
    expect(lstat(changed(link("link", "l2")), "/home/alice/l2")?.kind).toBe("symlink");
    const followed = changed(link("link", "l2", alice, true));
    expect(lstat(followed, "/home/alice/l2")?.kind).toBe("file");
  });

  test.each([
    ["nope", "new", "ENOENT"],
    ["a.txt", "link", "EEXIST"],
    ["a.txt", "docs/", "EEXIST"],
    ["a.txt", "readonly/new", "EACCES"],
    ["docs", "new", "EPERM"],
    ["/etc/hosts", "new", "EPERM"],
    ["/srv/open.txt", "new", "ok"],
    ["/srv/setuid", "new", "EPERM"],
    ["/srv/setgid", "new", "EPERM"],
  ])("from %j to %j gives %s", (from, to, error) => {
    expect(errorOf(link(from, to))).toBe(error);
  });

  test("root may link a file of somebody else, bob may not", () => {
    expect(errorOf(link("/home/alice/a.txt", "/tmp/x", root))).toBe("ok");
    expect(errorOf(link("/home/alice/a.txt", "/tmp/x", bob))).toBe("EPERM");
  });
});

describe("symbolic links in a path", () => {
  const chain = Object.fromEntries(
    Array.from({ length: MAX_SYMLINKS + 1 }, (_, index) => [
      `/chain/${String(index)}`,
      { linkTo: index === 0 ? "/etc/hosts" : String(index - 1) },
    ]),
  );
  const state = build({
    ...chain,
    "/etc/hosts": "x\n",
    "/home/alice/docs/sub/two.txt": "two\n",
    "/home/alice/d": { linkTo: "docs/sub" },
    "/home/alice/up": { linkTo: "d/.." },
    "/home/alice/absolute": { linkTo: "/etc/" },
    "/home/alice/file": { linkTo: "/etc/hosts" },
    "/home/alice/slash": { linkTo: "/etc/hosts/" },
    "/home/alice/loop": { linkTo: "loop" },
    "/home/alice/broken": { linkTo: "nope" },
    "/tmp/of-alice": { linkTo: "/etc/hosts", owner: "alice" },
    "/tmp/of-root": { linkTo: "/etc/hosts" },
  });

  const find = (path: string, session: Session = alice, cwd = "/home/alice") => {
    const found = lookup(rootOf(state), session.credentials, cwd, path);
    return found.ok ? found.path : found.error;
  };

  test.each([
    ["d", "/home/alice/docs/sub"],
    ["d/two.txt", "/home/alice/docs/sub/two.txt"],
    ["d/..", "/home/alice/docs"],
    ["up/sub", "/home/alice/docs/sub"],
    ["absolute/hosts", "/etc/hosts"],
    ["file", "/etc/hosts"],
    ["file/", "ENOTDIR"],
    ["file/x", "ENOTDIR"],
    ["slash", "ENOTDIR"],
    ["loop", "ELOOP"],
    ["loop/x", "ELOOP"],
    ["broken", "ENOENT"],
    ["broken/x", "ENOENT"],
    [`/chain/${String(MAX_SYMLINKS - 1)}`, "/etc/hosts"],
    [`/chain/${String(MAX_SYMLINKS)}`, "ELOOP"],
  ])("%s leads to %s", (path, expected) => {
    expect(find(path)).toBe(expected);
  });

  test("lookupLink stops at a link that ends the path, but not before a slash", () => {
    const lstatPath = (path: string) => {
      const found = lookupLink(rootOf(state), alice.credentials, "/home/alice", path);
      return found.ok ? `${found.node.kind} ${found.path}` : found.error;
    };
    expect(lstatPath("d")).toBe("symlink /home/alice/d");
    expect(lstatPath("d/")).toBe("directory /home/alice/docs/sub");
    expect(lstatPath("loop")).toBe("symlink /home/alice/loop");
    expect(lstatPath("up/sub")).toBe("directory /home/alice/docs/sub");
  });

  test("a working directory may lead through links", () => {
    expect(find("two.txt", alice, "/home/alice/d")).toBe("/home/alice/docs/sub/two.txt");
    expect(find("..", alice, "/home/alice/d")).toBe("/home/alice/docs");
    expect(workingDirectoryPath(rootOf(state), "/home/alice/d")).toBe("/home/alice/docs/sub");
    expect(workingDirectoryPath(rootOf(state), "/home/alice/broken")).toBeUndefined();
  });

  test("in /tmp only the owner of a link follows it, or everybody if /tmp's owner made it", () => {
    expect(find("/tmp/of-alice")).toBe("/etc/hosts");
    expect(find("/tmp/of-alice", bob)).toBe("EACCES");
    expect(find("/tmp/of-alice", root)).toBe("EACCES");
    expect(find("/tmp/of-root", bob)).toBe("/etc/hosts");
  });
});

describe("symbolic links in a world description", () => {
  test.each([
    ["ends with a slash", { "/home/alice/x/": { linkTo: "y" } }, /must not end with/u],
    ["has content", { "/home/alice/x": { linkTo: "y", content: "" } }, /cannot have content/u],
    ["has a mode", { "/home/alice/x": { linkTo: "y", mode: 0o700 } }, /cannot have content/u],
  ])("throws if the link %s", (_, files, message) => {
    expect(() => build(files)).toThrow(message);
  });
});

test("the root directory has the inode 2, and other paths have stable numbers", () => {
  expect(inodeOfPath("/")).toBe(2);
  expect(inodeOfPath("/home/alice")).toBe(inodeOfPath("/home/alice"));
  expect(inodeOfPath("/home/alice")).toBeGreaterThan(131_072);
});

import { describe, expect, test } from "vitest";

import { createGameClock } from "../clock";
import { createCommandLookup } from "../command-registry";
import type { FsNode } from "../fs-node";
import { runScript, type ScriptResult, type ShellEvent } from "../interpreter";
import { lookup } from "../lookup";
import { parse } from "../parser";
import { createSession, type Session } from "../session";
import { findHost, type World } from "../world";
import { buildWorld } from "../world-builder";
import { COMMANDS } from ".";
import { parentsOf } from "./rmdir";

const BUILT = 1_700_000_000_000;
/** The time of the input: the clock moves one second per input. */
const NOW = BUILT + 1000;

const world = buildWorld(
  {
    hosts: [
      {
        name: "ws01",
        groups: [
          { name: "root", gid: 0 },
          { name: "alice", gid: 1000 },
        ],
        users: [
          { name: "root", uid: 0 },
          { name: "alice", uid: 1000 },
        ],
        files: {
          "/home/alice/notes.txt": "hello\n",
          "/home/alice/empty/": {},
          "/home/alice/a/b/c/": {},
          "/home/alice/full/file.txt": "x\n",
          "/home/alice/locked/": { mode: 0o555 },
          "/home/alice/locked/inner/": {},
          "/home/alice/locked/stuff/x.txt": "x\n",
          "/home/alice/hidden/": { mode: 0o600 },
          "/srv/closed/": { mode: 0o700 },
          "/srv/shared/old/": { owner: "root" },
          "/srv/shared/data/": { owner: "root" },
          "/srv/shared/data/file.txt": "x\n",
        },
      },
    ],
  },
  createGameClock(BUILT),
);

const alice = createSession(world, "ws01", "alice");

const commands = createCommandLookup(COMMANDS);

function run(input: string, session: Session = alice): ScriptResult {
  const parsed = parse(input);
  if (!parsed.ok) {
    throw new Error(`test input does not parse: ${input}`);
  }
  return runScript({
    world,
    session,
    script: parsed.script,
    commands,
    clock: createGameClock(BUILT),
    terminal: { columns: 80 },
  });
}

function stdout(text: string): ShellEvent {
  return { kind: "output", stream: "stdout", text };
}

function stderr(text: string): ShellEvent {
  return { kind: "output", stream: "stderr", text };
}

function nodeAt(current: World, path: string): FsNode | undefined {
  const root = findHost(current, "ws01")?.root;
  if (root === undefined) {
    throw new Error("no host ws01");
  }
  const found = lookup(root, createSession(world, "ws01", "root").credentials, "/", path);
  return found.ok ? found.node : undefined;
}

const TRY_HELP = "Try 'rmdir --help' for more information.\n";

describe("rmdir", () => {
  test("removes an empty directory and sets its parent's mtime", () => {
    const result = run("rmdir empty");
    expect(result.events).toEqual([]);
    expect(result.session.exitStatus).toBe(0);
    expect(nodeAt(result.world, "/home/alice/empty")).toBeUndefined();
    expect(nodeAt(result.world, "/home/alice")?.mtime).toBe(NOW);
  });

  test("removes several directories in order, the inner one first", () => {
    const result = run("rmdir a/b/c a/b empty/");
    expect(result.session.exitStatus).toBe(0);
    expect(nodeAt(result.world, "/home/alice/a/b")).toBeUndefined();
    expect(nodeAt(result.world, "/home/alice/a")?.kind).toBe("directory");
    expect(nodeAt(result.world, "/home/alice/empty")).toBeUndefined();
  });

  test.each([
    ["full", "Directory not empty"],
    ["a", "Directory not empty"],
    ["notes.txt", "Not a directory"],
    ["notes.txt/", "Not a directory"],
    ["missing", "No such file or directory"],
    ["missing/x", "No such file or directory"],
    ["notes.txt/x", "Not a directory"],
    ["locked/inner", "Permission denied"],
    ["hidden/x", "Permission denied"],
    ["/srv/closed/x", "Permission denied"],
    ["empty/.", "Invalid argument"],
    ["a/..", "Directory not empty"],
    ["/", "Device or resource busy"],
    ["''", "No such file or directory"],
  ])("rmdir %s: %s", (operand, message) => {
    const result = run(`rmdir ${operand}`);
    const name = operand === "''" ? "''" : `'${operand}'`;
    expect(result.events).toEqual([stderr(`rmdir: failed to remove ${name}: ${message}\n`)]);
    expect(result.session.exitStatus).toBe(1);
  });

  test("goes on after an error and fails at the end", () => {
    const result = run("rmdir full empty");
    expect(result.events).toEqual([
      stderr("rmdir: failed to remove 'full': Directory not empty\n"),
    ]);
    expect(result.session.exitStatus).toBe(1);
    expect(nodeAt(result.world, "/home/alice/empty")).toBeUndefined();
  });

  test("quotes names like the shell", () => {
    const result = run('rmdir "it\'s here"');
    expect(result.events).toEqual([
      stderr(`rmdir: failed to remove "it's here": No such file or directory\n`),
    ]);
  });

  test("lets root remove a directory in any directory", () => {
    const root = createSession(world, "ws01", "root");
    const result = run("rmdir /home/alice/locked/inner /srv/shared/old", root);
    expect(result.session.exitStatus).toBe(0);
    expect(nodeAt(result.world, "/home/alice/locked/inner")).toBeUndefined();
  });

  test("without an operand is a usage error", () => {
    const result = run("rmdir");
    expect(result.events).toEqual([stderr(`rmdir: missing operand\n${TRY_HELP}`)]);
    expect(result.session.exitStatus).toBe(1);
  });

  test("an invalid option is a usage error", () => {
    const result = run("rmdir -x a");
    expect(result.events).toEqual([stderr(`rmdir: invalid option -- 'x'\n${TRY_HELP}`)]);
    expect(result.session.exitStatus).toBe(1);
  });

  test.each([
    ["rmdir --help", "--help"],
    ["rmdir --version", "--version"],
  ])("%s gives a notice", (input, option) => {
    expect(run(input).events).toEqual([
      { kind: "notice", command: "rmdir", notice: { key: "option-not-simulated", option } },
    ]);
  });
});

describe("rmdir -v", () => {
  test("writes a line before every removal, also one that fails", () => {
    const result = run("rmdir -v empty full");
    expect(result.events).toEqual([
      stdout("rmdir: removing directory, 'empty'\nrmdir: removing directory, 'full'\n"),
      stderr("rmdir: failed to remove 'full': Directory not empty\n"),
    ]);
  });
});

describe("rmdir -p", () => {
  test.each([
    ["a/b/c", ["a/b", "a"]],
    ["a/b/c/", ["a/b", "a"]],
    ["a//b", ["a"]],
    ["/a/b", ["/a", "/"]],
    ["/a", ["/"]],
    ["a", []],
    ["./a", ["."]],
    ["//", ["/"]],
  ])("parentsOf(%j) is %j", (operand, parents) => {
    expect(parentsOf(operand)).toEqual(parents);
  });

  test("removes the operand and the directories on the way", () => {
    const result = run("rmdir -p a/b/c");
    expect(result.events).toEqual([]);
    expect(result.session.exitStatus).toBe(0);
    expect(nodeAt(result.world, "/home/alice/a")).toBeUndefined();
  });

  test("--parents and the old name --path do the same", () => {
    expect(nodeAt(run("rmdir --parents a/b/c").world, "/home/alice/a")).toBeUndefined();
    expect(nodeAt(run("rmdir --path a/b/c").world, "/home/alice/a")).toBeUndefined();
  });

  test("announces every directory with -v", () => {
    const result = run("rmdir -pv a/b/c");
    expect(result.events).toEqual([
      stdout(
        "rmdir: removing directory, 'a/b/c'\n" +
          "rmdir: removing directory, 'a/b'\n" +
          "rmdir: removing directory, 'a'\n",
      ),
    ]);
  });

  test("stops at the first directory on the way that fails", () => {
    const result = run("rmdir -p full/../empty");
    expect(result.events).toEqual([
      stderr("rmdir: failed to remove directory 'full/..': Directory not empty\n"),
    ]);
    expect(result.session.exitStatus).toBe(1);
    expect(nodeAt(result.world, "/home/alice/empty")).toBeUndefined();
  });

  test("fails at the home directory, whose parent only root may change", () => {
    const result = run("rmdir -p /home/alice/empty");
    expect(result.events).toEqual([
      stderr("rmdir: failed to remove directory '/home/alice': Permission denied\n"),
    ]);
    expect(result.session.exitStatus).toBe(1);
  });

  test("does not remove the directories on the way when the operand fails", () => {
    const result = run("rmdir -p a/b");
    expect(result.events).toEqual([stderr("rmdir: failed to remove 'a/b': Directory not empty\n")]);
    expect(nodeAt(result.world, "/home/alice/a/b/c")?.kind).toBe("directory");
  });
});

describe("rmdir --ignore-fail-on-non-empty", () => {
  test("is silent about a directory that is not empty", () => {
    const result = run("rmdir --ignore-fail-on-non-empty full empty");
    expect(result.events).toEqual([]);
    expect(result.session.exitStatus).toBe(0);
    expect(nodeAt(result.world, "/home/alice/empty")).toBeUndefined();
  });

  test("stops -p quietly at a directory that is not empty", () => {
    const result = run("rmdir -p --ignore-fail-on-non-empty /home/alice/empty");
    expect(result.events).toEqual([]);
    expect(result.session.exitStatus).toBe(0);
  });

  test("is silent when a full directory may hide why it cannot be removed", () => {
    const result = run("rmdir --ignore-fail-on-non-empty locked/stuff /srv/shared/data");
    expect(result.events).toEqual([]);
    expect(result.session.exitStatus).toBe(0);
  });

  test("still reports other errors", () => {
    const result = run("rmdir --ignore-fail-on-non-empty locked/inner notes.txt missing");
    expect(result.events).toEqual([
      stderr(
        "rmdir: failed to remove 'locked/inner': Permission denied\n" +
          "rmdir: failed to remove 'notes.txt': Not a directory\n" +
          "rmdir: failed to remove 'missing': No such file or directory\n",
      ),
    ]);
    expect(result.session.exitStatus).toBe(1);
  });
});

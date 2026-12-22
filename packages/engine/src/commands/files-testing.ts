// A small world and a shell for the tests of the file commands (`find`, `chmod`, `stat` and so on).

import { createGameClock } from "../clock";
import { createCommandLookup, type RegisteredCommand } from "../command-registry";
import type { FsNode } from "../fs-node";
import { type CommandNotice, runScript } from "../interpreter";
import { nodeAtCanonicalPath } from "../lookup";
import { parse } from "../parser";
import { splitPath } from "../path";
import { createSession } from "../session";
import { findHost, type World } from "../world";
import { buildWorld, type NodeSpec } from "../world-builder";
import { cat } from "./cat";
import { cd } from "./cd";
import { echo } from "./echo";

/** The time the test worlds are built at: 2023-11-14 22:13:20 UTC. */
export const START = 1_700_000_000_000;

/** A host `ws01` with the users root, alice and bob; alice and bob are in the group `devs`. */
export function testWorld(files: Readonly<Record<string, NodeSpec>>): World {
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
    createGameClock(START),
  );
}

/** What an input did: its output, its exit status, its notice, and the world after it. */
export interface TestResult {
  readonly out: string;
  readonly err: string;
  readonly status: number;
  /** The notice that stopped the input, with the command it names. */
  readonly notice: (CommandNotice & { readonly command: string }) | undefined;
  readonly world: World;
  /** The node at an absolute path after the input. */
  readonly node: (path: string) => FsNode | undefined;
  /** The mode at an absolute path after the input, in octal. */
  readonly mode: (path: string) => string | undefined;
}

export type TestShell = (input: string, user?: string, world?: World) => TestResult;

/** A shell that runs inputs in `initial` with `commands` and `cat`, `cd` and `echo`. */
export function testShell(initial: World, commands: readonly RegisteredCommand[]): TestShell {
  const lookup = createCommandLookup([cat, cd, echo, ...commands]);
  return (input, user = "alice", world = initial) => {
    const parsed = parse(input);
    if (!parsed.ok) {
      throw new Error(`test input does not parse: ${input}`);
    }
    const result = runScript({
      world,
      session: createSession(world, "ws01", user),
      script: parsed.script,
      commands: lookup,
      clock: createGameClock(START),
      terminal: { columns: 80 },
    });
    const text = (stream: "stdout" | "stderr") =>
      result.events
        .map((event) => (event.kind === "output" && event.stream === stream ? event.text : ""))
        .join("");
    const last = result.events.at(-1);
    const node = (path: string): FsNode | undefined => {
      const root = findHost(result.world, "ws01")?.root;
      return root === undefined ? undefined : nodeAtCanonicalPath(root, splitPath(path).components);
    };
    return {
      out: text("stdout"),
      err: text("stderr"),
      status: result.session.exitStatus,
      notice: last?.kind === "notice" ? { command: last.command, ...last.notice } : undefined,
      world: result.world,
      node,
      mode: (path) => node(path)?.mode.toString(8),
    };
  };
}

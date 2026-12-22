// A small shell for the unit tests of the shell commands: one host with a few users and files, on
// which a test runs a line of input and looks at what the commands wrote. Only tests use it.

import { createGameClock } from "../clock";
import { createCommandLookup, type RegisteredCommand } from "../command-registry";
import { type CommandNotice, runScript } from "../interpreter";
import { parse } from "../parser";
import { createSession, type Session } from "../session";
import type { World } from "../world";
import { buildWorld, type NodeSpec } from "../world-builder";

/** The time at which every input of the test shell runs: Tuesday, 2026-12-22 10:30:00 UTC. */
export const TEST_TIME = Date.UTC(2026, 11, 22, 10, 30, 0);

/** What one input did. */
export interface ShellOutcome {
  /** Everything written to standard output and standard error. */
  readonly out: string;
  readonly err: string;
  readonly status: number;
  /** The game notice that stopped the input. */
  readonly notice: CommandNotice | undefined;
  readonly session: Session;
  readonly world: World;
}

/** Where an input runs, if not in a new login of alice in the test world. */
export interface ShellState {
  readonly user?: string;
  readonly session?: Session;
  readonly world?: World;
}

/** The test world: the host ws01 with the users root, alice and bob, and `files`. */
export function testWorld(files: Readonly<Record<string, NodeSpec>> = {}): World {
  return buildWorld(
    {
      hosts: [
        {
          name: "ws01",
          groups: [
            { name: "root", gid: 0 },
            { name: "sudo", gid: 27, members: ["alice"] },
            { name: "alice", gid: 1000 },
            { name: "bob", gid: 1001 },
            { name: "staff", gid: 1100, members: ["alice", "bob"] },
          ],
          users: [
            { name: "root", uid: 0 },
            { name: "alice", uid: 1000 },
            { name: "bob", uid: 1001 },
          ],
          files: { "/home/alice/": {}, "/home/bob/": { mode: 0o700 }, "/root/": {}, ...files },
        },
      ],
    },
    createGameClock(TEST_TIME),
  );
}

/** A function that runs inputs with `commands` in the world with `files`. */
export function testShell(
  commands: readonly RegisteredCommand[],
  files: Readonly<Record<string, NodeSpec>> = {},
): (input: string, state?: ShellState) => ShellOutcome {
  const lookup = createCommandLookup(commands);
  const initial = testWorld(files);
  return (input, state = {}) => {
    const parsed = parse(input);
    if (!parsed.ok) {
      throw new Error(`test input does not parse: ${input}`);
    }
    const world = state.world ?? initial;
    const result = runScript({
      world,
      session: state.session ?? createSession(world, "ws01", state.user ?? "alice"),
      script: parsed.script,
      commands: lookup,
      clock: createGameClock(TEST_TIME - 1000),
      terminal: { columns: 80 },
    });
    let out = "";
    let err = "";
    let notice: CommandNotice | undefined;
    for (const event of result.events) {
      if (event.kind === "output") {
        out += event.stream === "stdout" ? event.text : "";
        err += event.stream === "stderr" ? event.text : "";
      } else if (event.kind === "notice") {
        notice = event.notice;
      } else {
        throw new Error(`unexpected event ${event.kind} after ${input}`);
      }
    }
    const { session } = result;
    return { out, err, status: session.exitStatus, notice, session, world: result.world };
  };
}

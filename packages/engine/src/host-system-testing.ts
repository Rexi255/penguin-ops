// Helpers for the tests of the commands that read the running system: a small world and a way to
// run an input in it. Only test files import this module.

import { createGameClock } from "./clock";
import { createCommandLookup, type RegisteredCommand } from "./command-registry";
import type { HostSystem } from "./host-system";
import { systemOf } from "./host-system";
import { runScript, type ShellEvent } from "./interpreter";
import { parse } from "./parser";
import { createSession, type Session } from "./session";
import { type Host, replaceHost, type World } from "./world";
import { buildWorld } from "./world-builder";

/** Monday, 2026-01-05, 08:30:59 UTC; the input itself runs a second later, at 08:31:00. */
export const SYSTEM_TEST_START = 1_767_601_859_000;

/** The time at which the first input of a test runs. */
export const SYSTEM_TEST_NOW = SYSTEM_TEST_START + 1000;

export const SYSTEM_TEST_WORLD: World = buildWorld(
  {
    hosts: [
      {
        name: "ws01",
        groups: [
          { name: "root", gid: 0 },
          { name: "adm", gid: 4, members: ["bob"] },
          { name: "alice", gid: 1000 },
          { name: "bob", gid: 1001 },
        ],
        users: [
          { name: "root", uid: 0 },
          { name: "alice", uid: 1000 },
          { name: "bob", uid: 1001 },
        ],
        files: {
          "/etc/hosts": "127.0.0.1\tlocalhost\n127.0.1.1\tws01\n10.20.4.9 printer # office\n",
          "/tmp/": {},
          "/home/alice/notes.txt": "hello\n",
          "/home/bob/": { mode: 0o700 },
          "/boot/efi/": {},
        },
      },
    ],
  },
  createGameClock(SYSTEM_TEST_START),
);

/** What an input printed and left behind. */
export interface SystemRun {
  readonly world: World;
  readonly session: Session;
  readonly stdout: string;
  readonly stderr: string;
  readonly status: number;
  /** The option of the game notice that stopped the input, or the notice's key. */
  readonly notice: string | undefined;
}

/** A function that runs inputs with `commands`, by default as alice in the test world. */
export function systemRunner(commands: readonly RegisteredCommand[]) {
  const lookup = createCommandLookup(commands);
  return (
    input: string,
    options: {
      readonly user?: string;
      readonly world?: World;
      readonly now?: number;
      readonly columns?: number;
    } = {},
  ): SystemRun => {
    const world = options.world ?? SYSTEM_TEST_WORLD;
    const session = createSession(world, world.hosts[0]?.name ?? "", options.user ?? "alice");
    const parsed = parse(input);
    if (!parsed.ok) {
      throw new Error(`test input does not parse: ${input}`);
    }
    const result = runScript({
      ...{ world, session, script: parsed.script, commands: lookup },
      clock: createGameClock((options.now ?? SYSTEM_TEST_NOW) - 1000),
      terminal: { columns: options.columns ?? 200 },
    });
    return {
      ...{ world: result.world, session: result.session, status: result.session.exitStatus },
      stdout: outputOf(result.events, "stdout"),
      stderr: outputOf(result.events, "stderr"),
      notice: noticeOf(result.events),
    };
  };
}

function outputOf(events: readonly ShellEvent[], stream: "stdout" | "stderr"): string {
  return events
    .map((event) => (event.kind === "output" && event.stream === stream ? event.text : ""))
    .join("");
}

function noticeOf(events: readonly ShellEvent[]): string | undefined {
  const last = events.at(-1);
  if (last?.kind !== "notice") {
    return undefined;
  }
  return last.notice.key === "option-not-simulated" ? last.notice.option : last.notice.key;
}

/** The system of the first host of `world` at the time of the first input. */
export function systemIn(world: World, now = SYSTEM_TEST_NOW): HostSystem {
  return systemOf(firstHost(world), now);
}

/** `world` with a changed system on its first host. */
export function withTestSystem(
  change: (system: HostSystem) => HostSystem,
  world: World = SYSTEM_TEST_WORLD,
): World {
  return replaceHost(world, { ...firstHost(world), system: change(systemIn(world)) });
}

function firstHost(world: World): Host {
  const [host] = world.hosts;
  if (host === undefined) {
    throw new Error("the world has no host");
  }
  return host;
}

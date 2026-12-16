import {
  type BaseWorld,
  baseWorldSchema,
  type Playground,
  playgroundSchema,
  type PlaygroundInput,
} from "@penguin-ops/content";
import { createGameClock, type GameClock, TIME_PER_INPUT } from "@penguin-ops/engine";
import { describe, expect, test } from "vitest";

import { type TerminalEvent } from "./level-session";
import { LevelSetupError } from "./level-world";
import {
  type PlaygroundInputResult,
  type PlaygroundSession,
  runPlaygroundInput,
  startPlayground,
} from "./playground";

const START_TIME = 1_750_000_000_000;

const WORLD: BaseWorld = baseWorldSchema.parse({
  format: 1,
  id: "office",
  hosts: [
    {
      name: "desk",
      groups: [{ name: "root", gid: 0 }],
      users: [{ name: "root", uid: 0 }],
      files: { "/etc/motd": "Welcome\n" },
    },
    {
      name: "server",
      groups: [{ name: "root", gid: 0 }],
      users: [{ name: "root", uid: 0 }],
    },
  ],
});

function playground(fields: Partial<PlaygroundInput> = {}): Playground {
  return playgroundSchema.parse({
    format: 1,
    start: { files: { "~/practice/notes.txt": "first line\nsecond line\n" } },
    ...fields,
  });
}

interface Visit {
  readonly clock: GameClock;
  session: PlaygroundSession;
}

function visit(fields: Partial<PlaygroundInput> = {}, player = "alice"): Visit {
  const clock = createGameClock(START_TIME);
  return {
    clock,
    session: startPlayground({ playground: playground(fields), world: WORLD, player }, clock),
  };
}

/** Submits `input` and keeps the new session of an input that ran. */
function submit(game: Visit, input: string): PlaygroundInputResult {
  const result = runPlaygroundInput(game.session, input, {
    clock: game.clock,
    terminal: { columns: 80 },
  });
  if (result.kind === "ran") {
    game.session = result.session;
  }
  return result;
}

/** The text written to standard output and standard error by the events. */
function text(events: readonly TerminalEvent[]): string {
  return events.map((event) => (event.kind === "output" ? event.text : "")).join("");
}

function ran(result: PlaygroundInputResult) {
  if (result.kind !== "ran") {
    throw new Error("the input did not run");
  }
  return result;
}

describe("startPlayground", () => {
  test("logs the player in on the default host in the home, with the start files", () => {
    const game = visit();
    expect(game.session.shell.host).toBe("desk");
    expect(game.session.shell.cwd).toBe("/home/alice");
    expect(game.session.commandsUsed).toEqual([]);
    expect(text(ran(submit(game, "cat practice/notes.txt")).terminal)).toBe(
      "first line\nsecond line\n",
    );
  });

  test("starts on the start host in the start directory", () => {
    const game = visit({
      start: { host: "server", cwd: "~/practice", files: { "~/practice/": {} } },
    });
    expect(game.session.shell.host).toBe("server");
    expect(game.session.shell.cwd).toBe("/home/alice/practice");
  });

  test("starts fresh on every visit: nothing of an earlier visit is kept", () => {
    const first = visit();
    submit(first, "rm practice/notes.txt");
    submit(first, "mkdir mine");
    expect(text(ran(submit(first, "ls -a")).terminal)).toBe(".  ..  mine  practice\n");
    const second = visit();
    expect(text(ran(submit(second, "ls -a")).terminal)).toBe(".  ..  practice\n");
    expect(text(ran(submit(second, "ls practice")).terminal)).toBe("notes.txt\n");
    expect(second.session.shell.history.entries).toHaveLength(2);
  });

  test("throws a LevelSetupError for an invalid or taken player name", () => {
    expect(() => visit({}, "Alice")).toThrow(LevelSetupError);
    expect(() => visit({}, "root")).toThrow(
      new LevelSetupError('the user name "root" is already taken on the host "desk"'),
    );
  });

  test("throws a LevelSetupError for an unknown start host or a start directory that is none", () => {
    expect(() => visit({ start: { host: "moon" } })).toThrow(
      new LevelSetupError('the world "office" has no host "moon"'),
    );
    expect(() => visit({ start: { cwd: "/etc/motd" } })).toThrow(
      new LevelSetupError('the start directory "/etc/motd" is not a directory of the world'),
    );
  });
});

describe("runPlaygroundInput", () => {
  test("runs commands that change the world and the shell, and moves the clock", () => {
    const game = visit();
    const result = ran(submit(game, "mkdir tests && cd tests"));
    expect(result.terminal).toEqual([]);
    expect(game.session.shell.cwd).toBe("/home/alice/tests");
    expect(game.clock.now()).toBe(START_TIME + TIME_PER_INPUT);
    expect(text(ran(submit(game, "pwd")).terminal)).toBe("/home/alice/tests\n");
  });

  test("gives the output as rules would see it and no game events", () => {
    const result = ran(submit(visit(), "head -n 1 practice/notes.txt"));
    expect(result.output).toBe("first line\n");
    expect(result.gameOutput).toEqual([]);
    expect(result).not.toHaveProperty("game");
  });

  test("records each command that ran once, in the order first run", () => {
    const game = visit();
    submit(game, "ls");
    submit(game, "cat practice/notes.txt | wc -l");
    submit(game, "ls practice");
    submit(game, "nosuchcommand");
    expect(game.session.commandsUsed).toEqual(["ls", "cat", "wc"]);
  });

  test("the game command hint shows its text but asks for no hint: there is no ticket", () => {
    const result = ran(submit(visit(), "hint"));
    expect(result.gameOutput).toEqual(["hint"]);
    expect(result).not.toHaveProperty("game");
  });

  test("an input that needs another line changes nothing", () => {
    const game = visit();
    const before = game.session;
    expect(submit(game, "echo 'open")).toEqual({ kind: "incomplete", missing: "single-quote" });
    expect(game.session).toBe(before);
    expect(game.clock.now()).toBe(START_TIME);
  });

  test("a syntax error is reported like bash and runs nothing", () => {
    const game = visit();
    const result = ran(submit(game, "ls )"));
    expect(text(result.terminal)).toBe("bash: syntax error near unexpected token `)'\n");
    expect(game.session.shell.exitStatus).toBe(2);
    expect(game.session.commandsUsed).toEqual([]);
  });
});

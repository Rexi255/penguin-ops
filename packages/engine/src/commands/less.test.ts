import { describe, expect, test } from "vitest";

import { createGameClock } from "../clock";
import { createCommandLookup } from "../command-registry";
import { runScript, type ScriptResult, type ShellEvent } from "../interpreter";
import { parse } from "../parser";
import { createSession, type Session } from "../session";
import { buildWorld } from "../world-builder";
import { COMMANDS } from ".";

const BUILT = 1_700_000_000_000;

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
          "/home/alice/notes.txt": "hello world\nsecond line\n",
          "/home/alice/short.txt": "one two three",
          "/home/alice/empty.txt": "",
          "/home/alice/big.txt": "x\n".repeat(600),
          "/home/alice/secret.txt": { content: "top\n", mode: 0o200 },
          "/home/alice/docs/": {},
          "/srv/closed/": { mode: 0o700 },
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

function pager(...files: { name: string | undefined; text: string }[]): ShellEvent {
  return { kind: "full-screen", program: { kind: "pager", files } };
}

const NOTES = "hello world\nsecond line\n";

describe("less", () => {
  test("opens a file in the pager on the terminal", () => {
    const result = run("less notes.txt");
    expect(result.events).toEqual([pager({ name: "notes.txt", text: NOTES })]);
    expect(result.session.exitStatus).toBe(0);
  });

  test("opens several files in one pager, in order", () => {
    expect(run("less short.txt notes.txt").events).toEqual([
      pager({ name: "short.txt", text: "one two three" }, { name: "notes.txt", text: NOTES }),
    ]);
  });

  test("pages standard input from a pipe or a file, also for -", () => {
    expect(run("echo hi | less").events).toEqual([pager({ name: undefined, text: "hi\n" })]);
    expect(run("less < short.txt").events).toEqual([
      pager({ name: undefined, text: "one two three" }),
    ]);
    expect(run("echo hi | less - short.txt").events).toEqual([
      pager({ name: undefined, text: "hi\n" }, { name: "short.txt", text: "one two three" }),
    ]);
  });

  test("goes on with the input after the pager", () => {
    expect(run("less empty.txt; echo after").events).toEqual([
      pager({ name: "empty.txt", text: "" }),
      stdout("after\n"),
    ]);
  });

  test("copies its inputs like cat into a pipe or a file", () => {
    expect(run("less notes.txt short.txt | cat").events).toEqual([stdout(`${NOTES}one two three`)]);
    expect(run("echo hi | less | cat").events).toEqual([stdout("hi\n")]);
  });

  test.each([
    ["missing", "missing: No such file or directory"],
    ["notes.txt/x", "notes.txt/x: Not a directory"],
    ["secret.txt", "secret.txt: Permission denied"],
    ["docs", "docs is a directory"],
  ])("@differential less %s reports %j and exits with 1", (operand, message) => {
    const result = run(`less ${operand}`);
    expect(result.events).toEqual([stderr(`${message}\n`)]);
    expect(result.session.exitStatus).toBe(1);
  });

  test("@differential reports the files it cannot open and pages the others", () => {
    const result = run("less missing notes.txt");
    expect(result.events).toEqual([
      stderr("missing: No such file or directory\n"),
      pager({ name: "notes.txt", text: NOTES }),
    ]);
    expect(result.session.exitStatus).toBe(0);
  });

  test("@differential without a file and with the terminal as input asks for a file name", () => {
    const result = run("less");
    expect(result.events).toEqual([stderr('Missing filename ("less --help" for help)\n')]);
    expect(result.session.exitStatus).toBe(1);
  });

  test("stops with a notice when - would read the terminal among other files", () => {
    expect(run("less notes.txt -").events).toEqual([
      { kind: "notice", command: "less", notice: { key: "terminal-input-not-simulated" } },
    ]);
  });

  test("@differential pages nothing for a directory as standard input", () => {
    expect(run("less < docs").events).toEqual([pager({ name: undefined, text: "" })]);
  });

  test.each([
    ["less -N notes.txt", "-N"],
    ["less -iN notes.txt", "-i"],
    ["less --quit-if-one-screen notes.txt", "--quit-if-one-screen"],
    ["less --tabs=4 notes.txt", "--tabs"],
    ["less +G notes.txt", "+G"],
    ["less notes.txt -S", "-S"],
  ])("%s gives a notice for %s", (input, option) => {
    expect(run(input).events).toEqual([
      { kind: "notice", command: "less", notice: { key: "option-not-simulated", option } },
    ]);
  });

  test("reads arguments after -- as files", () => {
    const result = run("less -- -N");
    expect(result.events).toEqual([stderr("-N: No such file or directory\n")]);
  });
});

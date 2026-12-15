import { describe, expect, test } from "vitest";

import { createGameClock } from "../clock";
import { createCommandLookup } from "../command-registry";
import { runScript, type ScriptResult, type ShellEvent } from "../interpreter";
import { parse } from "../parser";
import { createSession, type Session } from "../session";
import { buildWorld } from "../world-builder";
import { COMMANDS } from ".";
import { countText, matchTotalMode } from "./wc";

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

const TRY_HELP = "Try 'wc --help' for more information.\n";

describe("countText", () => {
  test.each([
    ["", { lines: 0, words: 0, chars: 0, bytes: 0, maxLineLength: 0 }],
    ["a b\n", { lines: 1, words: 2, chars: 4, bytes: 4, maxLineLength: 3 }],
    ["no newline", { lines: 0, words: 2, chars: 10, bytes: 10, maxLineLength: 10 }],
    ["  spaced   out  \n\n", { lines: 2, words: 2, chars: 18, bytes: 18, maxLineLength: 16 }],
    ["Grüße\n", { lines: 1, words: 1, chars: 6, bytes: 8, maxLineLength: 5 }],
    ["日本\n", { lines: 1, words: 1, chars: 3, bytes: 7, maxLineLength: 4 }],
    ["a\tb\n", { lines: 1, words: 2, chars: 4, bytes: 4, maxLineLength: 9 }],
    ["ab\rc\fd\n", { lines: 1, words: 3, chars: 7, bytes: 7, maxLineLength: 2 }],
    ["a\vb", { lines: 0, words: 2, chars: 3, bytes: 3, maxLineLength: 2 }],
    ["a\u00a0b\u2003c", { lines: 0, words: 3, chars: 5, bytes: 8, maxLineLength: 5 }],
  ])("counts %j", (text, counts) => {
    expect(countText(text)).toEqual(counts);
  });

  test("@differential lets control characters neither start nor end a word, with no width", () => {
    expect(countText("a\u0001b \u0001\n")).toEqual({
      lines: 1,
      words: 1,
      chars: 6,
      bytes: 6,
      maxLineLength: 3,
    });
  });
});

describe("matchTotalMode", () => {
  test.each([
    ["auto", { kind: "mode", mode: "auto" }],
    ["always", { kind: "mode", mode: "always" }],
    ["o", { kind: "mode", mode: "only" }],
    ["n", { kind: "mode", mode: "never" }],
    ["al", { kind: "mode", mode: "always" }],
    ["a", { kind: "ambiguous" }],
    ["", { kind: "ambiguous" }],
    ["sometimes", { kind: "invalid" }],
  ])("%j", (argument, result) => {
    expect(matchTotalMode(argument)).toEqual(result);
  });
});

describe("wc", () => {
  test("writes lines, words and bytes in the width of the files' size", () => {
    const result = run("wc notes.txt");
    expect(result.events).toEqual([stdout(" 2  4 24 notes.txt\n")]);
    expect(result.session.exitStatus).toBe(0);
  });

  test("writes a single count of a single file without padding", () => {
    expect(run("wc -l big.txt").events).toEqual([stdout("600 big.txt\n")]);
    expect(run("wc -c short.txt").events).toEqual([stdout("13 short.txt\n")]);
  });

  test("writes a total after several files, in the width of their summed size", () => {
    expect(run("wc -l notes.txt short.txt empty.txt").events).toEqual([
      stdout(" 2 notes.txt\n 0 short.txt\n 0 empty.txt\n 2 total\n"),
    ]);
    expect(run("wc notes.txt big.txt").events).toEqual([
      stdout("   2    4   24 notes.txt\n 600  600 1200 big.txt\n 602  604 1224 total\n"),
    ]);
  });

  test("writes the counts in a fixed order whatever the order of the options", () => {
    expect(run("wc -L -c -m -w -l short.txt").events).toEqual([
      stdout(" 0  3 13 13 13 short.txt\n"),
    ]);
    expect(run("wc --lines --words --chars --bytes --max-line-length short.txt").events).toEqual([
      stdout(" 0  3 13 13 13 short.txt\n"),
    ]);
  });

  test("reads standard input from a pipe, without a name and in a width of 7", () => {
    expect(run("echo hello world | wc").events).toEqual([stdout("      1       2      12\n")]);
    expect(run("echo hello world | wc -w").events).toEqual([stdout("2\n")]);
    expect(run("echo hello | wc - notes.txt").events).toEqual([
      stdout(
        "      1       1       6 -\n      2       4      24 notes.txt\n      3       5      30 total\n",
      ),
    ]);
  });

  test("measures standard input from a file like a regular file", () => {
    expect(run("wc < notes.txt").events).toEqual([stdout(" 2  4 24\n")]);
  });

  test("stops with a notice when it would read the terminal", () => {
    expect(run("wc").events).toEqual([
      { kind: "notice", command: "wc", notice: { key: "terminal-input-not-simulated" } },
    ]);
  });

  test("reports a directory and counts it as empty, in a width of 7", () => {
    const result = run("wc docs");
    expect(result.events).toEqual([
      stderr("wc: docs: Is a directory\n"),
      stdout("      0       0       0 docs\n"),
    ]);
    expect(result.session.exitStatus).toBe(1);
  });

  test("@differential reports standard input that is a directory by its name", () => {
    const result = run("wc < docs");
    expect(result.events).toEqual([
      stderr("wc: 'standard input': Is a directory\n"),
      stdout("      0       0       0\n"),
    ]);
    expect(result.session.exitStatus).toBe(1);
  });

  test.each([
    ["missing", "No such file or directory"],
    ["notes.txt/x", "Not a directory"],
    ["secret.txt", "Permission denied"],
    ["/srv/closed/x", "Permission denied"],
  ])("wc %s: %s, without counts", (operand, message) => {
    const result = run(`wc ${operand}`);
    expect(result.events).toEqual([stderr(`wc: ${operand}: ${message}\n`)]);
    expect(result.session.exitStatus).toBe(1);
  });

  test("goes on after an error; a file it cannot read still counts for the width", () => {
    const result = run("wc short.txt missing secret.txt");
    expect(result.events).toEqual([
      stdout(" 0  3 13 short.txt\n"),
      stderr("wc: missing: No such file or directory\nwc: secret.txt: Permission denied\n"),
      stdout(" 0  3 13 total\n"),
    ]);
    expect(result.session.exitStatus).toBe(1);
  });

  test("quotes names in messages like the shell, and names with a newline also in the counts", () => {
    expect(run("wc 'my file'").events).toEqual([
      stderr("wc: 'my file': No such file or directory\n"),
    ]);
    const withNewline = run('echo x > "a\nb" && wc -c "a\nb"');
    expect(withNewline.events).toEqual([stdout("2 'a'$'\\n''b'\n")]);
  });

  test("an invalid option is a usage error", () => {
    const result = run("wc -x a");
    expect(result.events).toEqual([stderr(`wc: invalid option -- 'x'\n${TRY_HELP}`)]);
    expect(result.session.exitStatus).toBe(1);
  });

  test.each([
    ["wc --files0-from=list", "--files0-from"],
    ["wc --help", "--help"],
    ["wc --version", "--version"],
  ])("%s gives a notice", (input, option) => {
    expect(run(input).events).toEqual([
      { kind: "notice", command: "wc", notice: { key: "option-not-simulated", option } },
    ]);
  });
});

describe("wc --total", () => {
  test("always writes the total, also for one file", () => {
    expect(run("wc -l --total=always notes.txt").events).toEqual([
      stdout("2 notes.txt\n2 total\n"),
    ]);
  });

  test("never writes it, also for several files", () => {
    expect(run("wc -l --total=never notes.txt short.txt").events).toEqual([
      stdout(" 2 notes.txt\n 0 short.txt\n"),
    ]);
  });

  test("only writes the total, without its name", () => {
    expect(run("wc --total=only notes.txt short.txt").events).toEqual([stdout(" 2  7 37\n")]);
  });

  test("accepts an unambiguous prefix, and the last one counts", () => {
    expect(run("wc -l --total=o --total n notes.txt short.txt").events).toEqual([
      stdout(" 2 notes.txt\n 0 short.txt\n"),
    ]);
  });

  test.each([
    ["sometimes", "invalid"],
    ["a", "ambiguous"],
  ])("--total=%s is a usage error: %s", (argument, kind) => {
    const result = run(`wc --total=${argument} notes.txt`);
    expect(result.events).toEqual([
      stderr(
        `wc: ${kind} argument ‘${argument}’ for ‘--total’\n` +
          "Valid arguments are:\n  - ‘auto’\n  - ‘always’\n  - ‘only’\n  - ‘never’\n" +
          TRY_HELP,
      ),
    ]);
    expect(result.session.exitStatus).toBe(1);
  });
});

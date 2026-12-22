import { describe, expect, test } from "vitest";

import { testShell, testWorld } from "./files-testing";
import { truncate } from "./truncate";

const run = testShell(
  testWorld({
    "/home/alice/a.txt": "0123456789",
    "/home/alice/b.txt": "123",
    "/home/alice/umlaut.txt": "ä",
    "/home/alice/docs/": {},
    "/etc/hosts": "x",
  }),
  [truncate],
);

function content(input: string, path = "/home/alice/a.txt"): string | undefined {
  const node = run(input).node(path);
  return node?.kind === "file" ? node.content : undefined;
}

describe("truncate", () => {
  test.each([
    ["truncate -s 0 a.txt", ""],
    ["truncate -s 4 a.txt", "0123"],
    ["truncate -s 12 a.txt", "0123456789\0\0"],
    ["truncate -s +1 a.txt", "0123456789\0"],
    ["truncate -s -3 a.txt", "0123456"],
    ["truncate -s -30 a.txt", ""],
    ["truncate -s '<5' a.txt", "01234"],
    ["truncate -s '>5' a.txt", "0123456789"],
    ["truncate -s /4 a.txt", "01234567"],
    ["truncate -s %4 a.txt", "0123456789\0\0"],
    ["truncate -r b.txt a.txt", "012"],
    ["truncate -r b.txt -s +1 a.txt", "0123"],
  ])("%s", (input, expected) => {
    expect(content(input)).toBe(expected);
  });

  test("reads units and creates a missing file, but not with -c", () => {
    expect(content("truncate -s 1K new", "/home/alice/new")).toHaveLength(1024);
    const kept = run("truncate -c -s 1K new");
    expect(kept.status).toBe(0);
    expect(kept.node("/home/alice/new")).toBeUndefined();
  });

  test.each([
    ["truncate -s x a.txt", "Invalid number: ‘x’\n"],
    ["truncate -s '<' a.txt", "Invalid number: ‘’\n"],
    ["truncate -s '<+1' a.txt", "multiple relative modifiers specified\nTRY"],
    ["truncate -s /0 a.txt", "division by zero\n"],
    ["truncate a.txt", "you must specify either ‘--size’ or ‘--reference’\nTRY"],
    [
      "truncate -r b.txt -s 1 a.txt",
      "you must specify a relative ‘--size’ with ‘--reference’\nTRY",
    ],
    ["truncate -s 0", "missing file operand\nTRY"],
    ["truncate -r nope a.txt", "cannot stat 'nope': No such file or directory\n"],
    ["truncate -s 0 docs", "cannot open 'docs' for writing: Is a directory\n"],
    ["truncate -s 0 /etc/hosts", "cannot open '/etc/hosts' for writing: Permission denied\n"],
    ["truncate -s 0 nope/x", "cannot open 'nope/x' for writing: No such file or directory\n"],
  ])("%s fails", (input, message) => {
    const err = message.replace("TRY", "Try 'truncate --help' for more information.\n");
    expect(run(input)).toMatchObject({ err: `truncate: ${err}`, status: 1 });
  });

  test("stops for half a character and for huge files", () => {
    expect(run("truncate -s 1 umlaut.txt").notice?.key).toBe("invalid-utf8-not-simulated");
    expect(run("truncate -s 1G a.txt").notice?.key).toBe("large-output-not-simulated");
  });
});

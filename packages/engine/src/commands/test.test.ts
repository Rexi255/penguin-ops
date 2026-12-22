import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { testBracket, testCommand } from "./test";
import { testShell } from "./test-shell";

const run = testShell([testCommand, testBracket, echo, cat], {
  "/home/alice/note": { content: "hi\n", mtime: 2000 },
  "/home/alice/old": { content: "", mtime: 1000 },
  "/home/alice/tool": { content: "x", mode: 0o755 },
  "/home/alice/dir/": {},
  "/home/bob/private": "x",
  "/shared/": { mode: 0o1777 },
  "/special": { mode: 0o6755, content: "x" },
  "/secret": { mode: 0o600, content: "x" },
});

describe("test", () => {
  test.each([
    "a",
    "-n a",
    "-z ''",
    "a = a",
    "a == a",
    "a != b",
    "a \\< b",
    "b \\> a",
    "2 -eq 2",
    "' 2 ' -eq +2",
    "2 -ne 3",
    "-1 -lt 0",
    "2 -le 2",
    "3 -gt 2",
    "3 -ge 3",
    "! ''",
    "! a = b",
    "! -f nope",
    "a -a b",
    "'' -o b",
    "\\( a \\)",
    "\\( -n a \\)",
    "\\( a = a \\) -a \\( b = b -o c = d \\)",
    "! a = b -a ! c = d",
    "x -a '' -o y",
    "-n a -a b",
    "-f",
    "!",
    "--help",
    "-e note",
    "-a note",
    "-f note",
    "-d dir",
    "-s note",
    "-s dir",
    "-r note",
    "-w note",
    "-x tool",
    "-O note",
    "-G note",
    "-k /shared",
    "-u /special",
    "-g /special",
    "note -nt old",
    "old -ot note",
    "note -nt nope",
    "note -ef ./dir/../note",
    "-v HOME",
    "-t 0",
    "-t 1",
    "-t 2",
  ])("%s is true", (expression) => {
    expect(run(`test ${expression}`)).toMatchObject({ out: "", err: "", status: 0 });
    expect(run(`[ ${expression} ]`)).toMatchObject({ out: "", err: "", status: 0 });
  });

  test.each([
    "",
    "''",
    "-n ''",
    "a = b",
    "2 -eq 3",
    "! a = a",
    "a -a ''",
    "-e nope",
    "-f dir",
    "-d note",
    "-s old",
    "-x note",
    "-r /secret",
    "-w /secret",
    "-e /home/bob/private",
    "-O /special",
    "-L note",
    "-h note",
    "-p note",
    "nope -nt note",
    "nope -ef nope",
    "-v NOPE",
    "-t 9",
    "-t x",
  ])("%s is false", (expression) => {
    expect(run(`test ${expression}`)).toMatchObject({ out: "", err: "", status: 1 });
  });

  test("root may read everything", () => {
    expect(run("[ -r /secret -a -e /home/bob/private ]", { user: "root" }).status).toBe(0);
  });

  test("-t sees pipes and files", () => {
    expect(run("echo | test -t 0").status).toBe(1);
    expect(run("test -t 1 | cat; test -t 1 > out").status).toBe(1);
  });

  test.each([
    ["a b", "a: unary operator expected"],
    ["-q b", "-q: unary operator expected"],
    ["a -a", "a: unary operator expected"],
    ["a b c", "b: binary operator expected"],
    ["a = b c", "too many arguments"],
    ["a = a -b c", "syntax error: `-b' unexpected"],
    ["a = a -a", "argument expected"],
    ["1 -eq x", "x: integer expression expected"],
    ["'' -eq 0", ": integer expression expected"],
    ["99999999999999999999 -gt 1", "99999999999999999999: integer expression expected"],
    ["\\( a = a -a b = c x", "`)' expected, found x"],
    ["\\( a = a -a b", "`)' expected"],
  ])("%s is a syntax error", (expression, message) => {
    expect(run(`test ${expression}`)).toMatchObject({
      out: "",
      err: `bash: test: ${message}\n`,
      status: 2,
    });
  });

  test("[ needs its closing bracket", () => {
    expect(run("[ a = a")).toMatchObject({ err: "bash: [: missing `]'\n", status: 2 });
    expect(run("[")).toMatchObject({ err: "bash: [: missing `]'\n", status: 2 });
  });

  test.each(["-o noclobber", "-N note"])("%s is not simulated", (expression) => {
    expect(run(`test ${expression}`).notice).toEqual({
      key: "option-not-simulated",
      option: expression.slice(0, 2),
    });
  });

  test("works with && and ||", () => {
    expect(run("[ -f note ] && echo yes || echo no").out).toBe("yes\n");
    expect(run("[ -f nope ] && echo yes || echo no").out).toBe("no\n");
  });
});

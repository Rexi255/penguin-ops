import { describe, expect, test } from "vitest";

import { find } from "./find";
import { testShell, testWorld } from "./files-testing";
import { rm } from "./rm";
import { splitInput, xargs } from "./xargs";

const run = testShell(
  testWorld({
    "/home/alice/list": "a b\n\n  c d \ne\nf\n",
    "/home/alice/lines": "one two\nthree\n",
    "/home/alice/quotes": `'a b' "c'd" e\\ f g""h\n`,
    "/home/alice/broken": "a\n'b\n",
    "/home/alice/csv": "a,b c,d",
    "/home/alice/none": "",
    "/home/alice/my file.log": "x",
    "/home/alice/z.log": "z",
  }),
  [xargs, find, rm],
);

describe("xargs", () => {
  test.each([
    ["cat list | xargs", "a b c d e f\n"],
    ["xargs < list", "a b c d e f\n"],
    ["xargs echo x -n < list", "x -n a b c d e f\n"],
    ["xargs -n 2 < list", "a b\nc d\ne f\n"],
    ["xargs -n4 < list", "a b c d\ne f\n"],
    ["xargs -L 1 < list", "a b\nc d e\nf\n"],
    ["xargs --max-lines < lines", "one two\nthree\n"],
    ["xargs -I {} echo [{}] {}! < lines", "[one two] one two!\n[three] three!\n"],
    ["xargs -i echo '<{}>' < lines", "<one two>\n<three>\n"],
    ["xargs -I F echo F F < quotes", "a b c'd e f gh a b c'd e f gh\n"],
    ["xargs -n 1 < quotes", "a b\nc'd\ne f\ngh\n"],
    ["xargs -d , -n 1 < csv", "a\nb c\nd\n"],
    ["xargs -d '\\n' -n 1 < lines", "one two\nthree\n"],
    ["xargs -d '\\x2c' < csv", "a b c d\n"],
    ["xargs -d '\\054' < csv", "a b c d\n"],
    ["xargs < none", "\n"],
    ["xargs -r < none", ""],
    ["xargs -I {} echo {} < none", ""],
    ["xargs -a lines -P 4 -x", "one two three\n"],
  ])("%s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "", status: 0 });
  });

  test("works with find -print0 and keeps the changes of its commands", () => {
    const result = run("find . -name '*.log' -print0 | xargs -0 rm");
    expect(result).toMatchObject({ out: "", err: "", status: 0 });
    expect(result.node("/home/alice/my file.log")).toBeUndefined();
    expect(result.node("/home/alice/z.log")).toBeUndefined();
  });

  test("gives its commands an empty input, or its own with -a", () => {
    expect(run("xargs -n 9 cat - < none")).toMatchObject({ out: "", status: 0 });
    expect(run("echo input | xargs -a none cat").out).toBe("input\n");
  });

  test("shows its commands with -t and asks with -p", () => {
    expect(run("xargs -t -I {} echo {} < lines").err).toBe("echo 'one two'\necho three\n");
    expect(run("xargs -p < lines")).toMatchObject({
      err: "echo one two three ?...",
      notice: { command: "xargs", key: "terminal-input-not-simulated" },
    });
  });

  test("splits very long command lines", () => {
    const world = testWorld({ "/home/alice/long": `${"x".repeat(50_000)}\n`.repeat(3) });
    expect(run("xargs < long", "alice", world).out.trimEnd().split("\n")).toHaveLength(2);
    const huge = testWorld({ "/home/alice/long": "x".repeat(140_000) });
    expect(run("xargs < long", "alice", huge)).toMatchObject({
      err: "xargs: argument line too long\n",
      status: 1,
    });
  });

  test.each([
    [
      "xargs cat < csv",
      123,
      "cat: a,b: No such file or directory\ncat: c,d: No such file or directory\n",
    ],
    ["xargs nope < lines", 127, "xargs: nope: No such file or directory\n"],
    ["xargs -a nope", 1, "xargs: Cannot open input file ‘nope’: No such file or directory\n"],
    ["xargs < /tmp", 1, "xargs: read error: Is a directory\n"],
    ["xargs -n 0 < list", 1, "xargs: value 0 for -n option should be >= 1\nTRY"],
    ["xargs -L x < list", 1, 'xargs: invalid number "x" for -L option\nTRY'],
    ["xargs -P -1 < list", 1, "xargs: value -1 for -P option should be >= 0\nTRY"],
    [
      "xargs -d ab < list",
      1,
      "xargs: Invalid input delimiter specification ab: the delimiter must be either a single " +
        "character or an escape sequence starting with \\.\n",
    ],
  ])("%s fails", (input, status, message) => {
    const err = message.replace("TRY", "Try 'xargs --help' for more information.\n");
    expect(run(input)).toMatchObject({ out: "", err, status });
  });

  test("stops at a quote without its end, after a command for the items before it", () => {
    expect(run("xargs -n 1 < broken")).toMatchObject({
      out: "a\n",
      err:
        "xargs: unmatched single quote; by default quotes are special to xargs unless you use " +
        "the -0 option\n",
      status: 1,
    });
    expect(run("xargs < broken").out).toBe("a\n");
    expect(run("xargs -x < broken").out).toBe("");
    expect(run('echo "\'" | xargs echo x')).toMatchObject({ out: "", status: 1 });
    expect(splitInput('"', false).error).toContain("unmatched double quote");
  });

  test("ends with 124 when a command exits with 255", () => {
    const shell = testShell(testWorld({ "/home/alice/list": "a\nb\n" }), [
      xargs,
      { name: "fail", run: () => ({ exitStatus: 255 }) },
    ]);
    expect(shell("xargs -n 1 fail < list")).toMatchObject({
      err: "xargs: fail: exited with status 255; aborting\n",
      status: 124,
    });
  });

  test("stops for the terminal and for commands that are not simulated", () => {
    expect(run("xargs").notice?.key).toBe("terminal-input-not-simulated");
    expect(run("xargs mount < list").notice).toEqual({
      command: "mount",
      key: "command-not-simulated",
    });
    expect(run("xargs -s 100 < list").notice).toMatchObject({ option: "-s" });
  });
});

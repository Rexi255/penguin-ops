import { describe, expect, test } from "vitest";

import { nodeAtCanonicalPath } from "../lookup";
import { cat } from "./cat";
import { echo } from "./echo";
import { partSuffix, split } from "./split";
import { testShell } from "./test-shell";

const NUMBERS = Array.from({ length: 30 }, (_, index) => `${String(index + 1)}\n`).join("");

const run = testShell([cat, echo, split], {
  "/home/alice/in/docs/": {},
  "/home/alice/in/s30": NUMBERS,
  "/home/alice/in/f": "b 2\na 10\nc 1\n",
  "/home/alice/in/nn": "one",
  "/home/alice/in/empty": "",
  "/home/alice/in/umlauts": "äöü",
  "/home/alice/in/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

/** The files that `split` made in the home directory, with their contents. */
function files(world: ReturnType<typeof run>["world"]): Record<string, string> {
  const root = world.hosts[0]?.root;
  const home = root === undefined ? undefined : nodeAtCanonicalPath(root, ["home", "alice"]);
  const found: Record<string, string> = {};
  if (home?.kind === "directory") {
    for (const [name, node] of home.entries) {
      if (node.kind === "file") {
        found[name] = node.content;
      }
    }
  }
  return found;
}

function names(input: string): string {
  return Object.keys(files(run(input).world))
    .sort()
    .join(" ");
}

function lines(first: number, last: number): string {
  return Array.from({ length: last - first + 1 }, (_, index) => `${String(first + index)}\n`).join(
    "",
  );
}

describe("split", () => {
  // Compared with GNU split.
  test.each([
    ["split -l 10 in/s30", "xaa xab xac"],
    ["split -10 in/s30", "xaa xab xac"],
    ["split -5 -5 in/s30", "xaa xab xac xad xae xaf"],
    ["split -b 40 in/s30", "xaa xab xac"],
    ["split -b 1K in/s30", "xaa"],
    ["split -n r/3 in/s30", "xaa xab xac"],
    ["split -d -l 10 in/s30 p", "p00 p01 p02"],
    ["split --numeric-suffixes=5 -l 10 in/s30", "x05 x06 x07"],
    ["split --numeric-suffixes=5 -a 3 -l 10 in/s30", "x005 x006 x007"],
    ["split -x -l 3 in/s30", "x00 x01 x02 x03 x04 x05 x06 x07 x08 x09"],
    ["split --hex-suffixes=9 -l 10 in/s30", "x09 x0a x0b"],
    ["split --additional-suffix=.txt -l 10 in/s30 part", "partaa.txt partab.txt partac.txt"],
    ["split -a 0 -l 10 in/s30", "xaa xab xac"],
    ["split -C 10 in/s30", "xaa xab xac xad xae xaf xag xah xai"],
    ["split -n 5 in/nn", "xaa xab xac xad xae"],
    ["split -e -n 5 in/nn", "xaa xab xac"],
    ["split -d -n 12 in/s30", "x00 x01 x02 x03 x04 x05 x06 x07 x08 x09 x10 x11"],
    ["split in/empty", ""],
    ["split in/s30", "xaa"],
  ])("%s writes %s", (input, expected) => {
    expect(run(input)).toMatchObject({ out: "", err: "", status: 0 });
    expect(names(input)).toBe(expected);
  });

  test.each([
    ["split -n 3 in/s30", { xaa: lines(1, 12), xab: lines(13, 21), xac: lines(22, 30) }],
    ["split -n l/3 in/s30", { xaa: lines(1, 12), xab: lines(13, 21), xac: lines(22, 30) }],
    ["split -C 7 in/f", { xaa: "b 2\n", xab: "a 10\n", xac: "c 1\n" }],
    ["split -C 3 in/f", { xaa: "b 2", xab: "\n", xac: "a 1", xad: "0\n", xae: "c 1", xaf: "\n" }],
    ["cat in/nn | split -b 2 -", { xaa: "on", xab: "e" }],
    ["split -b 2 in/umlauts", { xaa: "ä", xab: "ö", xac: "ü" }],
  ])("%s", (input, expected) => {
    expect(files(run(input).world)).toEqual(expected);
  });

  // GNU split 9.0 miscounts from a start value with a letter (`x0d x0e x0f`); the game counts on.
  test("@differential --hex-suffixes counts on from a letter", () => {
    expect(names("split --hex-suffixes=f -l 10 in/s30")).toBe("x0f x10 x11");
  });

  test("@differential the first parts take the bytes that are left over", () => {
    expect(files(run("split -n 2 in/nn").world)).toEqual({ xaa: "on", xab: "e" });
  });

  test.each([
    ["split --verbose -n 2 in/s30", "creating file 'xaa'\ncreating file 'xab'\n"],
    ["split -n 2/3 in/s30", lines(13, 21)],
    ["split -n l/2/3 in/s30", lines(13, 21)],
    ["split -n r/2/3 in/f", "a 10\n"],
    ["split -n 11/12 in/nn", ""],
  ])("%s writes to standard output", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "", status: 0 });
  });

  const TRY_HELP = "Try 'split --help' for more information.\n";
  test.each([
    ["split -l 0 in/f", "invalid number of lines: ‘0’: Numerical result out of range\n"],
    ["split -l x in/f", "invalid number of lines: ‘x’\n"],
    ["split -b 1x in/f", "invalid number of bytes: ‘1x’\n"],
    [
      "split -b 99999999999999999999 in/f",
      "invalid number of bytes: ‘99999999999999999999’: Value too large for defined data type\n",
    ],
    ["split -n l/x in/f", "invalid number of chunks: ‘x’\n"],
    ["split -n 1/ in/f", "invalid number of chunks: ‘’\n"],
    ["split -n x/3 in/f", "invalid chunk number: ‘x’\n"],
    ["split -n 4/3 in/f", "invalid chunk number: ‘4’: Numerical result out of range\n"],
    ["split -a x in/f", "invalid suffix length: ‘x’\n"],
    ["split -l 10 -b 3 in/f", `cannot split in more than one way\n${TRY_HELP}`],
    ["split -b 3 -b 3 in/f", `cannot split in more than one way\n${TRY_HELP}`],
    [
      "split --additional-suffix=a/b in/f",
      `invalid suffix ‘a/b’, contains directory separator\n${TRY_HELP}`,
    ],
    [
      "split --numeric-suffixes=x in/f",
      `‘x’: invalid start value for numerical suffix\n${TRY_HELP}`,
    ],
    ["split --hex-suffixes=F in/f", `‘F’: invalid start value for hexadecimal suffix\n${TRY_HELP}`],
    [
      "split --numeric-suffixes=100 in/f",
      `numerical suffix start value is too large for the suffix length\n${TRY_HELP}`,
    ],
    ["split in/f x extra", `extra operand ‘extra’\n${TRY_HELP}`],
    ["split -a 1 -n 30 in/f", "the suffix length needs to be at least 2\n"],
    ["split nofile", "cannot open 'nofile' for reading: No such file or directory\n"],
    ["split in/secret", "cannot open 'in/secret' for reading: Permission denied\n"],
    ["split in/docs", "in/docs: Is a directory\n"],
    ["split in/f nodir/x", "nodir/xaa: No such file or directory\n"],
  ])("%s fails", (input, err) => {
    expect(run(input)).toMatchObject({ out: "", err: `split: ${err}`, status: 1 });
  });

  test("the files before the names ran out stay", () => {
    const result = run("split --numeric-suffixes=98 -l 10 in/s30");
    expect(result).toMatchObject({ err: "split: output file suffixes exhausted\n", status: 1 });
    expect(Object.keys(files(result.world))).toEqual(["x98", "x99"]);
  });

  test.each([
    ["split", { key: "terminal-input-not-simulated" }],
    ["split -b 1 in/umlauts", { key: "invalid-utf8-not-simulated" }],
    ["split -n 1/6 in/umlauts", { key: "invalid-utf8-not-simulated" }],
    ["split -n 99999 in/f", { key: "large-output-not-simulated" }],
    ["split -a 999 in/f", { key: "large-output-not-simulated" }],
    ["split --filter=cat in/f", { key: "option-not-simulated", option: "--filter" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(run(input).notice).toEqual(notice);
  });
});

describe("partSuffix", () => {
  const letters = { alphabet: "abcdefghijklmnopqrstuvwxyz", length: 2, widens: true, start: 0 };
  const digits = { alphabet: "0123456789", length: 2, widens: true, start: 0 };

  test.each([
    [letters, 0, "aa"],
    [letters, 649, "yz"],
    [letters, 650, "zaaa"],
    [letters, 654, "zaae"],
    [digits, 89, "89"],
    [digits, 90, "9000"],
    [{ ...digits, widens: false }, 99, "99"],
    [{ ...digits, widens: false }, 100, undefined],
  ])("%o at %i is %s", (settings, index, suffix) => {
    expect(partSuffix(settings, index)).toBe(suffix);
  });
});

import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { shuf } from "./shuf";
import { sort } from "./sort";
import { testShell } from "./test-shell";

const run = testShell([shuf, sort], {
  "/home/alice/docs/": {},
  "/home/alice/empty": "",
  "/home/alice/f": "b 2\na 10\nc 1\n",
});

describe("shuf", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    ["shuf nofile", "", "shuf: nofile: No such file or directory\n", 1],
    ["shuf docs", "", "shuf: read error: Is a directory\n", 1],
    ["shuf a b", "", "shuf: extra operand ‘b’\nTry 'shuf --help' for more information.\n", 1],
    [
      "shuf -e -i 1-2",
      "",
      "shuf: cannot combine -e and -i options\nTry 'shuf --help' for more information.\n",
      1,
    ],
    ["shuf -i 1-2 x", "", "shuf: extra operand ‘x’\nTry 'shuf --help' for more information.\n", 1],
    ["shuf -i 2-1", "", "", 0],
    ["shuf -i x", "", "shuf: invalid input range: ‘x’\n", 1],
    ["shuf -i 1", "", "shuf: invalid input range: ‘1’\n", 1],
    ["shuf -i 1-x", "", "shuf: invalid input range: ‘x’\n", 1],
    ["shuf -n x", "", "shuf: invalid line count: ‘x’\n", 1],
    ["shuf -n -1", "", "shuf: invalid line count: ‘-1’\n", 1],
    ["shuf -i 1-2 -i 1-3", "", "shuf: multiple -i options specified\n", 1],
    ["shuf -o a -o b", "", "shuf: multiple output files specified\n", 1],
    ["shuf -r -e", "", "shuf: no lines to repeat\n", 1],
    ["shuf -e", "", "", 0],
    ["shuf -r -n 0 -e", "", "", 0],
    ["shuf -r -n 2 empty", "", "shuf: no lines to repeat\n", 1],
    ["shuf -o nodir/x f", "", "shuf: nodir/x: No such file or directory\n", 1],
    ["shuf -n 0 nofile", "", "", 0],
    ["shuf -i 5-4", "", "", 0],
    ["shuf -i 6-4", "", "shuf: invalid input range: ‘6-4’\n", 1],
    ["shuf -n 1 -n 3 -i 1-1", "1\n", "", 0],
    ["shuf -i 5-5", "5\n", "", 0],
    ["shuf -i -5", "", "shuf: invalid input range: ‘’\n", 1],
    ["shuf -z -e a", "a\u0000", "", 0],
    ["shuf -i 1-5 | sort -n", "1\n2\n3\n4\n5\n", "", 0],
    ["shuf f | sort", "a 10\nb 2\nc 1\n", "", 0],
    ["shuf -rn 3 -e a", "a\na\na\n", "", 0],
    ["shuf -e a b c | sort", "a\nb\nc\n", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, echo, shuf], {
  "/home/alice/docs/": {},
  "/home/alice/a": "1\n2\n3\n",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

describe("shuf in the game", () => {
  test.each([
    ["shuf secret", "", "shuf: secret: Permission denied\n", 1],
    ["shuf -o out -e a; cat out", "a\n", "", 0],
    ["cat a | shuf -n 0", "", "", 0],
    ["shuf -n 3 -i 18446744073709551615-18446744073709551615", "18446744073709551615\n", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["shuf", { key: "terminal-input-not-simulated" }],
    ["shuf -r -e a", { key: "large-output-not-simulated" }],
    ["shuf -i 1-99999999", { key: "large-output-not-simulated" }],
    ["shuf --random-source=a a", { key: "option-not-simulated", option: "--random-source" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });

  test("writes every line once, in an order that the game time decides", () => {
    const { out } = more("shuf -i 1-50");
    const numbers = out.split("\n").filter(Boolean).map(Number);
    expect(numbers).not.toEqual(numbers.toSorted((a, b) => a - b));
    expect(numbers.toSorted((a, b) => a - b)).toEqual(
      Array.from({ length: 50 }, (_, index) => index + 1),
    );
    expect(more("shuf -i 1-50").out).toBe(out);
  });

  test("-n chooses some lines, also from a huge range; -r repeats lines", () => {
    expect(more("shuf -n 2 a").out).toMatch(/^[123]\n[123]\n$/u);
    expect(more("shuf -n 2 -i 1-9999999999").out).toMatch(/^\d+\n\d+\n$/u);
    expect(more("shuf -rn 40 -e x y").out).toMatch(/^(?:[xy]\n){40}$/u);
  });
});

import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { expand } from "./expand";
import { testShell } from "./test-shell";

const run = testShell([echo, expand], {
  "/home/alice/docs/": {},
  "/home/alice/f": "b 2\na 10\nc 1\n",
  "/home/alice/tabbed":
    "\tTabbed line of text that goes on for a while and is quite long, really.\n\tNext tabbed\nplain\n\n\ta\tb\n",
});

describe("expand", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    ["expand -t x f", "", "expand: tab size contains invalid character(s): ‘x’\n", 1],
    ["expand -t 0 f", "", "expand: tab size cannot be 0\n", 1],
    ["expand -t 4,2 f", "", "expand: tab sizes must be ascending\n", 1],
    ["expand -t /0 f", "b 2\na 10\nc 1\n", "", 0],
    ["expand -t 4/ f", "", "expand: '/' specifier not at start of number: ‘/’\n", 1],
    ["expand -t /4,5 f", "", "expand: '/' specifier only allowed with the last value\n", 1],
    ["expand -t 2,/4 f", "b 2\na 10\nc 1\n", "", 0],
    [
      "expand nofile docs f",
      "b 2\na 10\nc 1\n",
      "expand: nofile: No such file or directory\nexpand: docs: Is a directory\n",
      1,
    ],
    ["echo -e 'a\\tb\\tc\\td' | expand -t 2,10", "a b       c d\n", "", 0],
    ["echo -e 'a\\tb\\tc\\td' | expand -t 2,/5", "a b  c    d\n", "", 0],
    ["echo -e 'a\\tb\\tc\\td' | expand -t 2,+5", "a b    c    d\n", "", 0],
    ["echo -e 'a\\tb\\tc\\td' | expand -t /5", "a    b    c    d\n", "", 0],
    ["echo -e 'a\\tb\\tc\\td' | expand -t +5", "a    b    c    d\n", "", 0],
    ["echo -e 'a\\tb\\tc\\td' | expand -3", "a  b  c  d\n", "", 0],
    ["echo -e 'a\\tb\\tc\\td' | expand -3,7", "a  b   c d\n", "", 0],
    ["echo -e 'a\\tb\\tc\\td' | expand -t 3 -t 7", "a  b   c d\n", "", 0],
    ["echo -e '\\ta\\tb\\tc\\td' | expand -i", "        a\tb\tc\td\n", "", 0],
    ["echo -e ' \\t a\\tb\\tc\\td' | expand --initial -t4", "     a\tb\tc\td\n", "", 0],
    [
      "expand -t 99999999999999999999 f",
      "",
      "expand: tab stop is too large ‘99999999999999999999’\n",
      1,
    ],
    ["expand -t '' f", "b 2\na 10\nc 1\n", "", 0],
    ["expand -t '2 4' f", "b 2\na 10\nc 1\n", "", 0],
    ["expand -t /2,/3 f", "", "expand: '/' specifier only allowed with the last value\n", 1],
    ["expand -t 2,/3,4 f", "", "expand: '/' specifier only allowed with the last value\n", 1],
    ["expand -t +4,5 f", "", "expand: '+' specifier only allowed with the last value\n", 1],
    ["expand -t 1x f", "", "expand: tab size contains invalid character(s): ‘x’\n", 1],
    ["expand -t 1,/2,+3 f", "", "expand: '/' specifier is mutually exclusive with '+'\n", 1],
    ["expand -t 4,4 f", "", "expand: tab sizes must be ascending\n", 1],
    [
      "expand tabbed",
      "        Tabbed line of text that goes on for a while and is quite long, really.\n        Next tabbed\nplain\n\n        a       b\n",
      "",
      0,
    ],
    ["echo -e 'a\\bb\\tc' | expand", "a\bb       c\n", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, echo, expand], {
  "/home/alice/docs/": {},
  "/home/alice/a": "a\tb\n",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

describe("expand in the game", () => {
  test.each([
    ["cat a | expand -t 4 | cat", "a   b\n", "", 0],
    ["expand secret a", "a       b\n", "expand: secret: Permission denied\n", 1],
  ])("%s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["expand", { key: "terminal-input-not-simulated" }],
    ["expand -t 9999999 a", { key: "large-output-not-simulated" }],
    ["expand --help", { key: "option-not-simulated", option: "--help" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});

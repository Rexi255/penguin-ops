import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { cut } from "./cut";
import { echo } from "./echo";
import { testShell } from "./test-shell";

const run = testShell([cut, echo], {
  "/home/alice/docs/": {},
  "/home/alice/f": "b 2\na 10\nc 1\n",
  "/home/alice/pw": "root:x:0\nb::2\n:c:\n",
});

describe("cut", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    [
      "cut f",
      "",
      "cut: you must specify a list of bytes, characters, or fields\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -d ab -f1 f",
      "",
      "cut: the delimiter must be a single character\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -d a -b1 f",
      "",
      "cut: an input delimiter may be specified only when operating on fields\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -s -b1 f",
      "",
      "cut: suppressing non-delimited lines makes sense\n\tonly when operating on fields\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -f0 f",
      "",
      "cut: fields are numbered from 1\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -b0 f",
      "",
      "cut: byte/character positions are numbered from 1\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -f- f",
      "",
      "cut: invalid range with no endpoint: -\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -f2-1 f",
      "",
      "cut: invalid decreasing range\nTry 'cut --help' for more information.\n",
      1,
    ],
    ["cut -fx f", "", "cut: invalid field value ‘x’\nTry 'cut --help' for more information.\n", 1],
    [
      "cut -bx f",
      "",
      "cut: invalid byte/character position ‘x’\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -f '' f",
      "",
      "cut: fields are numbered from 1\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -b '' f",
      "",
      "cut: byte/character positions are numbered from 1\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -f1-x f",
      "",
      "cut: invalid field value ‘x’\nTry 'cut --help' for more information.\n",
      1,
    ],
    ["cut -f1-2-3 f", "", "cut: invalid field range\nTry 'cut --help' for more information.\n", 1],
    [
      "cut -b1-2-3 f",
      "",
      "cut: invalid byte or character range\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -f99999999999999999999 f",
      "",
      "cut: field number ‘99999999999999999999’ is too large\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -b99999999999999999999 f",
      "",
      "cut: byte/character offset ‘99999999999999999999’ is too large\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -b1 nofile docs f",
      "b\na\nc\n",
      "cut: nofile: No such file or directory\ncut: docs: Is a directory\n",
      1,
    ],
    [
      "cut -f1, f",
      "",
      "cut: fields are numbered from 1\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -d ' ' -f 1,,2 f",
      "",
      "cut: fields are numbered from 1\nTry 'cut --help' for more information.\n",
      1,
    ],
    ["cut -f1x f", "", "cut: invalid field value ‘x’\nTry 'cut --help' for more information.\n", 1],
    [
      "cut -f-0 f",
      "",
      "cut: invalid decreasing range\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -f0-2 f",
      "",
      "cut: fields are numbered from 1\nTry 'cut --help' for more information.\n",
      1,
    ],
    ["cut -b 1-2,3 --output-delimiter=: f", "b :2\na :1\nc :1\n", "", 0],
    ["cut -b 2,1 --complement f", "2\n10\n1\n", "", 0],
    ["cut -b1-2,2-3 --output-delimiter=: f", "b 2\na 1\nc 1\n", "", 0],
    ["cut -d ' ' --complement -f 1 f", "2\n10\n1\n", "", 0],
    ["cut -d: -f1,3 pw", "root:0\nb:2\n:\n", "", 0],
    ["cut -d: -f3,1 --output-delimiter=' - ' pw", "root - 0\nb - 2\n - \n", "", 0],
    ["cut -d: -s -f2- pw f", "x:0\n:2\nc:\n", "", 0],
    ["cut -d: -f5 pw f", "\n\n\nb 2\na 10\nc 1\n", "", 0],
    ["cut -c-2 pw", "ro\nb:\n:c\n", "", 0],
    ["cut -c 20- pw", "\n\n\n", "", 0],
    ["echo -n 'a:b' | cut -d: -f2", "b\n", "", 0],
    ["echo -n | cut -f1", "", "", 0],
    [
      "cut - < docs",
      "",
      "cut: you must specify a list of bytes, characters, or fields\nTry 'cut --help' for more information.\n",
      1,
    ],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, cut, echo], {
  "/home/alice/docs/": {},
  "/home/alice/umlauts": "äöü:x\n",
  "/home/alice/zero": "a:b\u0000c:d\u0000",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

describe("cut in the game", () => {
  test.each([
    ["cut -c1-2 umlauts", "ä\n", "", 0],
    ["cut -b 1,2,5-6 umlauts", "äü\n", "", 0],
    ["cut -d: -f2 umlauts", "x\n", "", 0],
    ["cut -z -d: -f1 zero", "a\u0000c\u0000", "", 0],
    ["cut -nb1 zero | cat", "a\n", "", 0],
    ["cut -c1 secret", "", "cut: secret: Permission denied\n", 1],
    ["cut -d '' -f2 zero", "c:d\n", "", 0],
    ["cut -d: -f1 --output-delimiter= zero --complement", "b\u0000c\u0000d\u0000\n", "", 0],
    ["echo 'a b' | cut -d ' ' -f 1-1,1-", "a b\n", "", 0],
    ["cut -c 1- --complement umlauts", "\n", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    [
      "cut -f1 -b1 umlauts",
      "",
      "cut: only one list may be specified\nTry 'cut --help' for more information.\n",
      1,
    ],
    [
      "cut -d ä -f1 umlauts",
      "",
      "cut: the delimiter must be a single character\nTry 'cut --help' for more information.\n",
      1,
    ],
  ])("@differential %s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["cut -f1", { key: "terminal-input-not-simulated" }],
    ["cut -c1 umlauts", { key: "invalid-utf8-not-simulated" }],
    ["cut --version", { key: "option-not-simulated", option: "--version" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});

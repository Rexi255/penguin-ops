import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { uniq } from "./uniq";
import { testShell } from "./test-shell";

const run = testShell([echo, uniq], {
  "/home/alice/docs/": {},
  "/home/alice/f": "b 2\na 10\nc 1\n",
  "/home/alice/u1": "a\nb\n",
});

describe("uniq", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    ["uniq nofile", "", "uniq: nofile: No such file or directory\n", 1],
    ["uniq a b c", "", "uniq: extra operand ‘c’\nTry 'uniq --help' for more information.\n", 1],
    ["uniq -f x f", "", "uniq: x: invalid number of fields to skip\n", 1],
    ["uniq -s x f", "", "uniq: x: invalid number of bytes to skip\n", 1],
    ["uniq -w x f", "", "uniq: x: invalid number of bytes to compare\n", 1],
    [
      "uniq -c -D f",
      "",
      "uniq: printing all duplicated lines and repeat counts is meaningless\nTry 'uniq --help' for more information.\n",
      1,
    ],
    [
      "uniq --group -c f",
      "",
      "uniq: --group is mutually exclusive with -c/-d/-D/-u\nTry 'uniq --help' for more information.\n",
      1,
    ],
    [
      "uniq --group=x f",
      "",
      "uniq: invalid argument ‘x’ for ‘--group’\nValid arguments are:\n  - ‘prepend’\n  - ‘append’\n  - ‘separate’\n  - ‘both’\nTry 'uniq --help' for more information.\n",
      1,
    ],
    [
      "uniq --all-repeated=x f",
      "",
      "uniq: invalid argument ‘x’ for ‘--all-repeated’\nValid arguments are:\n  - ‘none’\n  - ‘prepend’\n  - ‘separate’\nTry 'uniq --help' for more information.\n",
      1,
    ],
    ["uniq f nodir/x", "", "uniq: nodir/x: No such file or directory\n", 1],
    ["uniq -f -1 f", "", "uniq: -1: invalid number of fields to skip\n", 1],
    ["uniq f docs", "", "uniq: docs: Is a directory\n", 1],
    ["uniq -du u1", "", "", 0],
    ["echo -e 'a\\na\\nb\\nc\\nc' | uniq --group=both", "\na\na\n\nb\n\nc\nc\n\n", "", 0],
    ["echo -e 'a\\na\\nb\\nc\\nc' | uniq --group=append", "a\na\n\nb\n\nc\nc\n\n", "", 0],
    ["echo -e 'a\\na\\nb\\nc\\nc' | uniq --group=prepend", "\na\na\n\nb\n\nc\nc\n", "", 0],
    ["echo -e 'a\\na\\nb\\nc\\nc' | uniq --group", "a\na\n\nb\n\nc\nc\n", "", 0],
    ["echo -e 'a\\na\\nb\\nc\\nc' | uniq -D", "a\na\nc\nc\n", "", 0],
    ["echo -e 'a\\na\\nb\\nc\\nc' | uniq --all-repeated=prepend", "\na\na\n\nc\nc\n", "", 0],
    ["echo -e 'a\\na\\nb\\nc\\nc' | uniq --all-repeated=separate", "a\na\n\nc\nc\n", "", 0],
    ["echo -e 'a\\na\\nb\\nc\\nc' | uniq -Du", "a\nc\n", "", 0],
    ["echo -e 'a\\na\\na\\nb\\nc\\nc' | uniq -c", "      3 a\n      1 b\n      2 c\n", "", 0],
    ["echo -e 'a\\na\\na\\nb\\nc\\nc' | uniq -cd", "      3 a\n      2 c\n", "", 0],
    ["echo -e 'a\\na\\na\\nb\\nc\\nc' | uniq -cu", "      1 b\n", "", 0],
    ["echo -e 'a\\nA\\nb' | uniq -i", "a\nb\n", "", 0],
    ["echo -e '1 x\\n2 x\\n3  x\\n4 y' | uniq -f1", "1 x\n3  x\n4 y\n", "", 0],
    ["echo -e '1 x\\n2 x\\n3  x\\n4 y' | uniq -s2", "1 x\n3  x\n4 y\n", "", 0],
    ["echo -e 'abc\\nabd\\nacd' | uniq -w2", "abc\nacd\n", "", 0],
    ["echo -e 'abc\\nabd\\nacd' | uniq -w0", "abc\n", "", 0],
    ["echo -n | uniq --group=both", "", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, echo, uniq], {
  "/home/alice/docs/": {},
  "/home/alice/list": "a\na\nb\n",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
  "/home/alice/zero": "a\u0000a\u0000b",
  "/home/alice/umlauts": "äb\näc\nÄb\n",
});

describe("uniq in the game", () => {
  test.each([
    ["uniq list out; cat out", "a\nb\n", "", 0],
    ["uniq list list; cat list", "", "", 0],
    ["cat list | uniq - out; cat out", "a\nb\n", "", 0],
    ["uniq secret", "", "uniq: secret: Permission denied\n", 1],
    ["uniq list secret", "", "uniq: secret: Permission denied\n", 1],
    ["uniq -z zero", "a\u0000b\u0000", "", 0],
    ["cat list | uniq -c", "      2 a\n      1 b\n", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["uniq docs", "", "uniq: error reading 'docs': Is a directory\n", 1],
    ["uniq docs out", "", "uniq: error reading 'docs': Is a directory\n", 1],
    ["uniq -w1 umlauts", "äb\nÄb\n", "", 0],
    ["uniq -s1 umlauts", "äb\näc\nÄb\n", "", 0],
    ["uniq -iw1 umlauts", "äb\n", "", 0],
  ])("@differential %s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["uniq", { key: "terminal-input-not-simulated" }],
    ["uniq -1 list", { key: "option-not-simulated", option: "-1" }],
    ["uniq +1 list", { key: "option-not-simulated", option: "+1" }],
    ["uniq --help", { key: "option-not-simulated", option: "--help" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});

import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { join } from "./join";
import { testShell } from "./test-shell";

const run = testShell([echo, join], {
  "/home/alice/docs/": {},
  "/home/alice/j1": "a 1\nb 2\nc 3\n",
  "/home/alice/f": "b 2\na 10\nc 1\n",
  "/home/alice/j2": "a x\nc y\nd z\n",
  "/home/alice/ju": "c 3\na 1\nb 1\n",
  "/home/alice/empty": "",
  "/home/alice/pw": "root:x:0\nb::2\n:c:\n",
  "/home/alice/u1": "a\nb\n",
  "/home/alice/nn": "one",
});

describe("join", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    [
      "join j1",
      "",
      "join: missing operand after ‘j1’\nTry 'join --help' for more information.\n",
      1,
    ],
    ["join", "", "join: missing operand\nTry 'join --help' for more information.\n", 1],
    ["join j1 j2 f", "", "join: extra operand ‘f’\nTry 'join --help' for more information.\n", 1],
    ["join j1 j2", "a 1 x\nc 3 y\n", "", 0],
    ["join -a1 j1 j2", "a 1 x\nb 2\nc 3 y\n", "", 0],
    ["join -a 3 j1 j2", "", "join: invalid field number: ‘3’\n", 1],
    ["join -v x j1 j2", "", "join: invalid field number: ‘x’\n", 1],
    ["join -v2 j1 j2", "d z\n", "", 0],
    ["join -v1 -v2 j1 j2", "b 2\nd z\n", "", 0],
    ["join -1 0 j1 j2", "", "join: invalid field number: ‘0’\n", 1],
    ["join -1 x j1 j2", "", "join: invalid field number: ‘x’\n", 1],
    ["join -1 1 -1 2 j1 j2", "", "join: incompatible join fields 1, 2\n", 1],
    ["join -j x j1 j2", "", "join: invalid field number: ‘x’\n", 1],
    ["join -t ab j1 j2", "", "join: multi-character tab ‘ab’\n", 1],
    ["join -t a -t b j1 j2", "", "join: incompatible tabs\n", 1],
    ["join -o 1.1,2.x j1 j2", "", "join: invalid field number: ‘x’\n", 1],
    ["join -o 3.1 j1 j2", "", "join: invalid file number in field spec: ‘3.1’\n", 1],
    ["join -o x j1 j2", "", "join: invalid file number in field spec: ‘x’\n", 1],
    ["join -o 1.0 j1 j2", "", "join: invalid field number: ‘0’\n", 1],
    ["join -o 1x j1 j2", "", "join: invalid field specifier: ‘1x’\n", 1],
    ["join -o 0x j1 j2", "", "join: invalid field specifier: ‘0x’\n", 1],
    ["join -o 0,1.2,2.2,2.3 -e - -a1 -a2 j1 j2", "a 1 x -\nb 2 - -\nc 3 y -\nd - z -\n", "", 0],
    ["join -o auto -e - -a1 -a2 j1 j2", "a 1 x\nb 2 -\nc 3 y\nd - z\n", "", 0],
    [
      "join ju j2",
      "c 3 y\n",
      "join: ju:2: is not sorted: a 1\njoin: input is not in sorted order\n",
      1,
    ],
    ["join --check-order ju j2", "", "join: ju:2: is not sorted: a 1\n", 1],
    ["join --nocheck-order ju j2", "c 3 y\n", "", 0],
    ["join - -", "", "join: both files cannot be standard input\n", 1],
    ["join nofile j2", "", "join: nofile: No such file or directory\n", 1],
    ["join nofile nofile2", "", "join: nofile: No such file or directory\n", 1],
    ["join j1 docs", "", "join: read error: Is a directory\n", 1],
    [
      "join -v 1 ju j1",
      "a 1\nb 1\n",
      "join: ju:2: is not sorted: a 1\njoin: input is not in sorted order\n",
      1,
    ],
    ["join -e a -e b j1 j2", "", "join: conflicting empty-field replacement strings\n", 1],
    ["join -1 1 -j 2 j1 j2", "", "join: incompatible join fields 1, 2\n", 1],
    ["join --header ju j2", "c 3 x\n", "", 0],
    ["join -t '' j1 j1", "a 1\nb 2\nc 3\n", "", 0],
    ["join -1 1 -2 2 j1 j2", "", "", 0],
    ["join j1 empty -a1", "a 1\nb 2\nc 3\n", "", 0],
    ["join empty j1", "", "", 0],
    ["join -i j1 j2", "a 1 x\nc 3 y\n", "", 0],
    ["echo -e 'a 1 \\nb  2' | join - j1", "a 1  1\nb 2 2\n", "", 0],
    ["echo -e '  a 1 \\nb  2' | join - j1 -a1 -a2", "a 1  1\nb 2 2\nc 3\n", "", 0],
    ["echo -e 'a 1\\na 2\\nb 3' | join - j1", "a 1 1\na 2 1\nb 3 2\n", "", 0],
    [
      "echo -e 'a:1\\nb::3' | join -t: - pw -a1",
      "a:1\nb::3\n",
      "join: pw:2: is not sorted: b::2\njoin: input is not in sorted order\n",
      1,
    ],
    [
      "echo -e 'a\\nc\\nb' | join - j1",
      "a 1\nc 3\n",
      "join: -:3: is not sorted: b\njoin: input is not in sorted order\n",
      1,
    ],
    [
      "echo -e 'a\\nc\\nb' | join - u1",
      "a\n",
      "join: -:3: is not sorted: b\njoin: input is not in sorted order\n",
      1,
    ],
    [
      "echo -e 'a\\nc\\nb' | join u1 -",
      "a\n",
      "join: -:3: is not sorted: b\njoin: input is not in sorted order\n",
      1,
    ],
    [
      "echo -e 'a\\nc\\nb' | join - nn",
      "",
      "join: -:3: is not sorted: b\njoin: input is not in sorted order\n",
      1,
    ],
    [
      "echo -e 'a' | join - ju",
      "",
      "join: ju:2: is not sorted: a 1\njoin: input is not in sorted order\n",
      1,
    ],
    ["echo -e 'c' | join - ju", "c 3\n", "", 0],
    ["echo -e 'c' | join -a2 - ju", "c 3\na 1\nb 1\n", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, echo, join], {
  "/home/alice/docs/": {},
  "/home/alice/a": "Alice 1\nbob 2\n",
  "/home/alice/b": "alice x\nBob y\n",
  "/home/alice/c": "1:a:b\n2::d\n",
  "/home/alice/zero": "a 1\u0000",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

describe("join in the game", () => {
  test.each([
    ["join -i a b", "Alice 1 x\nbob 2 y\n", "", 0],
    ["join -t: -o 1.2,0 -e none c c", "a:1\nnone:2\n", "", 0],
    ["join -t: -o 1.2 -o 2.3 c c", "a:b\n:d\n", "", 0],
    ["cat a | join - a | cat", "Alice 1 1\nbob 2 2\n", "", 0],
    ["join -z zero zero", "a 1 1\u0000", "", 0],
    ["join a secret", "", "join: secret: Permission denied\n", 1],
    ["join -t '\\0' a a", "Alice 1\nbob 2\n", "", 0],
    ["join --header -a1 a b", "Alice 1 x\nbob 2\n", "", 0],
  ])("@differential %s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["join a -", { key: "terminal-input-not-simulated" }],
    ["join --help", { key: "option-not-simulated", option: "--help" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});

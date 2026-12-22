import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { nl } from "./nl";
import { testShell } from "./test-shell";

const run = testShell([echo, nl], {
  "/home/alice/docs/": {},
  "/home/alice/f": "b 2\na 10\nc 1\n",
  "/home/alice/nn": "one",
});

describe("nl", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    [
      "echo -e 'a\\n\\nb\\n\\\\:\\\\:\\\\:\\nh\\n\\\\:\\\\:\\nb1\\nb2\\n\\\\:\\nf\\n\\\\:\\\\:\\nb3' | nl",
      "     1\ta\n       \n     2\tb\n\n       h\n\n     1\tb1\n     2\tb2\n\n       f\n\n     1\tb3\n",
      "",
      0,
    ],
    [
      "echo -e 'a\\n\\nb\\n\\\\:\\\\:\\\\:\\nh\\n\\\\:\\\\:\\nb1\\nb2\\n\\\\:\\nf\\n\\\\:\\\\:\\nb3' | nl -p -ha -ft",
      "     1\ta\n       \n     2\tb\n\n     3\th\n\n     4\tb1\n     5\tb2\n\n     6\tf\n\n     7\tb3\n",
      "",
      0,
    ],
    [
      "nl -b x f",
      "",
      "nl: invalid body numbering style: ‘x’\nTry 'nl --help' for more information.\n",
      1,
    ],
    ["nl -b px f", "       b 2\n       a 10\n       c 1\n", "", 0],
    [
      "nl -h x -n zz f",
      "",
      "nl: invalid header numbering style: ‘x’\nnl: invalid line numbering format: ‘zz’\nTry 'nl --help' for more information.\n",
      1,
    ],
    [
      "nl -w 0 f",
      "",
      "nl: invalid line number field width: ‘0’: Numerical result out of range\n",
      1,
    ],
    ["nl -w x f", "", "nl: invalid line number field width: ‘x’\n", 1],
    ["nl -i x f", "", "nl: invalid line number increment: ‘x’\n", 1],
    ["nl -v x f", "", "nl: invalid starting line number: ‘x’\n", 1],
    ["nl -l x f", "", "nl: invalid line number of blank lines: ‘x’\n", 1],
    [
      "nl -n x f",
      "",
      "nl: invalid line numbering format: ‘x’\nTry 'nl --help' for more information.\n",
      1,
    ],
    [
      "nl nofile f",
      "     1\tb 2\n     2\ta 10\n     3\tc 1\n",
      "nl: nofile: No such file or directory\n",
      1,
    ],
    ["nl docs f", "     1\tb 2\n     2\ta 10\n     3\tc 1\n", "nl: docs: Is a directory\n", 1],
    ["nl -nln f", "1     \tb 2\n2     \ta 10\n3     \tc 1\n", "", 0],
    ["nl -nrz -v -5 f", "-00005\tb 2\n-00004\ta 10\n-00003\tc 1\n", "", 0],
    ["nl -s : -w2 f", " 1:b 2\n 2:a 10\n 3:c 1\n", "", 0],
    ["nl -b 'p^[ab]' f", "     1\tb 2\n     2\ta 10\n       c 1\n", "", 0],
    ["nl -d x f", "     1\tb 2\n     2\ta 10\n     3\tc 1\n", "", 0],
    ["nl -d xy f", "     1\tb 2\n     2\ta 10\n     3\tc 1\n", "", 0],
    ["echo -e 'xyxyxy\\na\\nxyxy\\nb' | nl -d xy -ha", "\n     1\ta\n\n     1\tb\n", "", 0],
    ["echo -e 'x:\\na' | nl -d x -fa", "\n     1\ta\n", "", 0],
    [
      "echo -e 'a\\n\\n\\n\\n\\nb' | nl -ba -l 2",
      "     1\ta\n       \n     2\t\n       \n     3\t\n     4\tb\n",
      "",
      0,
    ],
    ["nl -d '' f", "     1\tb 2\n     2\ta 10\n     3\tc 1\n", "", 0],
    ["nl nn", "     1\tone\n", "", 0],
    ["nl nn f", "     1\tone\n     2\tb 2\n     3\ta 10\n     4\tc 1\n", "", 0],
    ["nl -w 1 -v 99 f", "99\tb 2\n100\ta 10\n101\tc 1\n", "", 0],
    ["nl -v -2 f", "    -2\tb 2\n    -1\ta 10\n     0\tc 1\n", "", 0],
    ["nl -v 10 -i 10 f", "    10\tb 2\n    20\ta 10\n    30\tc 1\n", "", 0],
    ["nl -bn f", "       b 2\n       a 10\n       c 1\n", "", 0],
    [
      "nl -v 99999999999999999999 f",
      "",
      "nl: invalid starting line number: ‘99999999999999999999’: Value too large for defined data type\n",
      1,
    ],
    [
      "nl -w 99999999999 f",
      "",
      "nl: invalid line number field width: ‘99999999999’: Value too large for defined data type\n",
      1,
    ],
    ["nl -i 0 f", "     1\tb 2\n     1\ta 10\n     1\tc 1\n", "", 0],
    [
      "nl -l 0 f",
      "",
      "nl: invalid line number of blank lines: ‘0’: Numerical result out of range\n",
      1,
    ],
    ["nl -s '' f", "     1b 2\n     2a 10\n     3c 1\n", "", 0],
    ["nl -i -1 f", "     1\tb 2\n     0\ta 10\n    -1\tc 1\n", "", 0],
    ["nl -v- f", "", "nl: invalid starting line number: ‘-’\n", 1],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, echo, nl], {
  "/home/alice/docs/": {},
  "/home/alice/a": "one\ntwo\n",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

describe("nl in the game", () => {
  test.each([
    ["cat a | nl -s '. ' -w 1", "1. one\n2. two\n", "", 0],
    ["nl -s ä a -b 'ptwo'", "        one\n     1ätwo\n", "", 0],
    ["nl secret a", "     1\tone\n     2\ttwo\n", "nl: secret: Permission denied\n", 1],
    ["nl -b 'p[' a", "", "nl: Unmatched [, [^, [:, [., or [=\n", 1],
    ["nl -v x a", "", "nl: invalid starting line number: ‘x’\n", 1],
  ])("@differential %s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["nl", { key: "terminal-input-not-simulated" }],
    ["nl -w 2000000 a", { key: "large-output-not-simulated" }],
    ["nl --help", { key: "option-not-simulated", option: "--help" }],
    ["nl -b 'p\\(a\\{9999\\}\\)\\{9999\\}' a", { key: "complex-pattern-not-simulated" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});

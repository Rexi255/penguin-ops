import { expect, test } from "vitest";

import { testShell, testWorld } from "./files-testing";
import { readlink } from "./readlink";

const run = testShell(testWorld({ "/home/alice/docs/a.txt": "a" }), [readlink]);

test.each([
  ["readlink -f docs/a.txt", "/home/alice/docs/a.txt\n", "", 0],
  ["readlink -f docs/new", "/home/alice/docs/new\n", "", 0],
  ["readlink -e docs/new", "", "", 1],
  ["readlink -m a/b", "/home/alice/a/b\n", "", 0],
  ["readlink -n -f docs", "/home/alice/docs", "", 0],
  ["readlink -zf docs", "/home/alice/docs\0", "", 0],
  ["readlink docs/a.txt", "", "", 1],
  ["readlink -v docs/a.txt", "", "readlink: docs/a.txt: Invalid argument\n", 1],
  ["readlink -v nope", "", "readlink: nope: No such file or directory\n", 1],
  ["readlink -v -q nope", "", "", 1],
  ["readlink -v -s nope", "", "", 1],
  ["readlink -ve nope", "", "readlink: nope: No such file or directory\n", 1],
  ["readlink", "", "readlink: missing operand\nTry 'readlink --help' for more information.\n", 1],
  [
    "readlink -nf docs .",
    "/home/alice/docs\n/home/alice\n",
    "readlink: ignoring --no-newline with multiple arguments\n",
    0,
  ],
])("%s", (input, out, err, status) => {
  expect(run(input)).toMatchObject({ out, err, status });
});

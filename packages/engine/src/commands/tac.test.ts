import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { tac } from "./tac";
import { testShell } from "./test-shell";

const run = testShell([echo, tac], {
  "/home/alice/docs/": {},
  "/home/alice/f": "b 2\na 10\nc 1\n",
  "/home/alice/nn": "one",
  "/home/alice/empty": "",
});

describe("tac", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    [
      "tac nofile f",
      "c 1\na 10\nb 2\n",
      "tac: failed to open 'nofile' for reading: No such file or directory\n",
      1,
    ],
    ["tac docs", "", "tac: docs: read error: Is a directory\n", 1],
    ["tac nn f", "onec 1\na 10\nb 2\n", "", 0],
    ["tac -s x f", "b 2\na 10\nc 1\n", "", 0],
    ["echo -n axbxc | tac -s x", "cbxax", "", 0],
    ["echo -n axbxc | tac -b -s x", "xcxba", "", 0],
    ["tac -s '' f", "b 2\na 10\nc 1\n", "", 0],
    ["echo -e -n 'a\\nb' | tac", "ba\n", "", 0],
    ["tac - < docs", "", "tac: 'standard input': read error: Is a directory\n", 1],
    ["echo -e 'a\\nb' | tac -b", "\n\nba", "", 0],
    ["echo -n aXXXb | tac -s XX", "baXXX", "", 0],
    ["echo -e '1\\n2' | tac - f", "2\n1\nc 1\na 10\nb 2\n", "", 0],
    ["tac empty", "", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, echo, tac], {
  "/home/alice/docs/": {},
  "/home/alice/a": "1\n2\n",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

describe("tac in the game", () => {
  test.each([
    ["cat a | tac | cat", "2\n1\n", "", 0],
    ["tac secret a", "2\n1\n", "tac: failed to open 'secret' for reading: Permission denied\n", 1],
  ])("%s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["tac", { key: "terminal-input-not-simulated" }],
    ["tac -r -s x a", { key: "option-not-simulated", option: "-r" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});

import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { tee } from "./tee";
import { testShell } from "./test-shell";

const run = testShell([echo, tee], {
  "/home/alice/docs/": {},
});

describe("tee", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    [
      "echo hi | tee docs nodir/x",
      "hi\n",
      "tee: docs: Is a directory\ntee: nodir/x: No such file or directory\n",
      1,
    ],
    ["tee < docs", "", "tee: read error: Is a directory\n", 1],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, echo, tee], {
  "/home/alice/docs/": {},
  "/home/alice/log": "old\n",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

describe("tee in the game", () => {
  test.each([
    ["echo new | tee log; cat log", "new\nnew\n", "", 0],
    ["echo new | tee -a log; cat log", "new\nold\nnew\n", "", 0],
    ["echo x | tee a b > c; cat a b", "x\nx\n", "", 0],
    ["echo x | tee a b | cat; cat a b", "x\nx\nx\n", "", 0],
    ["echo x | tee secret a; cat a", "x\nx\n", "tee: secret: Permission denied\n", 0],
    ["echo x | tee secret", "x\n", "tee: secret: Permission denied\n", 1],
    ["echo x | tee", "x\n", "", 0],
    ["echo x | tee -; cat < -", "x\nx\n", "", 0],
    ["tee log < docs", "", "tee: read error: Is a directory\n", 1],
  ])("%s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["tee log", { key: "terminal-input-not-simulated" }],
    ["echo x | tee -i log", { key: "option-not-simulated", option: "-i" }],
    ["echo x | tee -p log", { key: "option-not-simulated", option: "-p" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});

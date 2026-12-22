import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { rev } from "./rev";
import { testShell } from "./test-shell";

const run = testShell([cat, echo, rev], {
  "/home/alice/docs/": {},
  "/home/alice/a": "abc\nx y\n\nGrüße",
  "/home/alice/zero": "ab\u0000cd\u0000",
  "/home/alice/empty": "",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

describe("rev", () => {
  test.each([
    ["rev a", "cba\ny x\n\neßürG", "", 0],
    ["cat a | rev | rev", "abc\nx y\n\nGrüße", "", 0],
    ["echo a.b.c | rev", "c.b.a\n", "", 0],
    ["rev empty", "", "", 0],
    ["rev -0 zero", "ba\u0000dc\u0000", "", 0],
    [
      "rev nofile a",
      "cba\ny x\n\neßürG",
      "rev: cannot open nofile: No such file or directory\n",
      1,
    ],
    ["rev secret", "", "rev: cannot open secret: Permission denied\n", 1],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["rev docs", "rev: docs: Is a directory\n"],
    ["rev -", "rev: cannot open -: No such file or directory\n"],
    ["rev -x a", "rev: invalid option -- 'x'\nTry 'rev --help' for more information.\n"],
  ])("@differential %s", (input, err) => {
    expect(run(input)).toMatchObject({ out: "", err, status: 1 });
  });

  test.each([
    ["rev", { key: "terminal-input-not-simulated" }],
    ["rev --help", { key: "option-not-simulated", option: "--help" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(run(input).notice).toEqual(notice);
  });
});

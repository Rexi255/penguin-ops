import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { comm } from "./comm";
import { echo } from "./echo";
import { testShell } from "./test-shell";

const run = testShell([comm, echo], {
  "/home/alice/docs/": {},
  "/home/alice/f": "b 2\na 10\nc 1\n",
  "/home/alice/u1": "a\nb\n",
  "/home/alice/un": "x\nb\na\n",
  "/home/alice/j1": "a 1\nb 2\nc 3\n",
  "/home/alice/j2": "a x\nc y\nd z\n",
  "/home/alice/empty": "",
  "/home/alice/nn": "one",
});

describe("comm", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    ["comm f", "", "comm: missing operand after ‘f’\nTry 'comm --help' for more information.\n", 1],
    ["comm", "", "comm: missing operand\nTry 'comm --help' for more information.\n", 1],
    ["comm u1 un f", "", "comm: extra operand ‘f’\nTry 'comm --help' for more information.\n", 1],
    [
      "comm u1 un",
      "a\nb\n\tx\n\tb\n\ta\n",
      "comm: file 2 is not in sorted order\ncomm: input is not in sorted order\n",
      1,
    ],
    [
      "comm un u1",
      "\ta\n\tb\nx\nb\na\n",
      "comm: file 1 is not in sorted order\ncomm: input is not in sorted order\n",
      1,
    ],
    ["comm un un", "\t\tx\n\t\tb\n\t\ta\n", "", 0],
    ["comm --check-order u1 un", "a\nb\n\tx\n", "comm: file 2 is not in sorted order\n", 1],
    ["comm --check-order un un", "\t\tx\n", "comm: file 1 is not in sorted order\n", 1],
    ["comm --nocheck-order u1 un", "a\nb\n\tx\n\tb\n\ta\n", "", 0],
    ["comm --total u1 u1", "\t\ta\n\t\tb\n0\t0\t2\ttotal\n", "", 0],
    ["comm -12 u1 u1", "a\nb\n", "", 0],
    ["comm -23 j1 j2", "a 1\nb 2\nc 3\n", "", 0],
    ["comm --output-delimiter=: j1 j2", "a 1\n:a x\nb 2\nc 3\n:c y\n:d z\n", "", 0],
    [
      "comm --output-delimiter=a --output-delimiter=b j1 j2",
      "",
      "comm: multiple output delimiters specified\n",
      1,
    ],
    ["comm nofile j2", "", "comm: nofile: No such file or directory\n", 1],
    ["comm docs j2", "", "comm: docs: Is a directory\n", 1],
    ["comm -3 --total j1 j2", "a 1\n\ta x\nb 2\nc 3\n\tc y\n\td z\n3\t3\t0\ttotal\n", "", 0],
    ["comm --output-delimiter= j1 j2", "a 1\n\u0000a x\nb 2\nc 3\n\u0000c y\n\u0000d z\n", "", 0],
    ["comm j1 empty", "a 1\nb 2\nc 3\n", "", 0],
    ["comm nn u1", "\ta\n\tb\none\n", "", 0],
    [
      "echo -e 'a\\nc\\nb' | comm - u1",
      "\t\ta\n\tb\nc\nb\n",
      "comm: file 1 is not in sorted order\ncomm: input is not in sorted order\n",
      1,
    ],
    [
      "echo -e 'a\\nb\\nc\\nb' | comm - u1",
      "\t\ta\n\t\tb\nc\nb\n",
      "comm: file 1 is not in sorted order\ncomm: input is not in sorted order\n",
      1,
    ],
    [
      "echo -e 'a\\nb\\nc\\nb\\na' | comm - u1",
      "\t\ta\n\t\tb\nc\nb\na\n",
      "comm: file 1 is not in sorted order\ncomm: input is not in sorted order\n",
      1,
    ],
    [
      "echo -e 'a\\nb\\nd\\nc' | comm - u1",
      "\t\ta\n\t\tb\nd\nc\n",
      "comm: file 1 is not in sorted order\ncomm: input is not in sorted order\n",
      1,
    ],
    [
      "echo -e 'c\\nb' | comm - empty",
      "c\nb\n",
      "comm: file 1 is not in sorted order\ncomm: input is not in sorted order\n",
      1,
    ],
    [
      "echo -e 'c\\nb' | comm empty -",
      "\tc\n\tb\n",
      "comm: file 2 is not in sorted order\ncomm: input is not in sorted order\n",
      1,
    ],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, comm, echo], {
  "/home/alice/docs/": {},
  "/home/alice/a": "a\nb\n",
  "/home/alice/zero": "a\u0000b\u0000",
  "/home/alice/upper": "a\nB\nc\n",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

describe("comm in the game", () => {
  test.each([
    ["cat a | comm -13 - upper", "B\nc\n", "", 0],
    ["comm -z --total zero zero", "\t\ta\u0000\t\tb\u00000\t0\t2\ttotal\u0000", "", 0],
    ["comm a secret", "", "comm: secret: Permission denied\n", 1],
    ["comm upper upper --check-order -3", "", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["comm a -", { key: "terminal-input-not-simulated" }],
    ["comm --version", { key: "option-not-simulated", option: "--version" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});

import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { paste } from "./paste";
import { testShell } from "./test-shell";

const run = testShell([echo, paste], {
  "/home/alice/docs/": {},
  "/home/alice/f": "b 2\na 10\nc 1\n",
  "/home/alice/empty": "",
  "/home/alice/un": "x\nb\na\n",
  "/home/alice/nn": "one",
});

describe("paste", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    ["paste nofile f", "", "paste: nofile: No such file or directory\n", 1],
    ["paste -s nofile f", "b 2\ta 10\tc 1\n", "paste: nofile: No such file or directory\n", 1],
    ["paste docs f", "\tb 2\n\ta 10\n\tc 1\n", "paste: docs: Is a directory\n", 1],
    ["paste -s docs f", "\nb 2\ta 10\tc 1\n", "paste: docs: Is a directory\n", 1],
    ["paste -d 'a\\' f f", "", "paste: delimiter list ends with an unescaped backslash: a\\\n", 1],
    ["paste -d '\\0' f f", "b 2b 2\na 10a 10\nc 1c 1\n", "", 0],
    ["paste -d '' f f", "b 2b 2\na 10a 10\nc 1c 1\n", "", 0],
    ["paste -s empty f", "\nb 2\ta 10\tc 1\n", "", 0],
    ["paste -d ab f un f", "b 2axbb 2\na 10abba 10\nc 1aabc 1\n", "", 0],
    ["paste nn f", "one\tb 2\n\ta 10\n\tc 1\n", "", 0],
    ["paste -s nn f", "one\nb 2\ta 10\tc 1\n", "", 0],
    ["paste empty empty", "", "", 0],
    ["echo -e '1\\n2\\n3\\n4\\n5' | paste - -", "1\t2\n3\t4\n5\t\n", "", 0],
    ["echo -e '1\\n2\\n3\\n4\\n5' | paste -s - -", "1\t2\t3\t4\t5\n\n", "", 0],
    ["echo -e '1\\n2\\n3\\n4\\n5' | paste -sd, -", "1,2,3,4,5\n", "", 0],
    ["echo -e '1\\n2\\n3\\n4\\n5' | paste -sd ',\\n'", "1,2\n3,4\n5\n", "", 0],
    ["echo -e '1\\n2\\n3\\n4\\n5' | paste - f -", "1\tb 2\t2\n3\ta 10\t4\n5\tc 1\t\n", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, echo, paste], {
  "/home/alice/docs/": {},
  "/home/alice/a": "1\n2\n",
  "/home/alice/b": "x\n",
  "/home/alice/zero": "a\u0000b\u0000",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

describe("paste in the game", () => {
  test.each([
    ["paste a b | cat", "1\tx\n2\t\n", "", 0],
    ["paste -d '\\t\\\\x' a a a a", "1\t1\\1x1\n2\t2\\2x2\n", "", 0],
    ["paste -d '\\n' a b", "1\nx\n2\n\n", "", 0],
    ["paste -d 'ä' a b", "1äx\n2ä\n", "", 0],
    ["paste -zsd, zero", "a,b\u0000", "", 0],
    ["paste a secret", "", "paste: secret: Permission denied\n", 1],
  ])("%s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["paste", { key: "terminal-input-not-simulated" }],
    ["paste a -", { key: "terminal-input-not-simulated" }],
    ["paste --help", { key: "option-not-simulated", option: "--help" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});

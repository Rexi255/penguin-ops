import { expect, test } from "vitest";

import { dirname } from "./dirname";
import { testShell, testWorld } from "./files-testing";

const run = testShell(testWorld({}), [dirname]);

test.each([
  ["dirname /etc/ssh/sshd_config", "/etc/ssh\n"],
  ["dirname /etc", "/\n"],
  ["dirname /", "/\n"],
  ["dirname notes.txt", ".\n"],
  ["dirname a/b/", "a\n"],
  ["dirname a//b", "a\n"],
  ["dirname a/b /c/d", "a\n/c\n"],
  ["dirname -z a/b", "a\0"],
  ["dirname ''", ".\n"],
])("%s", (input, out) => {
  expect(run(input)).toMatchObject({ out, err: "", status: 0 });
});

test("needs an operand", () => {
  expect(run("dirname")).toMatchObject({
    err: "dirname: missing operand\nTry 'dirname --help' for more information.\n",
    status: 1,
  });
});

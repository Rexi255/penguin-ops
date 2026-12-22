import { expect, test } from "vitest";

import { basename } from "./basename";
import { testShell, testWorld } from "./files-testing";

const run = testShell(testWorld({}), [basename]);

test.each([
  ["basename /etc/hosts", "hosts\n"],
  ["basename docs/", "docs\n"],
  ["basename /", "/\n"],
  ["basename //", "/\n"],
  ["basename ''", "\n"],
  ["basename notes.txt .txt", "notes\n"],
  ["basename .txt .txt", ".txt\n"],
  ["basename notes.txt .md", "notes.txt\n"],
  ["basename -a a/b c/d", "b\nd\n"],
  ["basename -s .txt a/b.txt c.txt", "b\nc\n"],
  ["basename --suffix=.txt a/b.txt", "b\n"],
  ["basename -az a/b c/d", "b\0d\0"],
  ["basename a/b -z", "b\n"],
])("%s", (input, out) => {
  expect(run(input)).toMatchObject({ out, err: "", status: 0 });
});

test.each([
  ["basename", "missing operand"],
  ["basename a b c", "extra operand ‘c’"],
])("%s fails", (input, message) => {
  const err = `basename: ${message}\nTry 'basename --help' for more information.\n`;
  expect(run(input)).toMatchObject({ out: "", err, status: 1 });
});

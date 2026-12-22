import { expect, test } from "vitest";

import { compileFnmatch } from "./find-fnmatch";

test.each([
  ["*.txt", "a.txt", true],
  ["*.txt", ".txt", true],
  ["*.txt", "a.txt.bak", false],
  ["a*b*c", "a--b-b--c", true],
  ["a*b*c", "a--b-b--", false],
  ["*", "", true],
  ["?", "ä", true],
  ["?", "", false],
  ["*/docs/*", "./docs/a/b", true],
  ["[abc]", "b", true],
  ["[!abc]", "b", false],
  ["[^a-c]", "d", true],
  ["[a-c]x", "bx", true],
  ["[]a]", "]", true],
  ["[a-]", "-", true],
  ["[[:digit:]x]", "7", true],
  ["[[:upper:]]", "a", false],
  ["[[:nope:]]", "a", false],
  ["[\\]]", "]", true],
  ["[a", "[a", true],
  ["\\*", "*", true],
  ["\\*", "a", false],
  ["a\\", "a", false],
  ["a\\", "a\\", false],
  ["A*", "abc", false],
])("%s on %j: %s", (pattern, text, expected) => {
  expect(compileFnmatch(pattern)(text)).toBe(expected);
});

test("ignores case if asked to", () => {
  expect(compileFnmatch("READ*[A-Z]", true)("readme")).toBe(true);
});

import { describe, expect, test } from "vitest";

import type { PatternChar } from "./glob";
import { changeCase, removeMatch, replaceMatches, slice } from "./parameter-operations";

/** Text as a pattern whose characters are all unquoted. */
function pattern(text: string): readonly PatternChar[] {
  return Array.from(text, (c) => ({ c, quoted: false }));
}

const steps = () => ({ remaining: 10_000 });

describe("removeMatch", () => {
  test.each([
    ["a.b.c", "*.", "start", false, "b.c"],
    ["a.b.c", "*.", "start", true, "c"],
    ["a.b.c", ".*", "end", false, "a.b"],
    ["a.b.c", ".*", "end", true, "a"],
    ["abc", "x", "start", true, "abc"],
    ["abc", "x", "end", true, "abc"],
    ["abc", "[a-b][!c]", "start", true, "c"],
    ["ab1", "[[:digit:]]", "end", false, "ab"],
    ["🐧x", "?", "start", false, "x"],
    ["abc", "", "end", true, "abc"],
  ] as const)("%s without %s at the %s (longest: %s)", (value, glob, side, longest, result) => {
    expect(removeMatch(value, pattern(glob), side, longest, steps())).toBe(result);
  });
});

describe("replaceMatches", () => {
  test.each([
    ["aXbX", "X", "-", "first", "a-bX"],
    ["aXbX", "X", "-", "all", "a-b-"],
    ["aXbX", "a", "-", "start", "-XbX"],
    ["aXbX", "X", "-", "start", "aXbX"],
    ["aXbX", "X", "-", "end", "aXb-"],
    ["aXbX", "a", "-", "end", "aXbX"],
    ["abc", "", "-", "all", "abc"],
    ["abc", "", "-", "start", "-abc"],
    ["abc", "", "-", "end", "abc-"],
    ["", "*", "x", "all", "x"],
    ["ab", "?", "<&>", "all", "<a><b>"],
    ["ab", "a", "\\&\\", "first", "&\\b"],
  ] as const)("%s: %s by %s (%s)", (value, glob, replacement, scope, result) => {
    const changed = replaceMatches(
      value,
      pattern(glob),
      pattern(replacement),
      scope,
      steps(),
      1000,
    );
    expect(changed).toBe(result);
  });

  test("a quoted & is an ordinary character", () => {
    const quoted = [{ c: "&", quoted: true }];
    expect(replaceMatches("ab", pattern("a"), quoted, "all", steps(), 1000)).toBe("&b");
  });

  test("gives no result that is too long", () => {
    const long = pattern("x".repeat(20));
    expect(replaceMatches("abc", pattern("?"), long, "all", steps(), 50)).toBeUndefined();
  });
});

describe("slice", () => {
  const items = ["a", "b", "c"];

  test.each([
    [1n, undefined, ["b", "c"]],
    [-1n, undefined, ["c"]],
    [-4n, undefined, []],
    [3n, undefined, []],
    [4n, undefined, []],
    [0n, 9n, ["a", "b", "c"]],
    [0n, -1n, ["a", "b"]],
    [2n, -2n, "negative"],
  ] as const)("from %s, length %s", (offset, length, result) => {
    expect(slice(items, offset, length)).toEqual(result);
  });
});

describe("changeCase", () => {
  test("changes the first or all characters that match", () => {
    expect(changeCase("abab", undefined, "upper", false, steps())).toBe("Abab");
    expect(changeCase("abab", pattern("b"), "upper", false, steps())).toBe("abab");
    expect(changeCase("abab", pattern("b"), "upper", true, steps())).toBe("aBaB");
    expect(changeCase("ÄB", pattern(""), "lower", true, steps())).toBe("äb");
  });

  test("ß has no single upper-case letter", () => {
    expect(changeCase("ß", undefined, "upper", true, steps())).toBe("ß");
  });
});

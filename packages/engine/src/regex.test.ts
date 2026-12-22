import { describe, expect, test } from "vitest";

import { translatePattern } from "./grep-pattern";
import {
  compilePosixRegex,
  compileRegex,
  type GroupMatch,
  MATCH_STEP_LIMIT,
  type MatchBudget,
  matchBudget,
  MAX_PROGRAM_SIZE,
  type Matcher,
  type RegexNode,
  type SearchResult,
} from "./regex";

/** The tree of the extended expression `pattern`. */
function extended(pattern: string): RegexNode {
  const translated = translatePattern(pattern, "extended");
  if (!translated.ok) {
    throw new Error(`the pattern ${pattern} failed: ${translated.error}`);
  }
  return translated.regex;
}

function compiled(tree: RegexNode, ignoreCase = false): Matcher {
  const matcher = compileRegex(tree, ignoreCase);
  if (matcher === "too-complex") {
    throw new Error("the pattern is too complex");
  }
  return matcher;
}

/** The leftmost match of `pattern` in `line`, counted in code points. */
function search(
  pattern: string,
  line: string,
  budget: MatchBudget = matchBudget(),
  from = 0,
): SearchResult {
  return compiled(extended(pattern)).search(Array.from(line), from, budget);
}

/** The match of a JavaScript RegExp, counted in code points like the matcher's. */
function javaScriptMatch(pattern: string, line: string): SearchResult {
  const found = new RegExp(pattern, "u").exec(line);
  if (found === null) {
    return "none";
  }
  const start = Array.from(line.slice(0, found.index)).length;
  return { start, end: start + Array.from(found[0]).length };
}

/** The steps a search of `pattern` in `line` takes. */
function stepsOf(pattern: string, line: string): number {
  const budget = matchBudget();
  search(pattern, line, budget);
  return MATCH_STEP_LIMIT - budget.steps;
}

describe("the matcher finds what JavaScript finds", () => {
  // Patterns that mean the same in POSIX extended syntax and in JavaScript.
  const patterns = [
    "abc",
    "a|ab",
    "ab|a",
    "(a|ab)(c|bcd)(d*)",
    "a*",
    "a+b",
    "x*y?z",
    "(ab)*c",
    "a{2,3}",
    "a{2,}b",
    "^ab",
    "ab$",
    "^$",
    "(a|b)*abb",
    "[0-9]+",
    "[^a-c]+",
    ".+@.+",
    "(x+x+)+y",
    "(a*)*b",
    "((a|b)*c)+",
    "🐧+",
  ];
  const lines = [
    "",
    "abc",
    "xabcx",
    "abcd",
    "abbbc",
    "aaab",
    "ab",
    "xyz",
    "zz",
    "aabb abb",
    "user42@example.test",
    "xxxxxxxxxxxxxxxxxxxxy",
    "🐧🐧 penguins",
    "dabcbcd",
  ];
  for (const pattern of patterns) {
    test.each(lines)(`${pattern} in %j`, (line) => {
      expect(search(pattern, line)).toEqual(javaScriptMatch(pattern, line));
    });
  }

  test("an interval without a minimum starts at zero", () => {
    expect(search("^a{,2}b", "aab")).toEqual({ start: 0, end: 3 });
    expect(search("^a{,2}b", "aaab")).toBe("none");
  });

  test("a search can start later in the line", () => {
    expect(search("ab", "ab ab", matchBudget(), 1)).toEqual({ start: 3, end: 5 });
    expect(search("ab", "ab ab", matchBudget(), 4)).toBe("none");
    expect(search("x*", "ab", matchBudget(), 2)).toEqual({ start: 2, end: 2 });
  });

  test("a character outside the Basic Multilingual Plane is one character", () => {
    expect(search("^.$", "😀")).toEqual({ start: 0, end: 1 });
    expect(search("^..$", "😀")).toBe("none");
  });

  test("case is ignored for characters and classes with ignoreCase", () => {
    const matcher = compiled(extended("straße[[:upper:]]"), true);
    expect(matcher.search(Array.from("STRASSE STRAßEx"), 0, matchBudget())).toEqual({
      start: 8,
      end: 15,
    });
  });

  test("with anyMatch it returns a match as soon as it finds one", () => {
    const found = compiled(extended("a|b")).search(Array.from("xba"), 0, matchBudget(), true);
    expect(found).toEqual({ start: 1, end: 2 });
    const longest = compiled(extended("a+"));
    expect(longest.search(Array.from("xaaa"), 0, matchBudget(), true)).toEqual({
      start: 1,
      end: 2,
    });
    expect(longest.search(Array.from("xaaa"), 0, matchBudget())).toEqual({ start: 1, end: 4 });
  });
});

describe("assertions", () => {
  function assertionMatches(
    assertion: Extract<RegexNode, { kind: "assertion" }>["assertion"],
    line: string,
    at: number,
  ): boolean {
    const tree: RegexNode = { kind: "assertion", assertion };
    const found = compiled(tree).search(Array.from(line), at, matchBudget());
    return found !== "none" && found !== "too-complex" && found.start === at;
  }

  test.each([
    ["line-start", "ab", 0, true],
    ["line-start", "ab", 1, false],
    ["line-end", "ab", 2, true],
    ["line-end", "ab", 1, false],
    ["word-start", "a b", 2, true],
    ["word-start", "a b", 1, false],
    ["word-end", "a b", 1, true],
    ["word-end", "a b", 2, false],
    ["word-boundary", "ab", 0, true],
    ["word-boundary", "ab", 1, false],
    ["not-word-boundary", "ab", 1, true],
    ["not-word-boundary", " a", 0, true],
    ["not-word-boundary", "a b", 1, false],
    ["no-word-before", "a b", 2, true],
    ["no-word-before", "ab", 1, false],
    ["no-word-after", "a b", 1, true],
    ["no-word-after", "ab", 1, false],
    ["word-start", "über", 0, true],
    ["word-end", "x_1", 3, true],
  ] as const)("%s in %j at %i: %s", (assertion, line, at, expected) => {
    expect(assertionMatches(assertion, line, at)).toBe(expected);
  });
});

describe("back-references", () => {
  function basic(pattern: string, line: string, ignoreCase = false): SearchResult {
    const translated = translatePattern(pattern, "basic");
    if (!translated.ok) {
      throw new Error(`the pattern ${pattern} failed: ${translated.error}`);
    }
    return compiled(translated.regex, ignoreCase).search(Array.from(line), 0, matchBudget());
  }

  describe("the matcher finds what JavaScript finds", () => {
    // Extended patterns with back-references that mean the same in JavaScript.
    const patterns = [
      "(a)(b)\\2",
      "(a)(b)\\1",
      "(ab|cd)\\1",
      "(a*)\\1b",
      "([a-c])x\\1",
      "(.)(.)\\2\\1",
      "^(a+)\\1$",
      "\\b(\\w+) \\1\\b",
      "(a)(x\\1)+",
      "(a)(b\\1)",
      "(a)x|a\\1y",
      "(a)?\\1$",
      "(a)\\1b",
    ];
    const lines = [
      "",
      "b",
      "abb",
      "aba",
      "abab",
      "cdcd",
      "abcd",
      "aab",
      "aaaab",
      "axa",
      "bxb",
      "abba",
      "xyyx",
      "aaaa",
      "aaa",
      "the the cat",
      "axaxa",
      "aba ay",
      "ay",
    ];
    for (const pattern of patterns) {
      test.each(lines)(`${pattern} in %j`, (line) => {
        expect(search(pattern, line)).toEqual(javaScriptMatch(pattern, line));
      });
    }
  });

  test("a back-reference matches the text of its group", () => {
    expect(basic("\\(ab*\\)x\\1", "abbxabb")).toEqual({ start: 0, end: 7 });
    expect(basic("\\(ab*\\)x\\1", "abxab")).toEqual({ start: 0, end: 5 });
    expect(basic("\\(ab*\\)x\\1", "abbxab")).toBe("none");
    expect(basic("^\\(ab*\\)x\\1$", "abbxab")).toBe("none");
    expect(basic("\\(.\\)\\1", "abccd")).toEqual({ start: 2, end: 4 });
  });

  test("a back-reference to a group that did not match matches the empty string", () => {
    expect(basic("\\(a\\)*b\\1", "b")).toEqual({ start: 0, end: 1 });
  });

  test("a back-reference ignores case with ignoreCase", () => {
    expect(basic("\\(ab\\)\\1", "abAB", true)).toEqual({ start: 0, end: 4 });
    expect(basic("\\(ab\\)\\1", "abAB")).toBe("none");
    expect(basic("\\(a\\)\\1", "aB", true)).toBe("none");
  });

  test("a loop whose body matches nothing ends", () => {
    expect(basic("\\(a*\\)*\\1b", "aaac")).toBe("none");
    expect(basic("\\(a*\\)*\\1b", "aab")).toEqual({ start: 0, end: 3 });
  });

  test("a backtracking search that needs more steps than its budget is too complex", () => {
    const translated = translatePattern("\\(a*\\)*\\(a*\\)*\\(a*\\)*\\1c", "basic");
    if (!translated.ok) {
      throw new Error(translated.error);
    }
    const budget: MatchBudget = { steps: 10_000 };
    const found = compiled(translated.regex).search(Array.from("a".repeat(40)), 0, budget);
    expect(found).toBe("too-complex");
  });
});

describe("time", () => {
  test.each([
    ["([a-z]+ ?)+:", "the printer on floor two is not working again"],
    ["(a|a)*c", "a".repeat(200)],
    ["(a+)+c", "a".repeat(200)],
    ["(.*)*x", "the printer on floor two is not working again"],
    ["(x+x+)+y", "x".repeat(200)],
  ])("%s takes steps in proportion to the line, never exponential ones", (pattern, line) => {
    expect(search(pattern, line)).toBe("none");
    // At most a few steps per instruction and character.
    expect(stepsOf(pattern, line)).toBeLessThan(50 * line.length * pattern.length);
  });

  test("a search that needs more steps than its budget is too complex", () => {
    expect(search("(a|a)*c", "a".repeat(200), { steps: 100 })).toBe("too-complex");
  });

  test.each([
    ["abc", "xxabc"],
    ["(a|b)*c", "abab"],
    ["(ab)\\1", "xabab"],
    ["(a*)*\\1b", "aac"],
  ])("%s in %j needs all of its steps", (pattern, line) => {
    const needed = stepsOf(pattern, line);
    const expected = search(pattern, line);
    expect(search(pattern, line, { steps: needed })).toEqual(expected);
    for (let steps = 0; steps < needed; steps++) {
      expect(search(pattern, line, { steps })).toBe("too-complex");
    }
  });

  test("a budget is shared by the searches that use it", () => {
    const budget = matchBudget();
    search("abc", "xxabc", budget);
    const afterOne = budget.steps;
    search("abc", "xxabc", budget);
    expect(budget.steps).toBe(afterOne - (MATCH_STEP_LIMIT - afterOne));
  });

  test("a program longer than the limit is too complex", () => {
    expect(compileRegex(extended("(a{1,1000}){1,1000}"), false)).toBe("too-complex");
    expect(compileRegex(extended("a{1,32767}"), false)).not.toBe("too-complex");
    expect(MAX_PROGRAM_SIZE).toBe(100_000);
  });

  test("a program of exactly the limit's length runs; one more instruction is too complex", () => {
    // A repetition of n characters compiles to n instructions and the final match, which used to
    // overflow the limit outside the check (ADR 0176).
    const repeated = (count: number): RegexNode => ({
      kind: "repeat",
      body: { kind: "character", source: "a" },
      min: count,
      max: count,
    });
    expect(compileRegex(repeated(MAX_PROGRAM_SIZE - 1), false)).not.toBe("too-complex");
    expect(compileRegex(repeated(MAX_PROGRAM_SIZE), false)).toBe("too-complex");
  });
});

describe("errors", () => {
  test("a character class JavaScript rejects is an error, not a pattern that is too complex", () => {
    expect(() => compileRegex({ kind: "character", source: "[" }, false)).toThrow(SyntaxError);
  });
});

describe("the matcher of sed and awk", () => {
  function posix(
    pattern: string,
    line: string,
    options: { from?: number; ignoreCase?: boolean; groups?: boolean; budget?: MatchBudget } = {},
  ): GroupMatch | "none" | "too-complex" {
    const translated = translatePattern(pattern, "extended", { multiline: true });
    if (!translated.ok) {
      throw new Error(`the pattern ${pattern} failed: ${translated.error}`);
    }
    const matcher = compilePosixRegex(translated.regex, options.ignoreCase === true);
    if (matcher === "too-complex") {
      return matcher;
    }
    const { from = 0, budget = matchBudget(), groups = true } = options;
    return matcher.search(Array.from(line), from, budget, groups);
  }

  test.each([
    ["foo|foobar", "a foobar", 2, 8],
    ["a|ab|abc", "xabcd", 1, 4],
    ["(a|ab)(c|bcd)", "abcd", 0, 4],
    ["x*", "ab", 0, 0],
    ["^b", "a\nb", 2, 3],
    ["a$", "a\nb", 0, 1],
  ])("%s takes the longest match in %j", (pattern, line, start, end) => {
    expect(posix(pattern, line)).toMatchObject({ start, end });
  });

  test("groups hold what they matched last", () => {
    expect(posix("(a)(x)?(b*)", "zabb")).toEqual({
      start: 1,
      end: 4,
      groups: [{ start: 1, end: 2 }, undefined, { start: 2, end: 4 }],
    });
    expect(posix("(a)", "a", { groups: false })).toEqual({ start: 0, end: 1, groups: [] });
    expect(posix("a", "a")).toEqual({ start: 0, end: 1, groups: [] });
  });

  test("a back-reference repeats its group", () => {
    expect(posix("(a+)b\\1", "xaabaa")).toEqual({
      start: 1,
      end: 6,
      groups: [{ start: 1, end: 3 }],
    });
  });

  test("the search starts at an index and can ignore case", () => {
    expect(posix("A", "aba", { from: 1, ignoreCase: true })).toMatchObject({ start: 2, end: 3 });
    expect(posix("a", "ab", { from: 1 })).toBe("none");
  });

  test("too large patterns and too long searches are too complex", () => {
    expect(posix("(a{1,1000}){1,1000}", "a")).toBe("too-complex");
    expect(posix("a*b", "aaaa", { budget: { steps: 3 } })).toBe("too-complex");
    // The match itself is found, but finding its groups takes more steps than are left.
    const budget = matchBudget();
    posix("(a)*b", "aaab", { budget, groups: false });
    const steps = MATCH_STEP_LIMIT - budget.steps;
    expect(posix("(a)*b", "aaab", { budget: { steps } })).toBe("too-complex");
  });
});

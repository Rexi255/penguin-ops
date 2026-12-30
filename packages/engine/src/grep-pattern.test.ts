import { describe, expect, test } from "vitest";

import {
  literalPattern,
  type PatternOptions,
  type PatternSyntax,
  translatePattern,
} from "./grep-pattern";
import { compileRegex, matchBudget, type RegexNode } from "./regex";

/** Whether `tree` matches somewhere in `line`, with case ignored if `flags` hold `i`. */
function treeMatches(tree: RegexNode, line: string, flags: string): boolean {
  const matcher = compileRegex(tree, flags.includes("i"));
  if (matcher === "too-complex") {
    throw new Error("the pattern is too complex");
  }
  const found = matcher.search(Array.from(line), 0, matchBudget());
  if (found === "too-complex") {
    throw new Error("the search is too complex");
  }
  return found !== "none";
}

/** Whether `pattern` in `syntax` matches somewhere in `line`. */
function matches(
  pattern: string,
  line: string,
  syntax: PatternSyntax = "basic",
  flags = "u",
): boolean {
  const translated = translatePattern(pattern, syntax);
  if (!translated.ok) {
    throw new Error(`the pattern ${pattern} failed: ${translated.error}`);
  }
  return treeMatches(translated.regex, line, flags);
}

function warnings(pattern: string, syntax: PatternSyntax = "basic"): readonly string[] {
  const translated = translatePattern(pattern, syntax);
  if (!translated.ok) {
    throw new Error(`the pattern ${pattern} failed: ${translated.error}`);
  }
  return translated.warnings;
}

describe("basic regular expressions", () => {
  test.each([
    ["abc", "xabcx", true],
    ["abc", "ab", false],
    ["a.c", "abc", true],
    ["a.c", "a\rc", true],
    ["ab*c", "ac", true],
    ["ab*c", "abbbc", true],
    ["a\\+b", "aab", true],
    ["a\\+b", "b", false],
    ["a+b", "a+b", true],
    ["a+b", "aab", false],
    ["a\\?b", "b", true],
    ["a?b", "a?b", true],
    ["a\\{2\\}", "aa", true],
    ["a\\{2\\}", "a", false],
    ["^a\\{1,2\\}$", "aaa", false],
    ["a\\{2,\\}", "aaa", true],
    ["^a\\{,2\\}$", "aa", true],
    ["a{2}", "a{2}", true],
    ["^abc", "abcd", true],
    ["^abc", "xabc", false],
    ["abc$", "xabc", true],
    ["a^b", "a^b", true],
    ["a$b", "a$b", true],
    ["\\(ab\\)*c", "ababc", true],
    ["\\(a\\)\\1", "aa", true],
    ["\\(a\\)\\1", "ab", false],
    ["\\(a\\)\\10", "aa0", true],
    ["cat\\|dog", "hotdog", true],
    ["^\\(cat\\|dog\\)$", "dog", true],
    ["*a", "*a", true],
    ["*a", "a", false],
    ["\\(*a\\)", "*a", true],
    ["^*", "*", true],
    ["a**", "aaa", true],
    ["\\.", "a.b", true],
    ["\\.", "ab", false],
    ["\\*", "*", true],
    ["\\[", "[", true],
    ["\\\\", "a\\b", true],
    ["(a)", "(a)", true],
    ["a|b", "a|b", true],
    ["a|b", "a", false],
  ])("%j matches %j: %s", (pattern, line, expected) => {
    expect(matches(pattern, line)).toBe(expected);
  });
});

describe("extended regular expressions", () => {
  test.each([
    ["a+b", "aab", true],
    ["a+b", "a+b", false],
    ["a?b", "b", true],
    ["(ab)+c", "ababc", true],
    ["cat|dog", "dog", true],
    ["^(cat|dog)$", "cat", true],
    ["a{2}", "aa", true],
    ["a{x", "a{x", true],
    ["a{1", "a{1", true],
    ["a{1", "a", false],
    ["a{}", "a{}", true],
    ["a{,2}b", "b", true],
    ["\\(a\\)", "(a)", true],
    ["a\\+", "a+", true],
    ["a^b", "a^b", false],
    ["(a)\\1", "aa", true],
    ["()", "anything", true],
    ["a|", "b", true],
  ])("%j matches %j: %s", (pattern, line, expected) => {
    expect(matches(pattern, line, "extended")).toBe(expected);
  });

  test.each([
    ["*a", "* at start of expression"],
    ["+a", "+ at start of expression"],
    ["?a", "? at start of expression"],
    ["{2}a", "{...} at start of expression"],
    ["(*a)", "* at start of expression"],
    ["a|*b", "* at start of expression"],
    ["^*a", "* at start of expression"],
  ])("%j warns %j and ignores the operator", (pattern, warning) => {
    expect(warnings(pattern, "extended")).toEqual([warning]);
    expect(matches(pattern, "a", "extended")).toBe(true);
  });

  test("a repetition at the start of a basic expression is ordinary and gives no warning", () => {
    expect(warnings("*a")).toEqual([]);
  });
});

describe("bracket expressions", () => {
  test.each([
    ["[abc]", "b", true],
    ["[abc]", "d", false],
    ["[^abc]", "d", true],
    ["^[^abc]$", "a", false],
    ["[a-c]", "b", true],
    ["[a-c]", "d", false],
    ["[]a]", "]", true],
    ["[^]a]", "]", false],
    ["[a-]", "-", true],
    ["[\\]", "\\", true],
    ["[[:digit:]]", "5", true],
    ["[[:digit:]]", "x", false],
    ["[[:alpha:]]", "ä", true],
    ["[[:upper:]]", "A", true],
    ["[[:upper:]]", "a", false],
    ["[[:lower:]]", "a", true],
    ["[[:space:]]", "\t", true],
    ["[[:space:]]", "\u00a0", false],
    ["[[:blank:]]", " ", true],
    ["[[:punct:]]", "!", true],
    ["[[:alnum:]_]", "_", true],
    ["[[:xdigit:]]", "F", true],
    ["[[:cntrl:]]", "\u0001", true],
    ["[[:print:]]", " ", true],
    ["[[:graph:]]", " ", false],
    ["[[=a=]]", "a", true],
    ["[[.-.]]", "-", true],
    ["[[.a.]-c]", "b", true],
    ["[a-[.c.]]", "b", true],
    // A class before a hyphen at the end: the hyphen is a character of the list.
    ["[[:alpha:]-]", "-", true],
    ["[[:alpha:]-]", "5", false],
    ["[[=a=]-]", "-", true],
    ["[^]]", "]", false],
    ["[^]]", "x", true],
    ["[[a]", "[", true],
    ["[[a]", "b", false],
  ])("%j matches %j: %s", (pattern, line, expected) => {
    expect(matches(pattern, line)).toBe(expected);
  });

  test("[[:upper:]] matches lower case letters when case is ignored", () => {
    expect(matches("[[:upper:]]", "a", "basic", "iu")).toBe(true);
  });
});

describe("GNU escapes", () => {
  test.each([
    ["\\<cat", "a cat", true],
    ["\\<cat", "concat", false],
    ["cat\\>", "cat!", true],
    ["cat\\>", "cats", false],
    ["\\bcat\\b", "a cat b", true],
    ["\\bcat\\b", "cats", false],
    ["a\\Bb", "ab", true],
    ["a\\Bb", "a b", false],
    ["\\w\\+", "ä_1", true],
    ["^\\W$", "!", true],
    ["a\\sb", "a b", true],
    ["a\\Sb", "a-b", true],
    ["\\`a", "ab", true],
    ["b\\'", "ab", true],
  ])("%j matches %j: %s", (pattern, line, expected) => {
    expect(matches(pattern, line)).toBe(expected);
  });

  test.each([
    ["\\d", "stray \\ before d"],
    ["\\-", "stray \\ before -"],
    ["\\/", "stray \\ before /"],
    ["\\ ", "stray \\ before white space"],
    ["\\\u0001", "stray \\ before unprintable character"],
  ])("%j warns %j and stays ordinary", (pattern, warning) => {
    expect(warnings(pattern)).toEqual([warning]);
  });

  test("a backslash before a known character gives no warning", () => {
    expect(warnings("\\.\\*\\[\\^\\$\\\\")).toEqual([]);
    expect(warnings("\\{\\(\\)\\|\\+\\?", "extended")).toEqual([]);
  });

  test("back-references, anchors, word edges and class escapes give no warning", () => {
    const nineGroups = "\\(a\\)".repeat(9);
    expect(warnings(`${nineGroups}\\1\\2\\3\\4\\5\\6\\7\\8\\9`)).toEqual([]);
    expect(warnings("\\`\\'\\<\\>\\b\\B\\s\\S\\w\\W")).toEqual([]);
  });

  test.each([" ", "\u1680", "\u2000", "\u2003", "\u2006", "\u2008", "\u200a", "\u205f", "\u3000"])(
    "a backslash before the white space %j warns about white space",
    (space) => {
      expect(warnings(`a\\${space}`)).toEqual(["stray \\ before white space"]);
    },
  );

  test.each([
    ["\u2007", "stray \\ before \u2007"],
    ["\u200b", "stray \\ before \u200b"],
    ["\u2028", "stray \\ before unprintable character"],
    ["\t", "stray \\ before unprintable character"],
    ["\r", "stray \\ before unprintable character"],
    ["\u00e9", "stray \\ before \u00e9"],
  ])("a backslash before %j warns %j", (character, warning) => {
    expect(warnings(`a\\${character}`)).toEqual([warning]);
  });
});

describe("errors", () => {
  test.each([
    ["[abc", "Unmatched [, [^, [:, [., or [="],
    ["[[:alpha:]", "Unmatched [, [^, [:, [., or [="],
    ["[[:alpha", "Unmatched [, [^, [:, [., or [="],
    ["\\(a", "Unmatched ( or \\("],
    ["a\\)", "Unmatched ) or \\)"],
    ["a\\", "Trailing backslash"],
    ["\\1", "Invalid back reference"],
    ["\\(a\\1\\)", "Invalid back reference"],
    ["a\\{1", "Unmatched \\{"],
    ["a\\{x\\}", "Invalid content of \\{\\}"],
    ["a\\{2,1\\}", "Invalid content of \\{\\}"],
    ["a\\{99999\\}", "Regular expression too big"],
    ["[z-a]", "Invalid range end"],
    ["[[:foo:]]", "Invalid character class name"],
    ["[[.ab.]]", "Invalid collation character"],
    ["a\\{\\}", "Invalid content of \\{\\}"],
    ["a\\{1\\(a\\)", "Invalid content of \\{\\}"],
    ["[a-[:alpha:]]", "Invalid range end"],
    // Measured with GNU grep 3.11: neither a class nor an equivalence class bounds a range.
    ["[[:alpha:]-z]", "Invalid range end"],
    ["[^[:alpha:]-z]", "Invalid range end"],
    ["[[:alpha:]-[:digit:]]", "Invalid range end"],
    ["[[:alpha:]--]", "Invalid range end"],
    ["[[=a=]-z]", "Invalid range end"],
    ["[a-[=z=]]", "Invalid range end"],
    ["[[:a]", "Unmatched [, [^, [:, [., or [="],
  ])("basic %j fails with %j", (pattern, error) => {
    expect(translatePattern(pattern, "basic")).toEqual({ ok: false, stage: "regcomp", error });
  });

  test.each([
    ["(a", "Unmatched ( or \\("],
    ["a{2,1}", "Invalid content of \\{\\}"],
  ])("extended %j fails with %j", (pattern, error) => {
    expect(translatePattern(pattern, "extended")).toEqual({ ok: false, stage: "regcomp", error });
  });

  test("an extended ) without its ( is ordinary, but not for sed and awk", () => {
    expect(translatePattern("a)*b", "extended")).toEqual(translatePattern("a\\)*b", "extended"));
    expect(translatePattern("a)", "extended", { unmatchedClose: "error" })).toEqual({
      ok: false,
      stage: "regcomp",
      error: "Unmatched ) or \\)",
    });
  });

  test("dfa rejects a character class without its brackets", () => {
    expect(translatePattern("[:space:]", "basic")).toEqual({
      ok: false,
      stage: "dfa",
      error: "character class syntax is [[:space:]], not [:space:]",
    });
  });
});

describe("literalPattern", () => {
  test("matches every special character as itself", () => {
    const tree = literalPattern("a.b*c[d](e)|f\\g^h$i{j}+k?l/m-n");
    expect(treeMatches(tree, "a.b*c[d](e)|f\\g^h$i{j}+k?l/m-n", "u")).toBe(true);
    expect(treeMatches(tree, "aXb*c[d](e)|f\\g^h$i{j}+k?l/m-n", "u")).toBe(false);
  });
});

describe("the options for sed and awk", () => {
  function found(pattern: string, text: string, options: PatternOptions): boolean {
    const translated = translatePattern(pattern, "extended", options);
    if (!translated.ok) {
      throw new Error(`the pattern ${pattern} failed: ${translated.error}`);
    }
    return treeMatches(translated.regex, text, "u");
  }

  test("matchNewline lets a dot match a newline", () => {
    expect(found("a.b", "a\nb", { matchNewline: true })).toBe(true);
    expect(found("a.b", "a\nb", {})).toBe(false);
  });

  test("multiline anchors at every line of the text", () => {
    expect(found("^b$", "a\nb\nc", { multiline: true })).toBe(true);
    expect(found("^b$", "a\nb\nc", {})).toBe(false);
  });

  test.each([
    ["[[:alpha:]]", "ä", false],
    ["[[:alpha:]]", "a", true],
    ["[[:punct:]]", "-", true],
    ["[^[:print:]]", "ä", true],
  ])("ascii: %s in %s", (pattern, text, matched) => {
    expect(found(pattern, text, { ascii: true })).toBe(matched);
  });

  test.each([
    ["*a", "Invalid preceding regular expression"],
    ["a|+", "Invalid preceding regular expression"],
    ["(?a)", "Invalid preceding regular expression"],
    ["a{1", "Unmatched \\{"],
    ["a{x}", "Invalid content of \\{\\}"],
  ])("strict refuses %s", (pattern, error) => {
    expect(translatePattern(pattern, "extended", { strict: true })).toMatchObject({
      ok: false,
      error,
    });
    expect(translatePattern(pattern, "extended").ok).toBe(true);
  });
});

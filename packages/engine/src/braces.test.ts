import { describe, expect, test } from "vitest";

import { expandBraces } from "./braces";
import type { WordPart } from "./lexer";
import { parse } from "./parser";

/** The parts of the first argument of `echo WORD`. */
function partsOf(word: string): readonly WordPart[] {
  const parsed = parse(`echo ${word}`);
  if (!parsed.ok) {
    throw new Error(`the word does not parse: ${word}`);
  }
  const command = parsed.script.lists[0]?.first.commands[0];
  const argument = command?.kind === "simple" ? command.words[1] : undefined;
  if (argument === undefined) {
    throw new Error(`the input has no argument: ${word}`);
  }
  return argument.parts;
}

/** A part as text: parameters as `$name`, tildes as `<~name>` and quoted text in `'…'`. */
function show(part: WordPart): string {
  switch (part.kind) {
    case "text":
      return part.quoted ? `'${part.text}'` : part.text;
    case "tilde":
      return `<~${part.user}>`;
    case "parameter":
      return `$${part.name}`;
    case "command":
    case "arithmetic":
      return "$(…)";
  }
}

function braces(word: string, limit = 1000): readonly string[] | "too-long" {
  const words = expandBraces(partsOf(word), limit);
  return words === "too-long" ? words : words.map((parts) => parts.map(show).join(""));
}

describe("expandBraces (ADR 0191)", () => {
  test.each([
    ["file{1,2}.txt", ["file1.txt", "file2.txt"]],
    ["file.txt{,.bak}", ["file.txt", "file.txt.bak"]],
    ["{a,b}{1..2}", ["a1", "a2", "b1", "b2"]],
    ["{a,b{c,d}}", ["a", "bc", "bd"]],
    ["{a{b,c}}", ["{ab}", "{ac}"]],
    ["{a{}b,c}", ["a{}b", "c"]],
    ["{3..1}", ["3", "2", "1"]],
    ["{-1..1}", ["-1", "0", "1"]],
    ["{08..10}", ["08", "09", "10"]],
    ["{-01..1}", ["-01", "000", "001"]],
    ["{1..10..4}", ["1", "5", "9"]],
    ["{5..1..-2}", ["5", "3", "1"]],
    ["{1..2..0}", ["1", "2"]],
    ["{c..a}", ["c", "b", "a"]],
    ["pre{a,'b c'}post", ["preapost", "pre'b c'post"]],
    ["{$HOME,${x},$(ls)}", ["$HOME", "$x", "$(…)"]],
    ["~/{a,b}", ["<~>/a", "<~>/b"]],
    ["~{alice,bob}", ["<~alice>", "<~bob>"]],
    ["{~'x',b}", ["~'x'", "b"]],
    ["d=~/{a,b}", ["d=~/a", "d=~/b"]],
    ["[{Y..\\[}", ["[{Y..'['}"]],
  ])("%s", (word, words) => {
    expect(braces(word)).toEqual(words);
  });

  test("the characters between Z and a are ordinary ones, and the backslash disappears", () => {
    expect(braces("{Z..a}")).toEqual(["Z", "'['", "''", "']'", "'^'", "'_'", "'`'", "a"]);
  });

  test("an empty part gives a word without parts, which disappears", () => {
    expect(expandBraces(partsOf("{a,}"), 1000)).toEqual([
      [{ kind: "text", text: "a", quoted: false }],
      [],
    ]);
  });

  test.each([
    "{}",
    "{a}",
    "x{",
    "}{",
    "{a,b",
    "a,b}",
    "'{a,b}'",
    "\\{a,b}",
    "{a\\,b}",
    "{a',b'}",
    "${HOME}",
    "{a..}",
    "{..b}",
    "{1..b}",
    "{aa..c}",
    "{1..2..x}",
    "{1..'3'}",
    "{1..99999999999999999999}",
  ])("%s stays", (word) => {
    const parts = partsOf(word);
    expect(braces(word)).toEqual([parts.map(show).join("")]);
  });

  test.each(["{1..99999999}", "{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}", "{9..1..1}{1..999}"])(
    "%s would be too long",
    (word) => {
      expect(braces(word)).toBe("too-long");
    },
  );
});

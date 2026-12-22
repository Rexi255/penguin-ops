import { describe, expect, test } from "vitest";

import { wouldBraceExpand } from "./braces";
import { parse } from "./parser";

/** Whether bash would brace-expand the first argument of `echo WORD`. */
function expands(word: string): boolean {
  const parsed = parse(`echo ${word}`);
  if (!parsed.ok) {
    throw new Error(`the word does not parse: ${word}`);
  }
  const command = parsed.script.lists[0]?.first.commands[0];
  const argument = command?.kind === "simple" ? command.words[1] : undefined;
  if (argument === undefined) {
    throw new Error(`the input has no argument: ${word}`);
  }
  return wouldBraceExpand(argument.parts);
}

describe("wouldBraceExpand (ADR 0174)", () => {
  test.each([
    "{a,b}",
    "file{1,2}.txt",
    "x{,}",
    "{,}",
    "{a,}",
    "file.txt{,.bak}",
    "{1..5}",
    "{5..1}",
    "{-3..3}",
    "{01..10}",
    "{1..10..2}",
    "{a..e}",
    "{a{b,c}}",
    "{{a,b}}",
    "pre{a,'b c'}post",
    '{"a",b}',
    "{$HOME,x}",
    "{a,b}{1..2}",
    "~/{a,b}",
    "{a{}b,c}",
  ])("bash expands %s", (word) => {
    expect(expands(word)).toBe(true);
  });

  test.each([
    "{}",
    "{a}",
    "{ab}",
    "x{",
    "x}",
    "}{",
    "{a,b",
    "a,b}",
    "'{a,b}'",
    '"{a,b}"',
    "\\{a,b}",
    "{a\\,b}",
    "{a',b'}",
    "${HOME}",
    "{1..}",
    "{..3}",
    "{1..b}",
    "{a..9}",
    "{aa..c}",
    "{a..bc}",
    "{a..1b}",
    "{1...3}",
    "{1..3..}",
    "{1..3..x}",
    "{1.5..3}",
    '{"1"..3}',
    "{a}{b}",
  ])("bash keeps %s", (word) => {
    expect(expands(word)).toBe(false);
  });

  // Details of braces.c that could not be checked against a real bash 5.2 (M6).
  test.each(["{+1..3}", "{1..10..-2}", "{A..z}"])("@differential bash expands %s", (word) => {
    expect(expands(word)).toBe(true);
  });

  test.each(["{1..2..3..4}", "{99999999999999999999..1}", "{ä..ö}"])(
    "@differential bash keeps %s",
    (word) => {
      expect(expands(word)).toBe(false);
    },
  );
});

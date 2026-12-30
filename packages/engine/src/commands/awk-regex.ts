// The regular expressions of `awk` (mawk 1.3.4): extended ones in which a backslash also works
// inside brackets and escapes such as `\t`, `\/` and `\101` stand for characters. They are
// rewritten for `translatePattern`, which knows grep's syntax. A backslash before any other
// character makes it ordinary; mawk has none of the GNU escapes such as `\<` or `\w`.

import { translatePattern } from "../grep-pattern";
import { compilePosixRegex, type MatchBudget, type PosixMatcher, type RegexMatch } from "../regex";

/** A compiled pattern that searches the text `text` from the index `from` on. */
export interface AwkMatcher {
  readonly search: (
    text: string,
    from: number,
    budget: MatchBudget,
  ) => RegexMatch | "none" | "too-complex";
}

export type AwkRegex =
  | { readonly ok: true; readonly matcher: AwkMatcher }
  /** The error in mawk's words, or "too-complex". */
  | { readonly ok: false; readonly error: string };

/** The error of `compileAwkRegex` for a pattern that is too large for the game. */
export const TOO_COMPLEX = "too-complex";

/** A pattern in which every character stands for itself. */
const LITERAL = /^[A-Za-z0-9 \t\n_,:;=@#%&<>"'!~/-]+$/u;

export function compileAwkRegex(source: string): AwkRegex {
  if (LITERAL.test(source)) {
    return { ok: true, matcher: literalMatcher(source) };
  }
  const translation = translatePattern(extendedSource(source), "extended", {
    matchNewline: true,
    unmatchedClose: "error",
    ascii: true,
  });
  if (!translation.ok) {
    return { ok: false, error: mawkMessage(translation.error) };
  }
  const matcher = compilePosixRegex(translation.regex, false);
  return matcher === "too-complex"
    ? { ok: false, error: TOO_COMPLEX }
    : { ok: true, matcher: cachedMatcher(matcher) };
}

function literalMatcher(pattern: string): AwkMatcher {
  return {
    search: (text, from, budget) => {
      budget.steps--;
      const start = text.indexOf(pattern, from);
      return start < 0 ? "none" : { start, end: start + pattern.length };
    },
  };
}

/** Splits a text into its characters only once for several searches in it. */
function cachedMatcher(matcher: PosixMatcher): AwkMatcher {
  let text: string | undefined;
  let characters: readonly string[] = [];
  return {
    search: (searched, from, budget) => {
      if (searched !== text) {
        text = searched;
        characters = searched.split("");
      }
      return matcher.search(characters, from, budget);
    },
  };
}

/** The errors of mawk's `rexp.c` for the ones of glibc. */
function mawkMessage(error: string): string {
  if (error.startsWith("Unmatched (")) {
    return "missing ')'";
  }
  if (error.startsWith("Unmatched )")) {
    return "missing '('";
  }
  return error.startsWith("Unmatched [") || error.startsWith("Invalid ch")
    ? "bad class -- [], [^] or ["
    : "missing operand";
}

const CONTROL_ESCAPES: Readonly<Record<string, string>> = {
  a: "\x07",
  b: "\b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
  v: "\v",
};

/** The character of the escape after the backslash at `index`, and the index after it. */
function readEscape(source: string, index: number): readonly [string, number] {
  const octal = /^[0-7]{1,3}/u.exec(source.slice(index + 1, index + 4))?.[0];
  if (octal !== undefined) {
    return [String.fromCharCode(Number.parseInt(octal, 8) & 0xff), index + 1 + octal.length];
  }
  const character = source[index + 1];
  return character === undefined
    ? ["\\", index + 1]
    : [CONTROL_ESCAPES[character] ?? character, index + 2];
}

/** `source` in grep's extended syntax. */
function extendedSource(source: string): string {
  let result = "";
  let index = 0;
  while (index < source.length) {
    const character = source[index] ?? "";
    if (character === "\\") {
      const [escaped, next] = readEscape(source, index);
      result += ordinary(escaped);
      index = next;
    } else if (character === "[") {
      const [bracket, next] = bracketExpression(source, index);
      result += bracket;
      index = next;
    } else {
      result += character;
      index++;
    }
  }
  return result;
}

function ordinary(character: string): string {
  return "\\^$.[]|()*+?{}".includes(character) ? `\\${character}` : character;
}

/** The bracket expression at `start` with its escapes as collating symbols, and its end. */
function bracketExpression(source: string, start: number): readonly [string, number] {
  let index = start + 1;
  let result = "[";
  if (source[index] === "^") {
    result += "^";
    index++;
  }
  const first = index;
  while (index < source.length) {
    const character = source[index] ?? "";
    if (character === "]" && index > first) {
      return [`${result}]`, index + 1];
    }
    if (character === "\\") {
      const [escaped, next] = readEscape(source, index);
      result += "\\]^-[".includes(escaped) ? `[.${escaped}.]` : escaped;
      index = next;
      continue;
    }
    const named = /^\[([:.=])[^]*?\1\]/u.exec(source.slice(index))?.[0];
    result += named ?? character;
    index += named?.length ?? 1;
  }
  return [result, index];
}

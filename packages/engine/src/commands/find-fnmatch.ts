// fnmatch(3) of glibc for `find -name` and `-path`, `tree -P` and `-I` and `du --exclude`: `*`, `?`
// and bracket expressions in one text. Unlike in the shell, `*` also matches a slash and a leading
// dot. A bracket expression without its `]` is ordinary text.

/** One element of a pattern: `*`, or a test for one character. */
type Token = "star" | ((character: string) => boolean);

export type NameMatcher = (text: string) => boolean;

const CLASSES: Readonly<Record<string, RegExp>> = {
  alnum: /[\p{L}\p{Nd}]/u,
  alpha: /\p{L}/u,
  blank: /[ \t]/u,
  cntrl: /\p{Cc}/u,
  digit: /[0-9]/u,
  graph: /[^\p{Z}\p{C}]/u,
  lower: /\p{Ll}/u,
  print: /[^\p{C}]/u,
  punct: /[^\p{Z}\p{C}\p{L}\p{Nd}]/u,
  space: /\s/u,
  upper: /\p{Lu}/u,
  xdigit: /[0-9A-Fa-f]/u,
};

/** Compiles `pattern`; with `ignoreCase`, upper and lower case are the same. */
export function compileFnmatch(pattern: string, ignoreCase = false): NameMatcher {
  const fold = (text: string) => (ignoreCase ? text.toLowerCase() : text);
  const tokens = tokenize(Array.from(fold(pattern)));
  return (text) => matches(tokens, Array.from(fold(text)));
}

function tokenize(pattern: readonly string[]): readonly Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < pattern.length) {
    const character = pattern[index] ?? "";
    index++;
    if (character === "*") {
      tokens.push("star");
    } else if (character === "?") {
      tokens.push(() => true);
    } else if (character === "[") {
      const bracket = readBracket(pattern, index);
      tokens.push(bracket?.test ?? equals("["));
      index = bracket?.end ?? index;
    } else if (character === "\\") {
      const escaped = pattern[index];
      // A backslash at the end matches nothing.
      tokens.push(escaped === undefined ? () => false : equals(escaped));
      index++;
    } else {
      tokens.push(equals(character));
    }
  }
  return tokens;
}

function equals(expected: string): (character: string) => boolean {
  return (character) => character === expected;
}

/** Reads the bracket expression whose content starts at `start`. */
function readBracket(
  pattern: readonly string[],
  start: number,
): { readonly test: (character: string) => boolean; readonly end: number } | undefined {
  const negated = pattern[start] === "!" || pattern[start] === "^";
  const first = negated ? start + 1 : start;
  const tests: ((character: string) => boolean)[] = [];
  let index = first;
  while (index < pattern.length) {
    const character = pattern[index] ?? "";
    if (character === "]" && index > first) {
      const test = (tested: string) => tests.some((item) => item(tested)) !== negated;
      return { test, end: index + 1 };
    }
    const name = /^\[:([a-z]+):\]/u.exec(pattern.slice(index, index + 12).join(""))?.[1];
    if (name !== undefined) {
      const characters = CLASSES[name];
      tests.push((tested) => characters?.test(tested) === true);
      index += name.length + 4;
      continue;
    }
    if (character === "\\" && index + 1 < pattern.length) {
      index++;
    }
    const from = pattern[index] ?? "";
    const to = pattern[index + 2];
    if (pattern[index + 1] === "-" && to !== undefined && to !== "]") {
      tests.push(
        (tested) => codePoint(from) <= codePoint(tested) && codePoint(tested) <= codePoint(to),
      );
      index += 3;
    } else {
      tests.push(equals(from));
      index++;
    }
  }
  return undefined;
}

function codePoint(character: string): number {
  return character.codePointAt(0) ?? 0;
}

/** Matches all of `text`; a `*` goes back only to the latest one, so the time stays bounded. */
function matches(tokens: readonly Token[], text: readonly string[]): boolean {
  let token = 0;
  let position = 0;
  let star = -1;
  let starPosition = 0;
  while (position < text.length) {
    const current = tokens[token];
    if (current === "star") {
      star = token;
      starPosition = position;
      token++;
    } else if (current?.(text[position] ?? "") === true) {
      token++;
      position++;
    } else if (star !== -1) {
      starPosition++;
      token = star + 1;
      position = starPosition;
    } else {
      return false;
    }
  }
  return tokens.slice(token).every((rest) => rest === "star");
}

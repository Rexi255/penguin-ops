// Which words bash 5.2 would brace-expand (ADR 0174). The game does not simulate brace expansion
// (ADR 0046), but it must not pretend to: a word that bash would turn into several words, such as
// `{a,b}` or `{1..5}`, stops the input with a game notice, while braces that bash keeps as they
// are (`{}`, `{a}`, a lone `{`, quoted braces) stay ordinary text. The rules follow bash's
// `braces.c`:
//
// - Only unquoted braces and commas count. A brace or comma in quotes or after a backslash is
//   ordinary text, and so are the results of tildes and parameters, which brace expansion runs
//   before (`${x}` is no brace expression).
// - A brace expression is an unquoted `{` with its matching unquoted `}`; braces in between nest.
// - It expands if its text holds an unquoted comma outside the nested braces (`{a,b}`, `x{,}`),
//   or if its text is a sequence expression `x..y` or `x..y..incr`: `x` and `y` both integers or
//   both single ASCII letters, and `incr` an integer, as bash's `legal_number` reads them.
// - A brace expression that does not expand is ordinary text, but one nested in it may expand
//   (`{a{b,c}}` gives `{ab}` and `{ac}`).

import { legalNumber } from "./bash-number";
import type { WordPart } from "./lexer";

/** One character of a word for the brace scanner, and whether it was written unquoted. */
interface BraceChar {
  readonly c: string;
  readonly unquoted: boolean;
}

/** Whether bash 5.2 would brace-expand the word made of `parts`. */
export function wouldBraceExpand(parts: readonly WordPart[]): boolean {
  const chars = braceChars(parts);
  return chars.some((char, index) => isUnquoted(char, "{") && expandsAt(chars, index));
}

/** The characters of `parts`; a tilde or a parameter is one quoted placeholder. */
function braceChars(parts: readonly WordPart[]): readonly BraceChar[] {
  return parts.flatMap((part): BraceChar[] => {
    switch (part.kind) {
      case "text":
        return Array.from(part.text, (c) => ({ c, unquoted: !part.quoted }));
      case "tilde":
      case "parameter":
      case "command":
      case "arithmetic":
        return [{ c: "", unquoted: false }];
    }
  });
}

function isUnquoted(char: BraceChar | undefined, c: string): boolean {
  return char !== undefined && char.unquoted && char.c === c;
}

/** Whether the brace expression that starts with the `{` at `open` expands. */
function expandsAt(chars: readonly BraceChar[], open: number): boolean {
  let depth = 0;
  let comma = false;
  for (let index = open + 1; index < chars.length; index++) {
    const char = chars[index];
    if (isUnquoted(char, "{")) {
      depth++;
    } else if (isUnquoted(char, "}")) {
      if (depth === 0) {
        return comma || isSequence(chars.slice(open + 1, index));
      }
      depth--;
    } else if (depth === 0 && isUnquoted(char, ",")) {
      comma = true;
    }
  }
  // No matching `}`: the `{` is ordinary text.
  return false;
}

/** Whether `chars`, all unquoted, are a sequence expression `x..y` or `x..y..incr`. */
function isSequence(chars: readonly BraceChar[]): boolean {
  if (!chars.every((char) => char.unquoted)) {
    return false;
  }
  const text = chars.map((char) => char.c).join("");
  const first = text.indexOf("..");
  if (first === -1) {
    return false;
  }
  const from = text.slice(0, first);
  const rest = text.slice(first + 2);
  const second = rest.indexOf("..");
  const to = second === -1 ? rest : rest.slice(0, second);
  if (second !== -1 && legalNumber(rest.slice(second + 2)) === undefined) {
    return false;
  }
  const bothNumbers = legalNumber(from) !== undefined && legalNumber(to) !== undefined;
  const bothLetters = /^[A-Za-z]$/u.test(from) && /^[A-Za-z]$/u.test(to);
  return bothNumbers || bothLetters;
}

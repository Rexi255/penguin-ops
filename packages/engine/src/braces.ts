// Brace expansion of the shell (ADR 0191): `{a,b}` and `{1..5}` turn one word into several before
// any other expansion. The rules follow bash's `braces.c`:
//
// - Only unquoted braces and commas count. A brace or comma in quotes or after a backslash is
//   ordinary text, and so are the results of parameters and substitutions (`${x}` is no brace
//   expression).
// - A brace expression is an unquoted `{` with its matching unquoted `}`, between which a comma or
//   `..` stands outside of nested braces. A `{` without one is ordinary text (`{a}`, `{}`).
// - With a comma, each part gives a word and may hold further brace expressions. Without one, the
//   text must be a sequence `x..y` or `x..y..incr` of integers or single letters, else it stays.
// - What stands before and after the braces is part of every word: `a{b,c}d` gives `abd acd`.

import { legalNumber } from "./bash-number";
import type { WordPart } from "./lexer";

/** One character of a word, and whether it was written unquoted; or a `part` that is no text. */
interface BraceChar {
  readonly c: string;
  readonly unquoted: boolean;
  readonly part?: WordPart;
}

type BraceText = readonly BraceChar[];

/** The words would hold more characters than allowed. */
class TooLong extends Error {}

/** Counts the characters of all words, also of those in between. */
interface Limit {
  remaining: number;
}

/**
 * The words that bash makes of the word `parts`, in their order; only `parts` itself without a brace
 * expression that expands. `too-long` if they would have more than `limit` characters.
 */
export function expandBraces(
  parts: readonly WordPart[],
  limit: number,
): readonly (readonly WordPart[])[] | "too-long" {
  const text = braceText(parts);
  if (findExpression(text) === undefined) {
    return [parts];
  }
  try {
    return expand(text, { remaining: limit }).map(wordParts);
  } catch (failure) {
    if (failure instanceof TooLong) {
      return "too-long";
    }
    throw failure;
  }
}

function braceText(parts: readonly WordPart[]): BraceText {
  return parts.flatMap((part): BraceChar[] => {
    switch (part.kind) {
      case "text":
        return part.text === ""
          ? [{ c: "", unquoted: false, part }]
          : Array.from(part.text, (c) => ({ c, unquoted: !part.quoted }));
      case "tilde":
        // Tildes expand after the braces: `~{alice,bob}` is `~alice ~bob`.
        return Array.from(`~${part.user}`, (c) => ({ c, unquoted: true }));
      case "parameter":
      case "command":
      case "arithmetic":
        return [{ c: "", unquoted: false, part }];
    }
  });
}

/**
 * The parts of an expanded word. A tilde at its start is a tilde prefix again, but one after
 * `name=` no longer is: `export dir=~/{a,b}` keeps the tilde.
 */
function wordParts(text: BraceText): readonly WordPart[] {
  const parts: WordPart[] = [];
  let start = 0;
  if (isUnquoted(text[0], "~")) {
    const slash = text.findIndex((char) => isUnquoted(char, "/"));
    const end = slash === -1 ? text.length : slash;
    const prefix = text.slice(1, end);
    if (prefix.every(({ unquoted }) => unquoted)) {
      parts.push({ kind: "tilde", user: plain(prefix) });
      start = end;
    }
  }
  for (const { c, unquoted, part } of text.slice(start)) {
    const last = parts.at(-1);
    if (part !== undefined) {
      parts.push(part);
    } else if (last?.kind === "text" && last.quoted === !unquoted) {
      parts[parts.length - 1] = { ...last, text: last.text + c };
    } else {
      parts.push({ kind: "text", text: c, quoted: !unquoted });
    }
  }
  return parts;
}

function isUnquoted(char: BraceChar | undefined, c: string): boolean {
  return char !== undefined && char.unquoted && char.c === c;
}

function plain(text: BraceText): string {
  return text.map(({ c }) => c).join("");
}

/**
 * `brace_gobbler`: the index of the next unquoted `wanted` at or after `from`, outside of the braces
 * that start there. A `}` only counts after a comma or `..`.
 */
function find(text: BraceText, from: number, wanted: "{" | "}" | ","): number | undefined {
  let level = 0;
  let hasSeparator = wanted !== "}";
  for (let index = from; index < text.length; index++) {
    const char = text[index];
    if (isUnquoted(char, wanted) && level === 0 && hasSeparator) {
      // `{}` at the start of a word, as `find -exec` uses it, is ordinary text.
      if (wanted !== "{" || index > 0 || !isUnquoted(text[1], "}")) {
        return index;
      }
    } else if (isUnquoted(char, "{")) {
      level++;
    } else if (isUnquoted(char, "}")) {
      level = Math.max(level - 1, 0);
    } else if (level === 0 && isSeparator(text, index)) {
      hasSeparator = true;
    }
  }
  return undefined;
}

/** Whether a comma stands at `index`, or `..` with something after it. */
function isSeparator(text: BraceText, index: number): boolean {
  return (
    isUnquoted(text[index], ",") ||
    (isUnquoted(text[index], ".") &&
      isUnquoted(text[index + 1], ".") &&
      !isUnquoted(text[index + 2], "}"))
  );
}

/** The first brace expression in `text`, as the indexes of its braces. */
function findExpression(
  text: BraceText,
): { readonly open: number; readonly close: number } | undefined {
  let open = find(text, 0, "{");
  while (open !== undefined) {
    const close = find(text, open + 1, "}");
    if (close !== undefined) {
      return { open, close };
    }
    open = find(text, open + 1, "{");
  }
  return undefined;
}

/** `brace_expand`: the words of `text`. */
function expand(text: BraceText, limit: Limit): readonly BraceText[] {
  const expression = findExpression(text);
  if (expression === undefined) {
    return [text];
  }
  const { open, close } = expression;
  const inner = text.slice(open + 1, close);
  const middles = inner.some((char) => isUnquoted(char, ","))
    ? commaParts(inner).flatMap((part) => expand(part, limit))
    : (sequence(inner, limit) ?? [text.slice(open, close + 1)]);
  const before = text.slice(0, open);
  const ends = expand(text.slice(close + 1), limit);
  const words: BraceText[] = [];
  for (const middle of middles) {
    for (const end of ends) {
      take(limit, before.length + middle.length + end.length + 1);
      words.push([...before, ...middle, ...end]);
    }
  }
  return words;
}

function take(limit: Limit, length: number): void {
  limit.remaining -= length;
  if (limit.remaining < 0) {
    throw new TooLong();
  }
}

/** Splits `text` at its commas outside of nested braces. */
function commaParts(text: BraceText): readonly BraceText[] {
  const parts: BraceText[] = [];
  let start = 0;
  for (;;) {
    const comma = find(text, start, ",");
    parts.push(text.slice(start, comma));
    if (comma === undefined) {
      return parts;
    }
    start = comma + 1;
  }
}

/** `expand_seqterm`: the terms of the sequence `x..y` or `x..y..incr`, if `inner` is one. */
function sequence(inner: BraceText, limit: Limit): readonly BraceText[] | undefined {
  if (!inner.every(({ unquoted }) => unquoted)) {
    return undefined;
  }
  const text = plain(inner);
  const [, from = "", to = "", step = "1"] = /^(.*?)\.\.(.*?)(?:\.\.(.+))?$/su.exec(text) ?? [];
  const increment = legalNumber(step);
  if (increment === undefined) {
    return undefined;
  }
  if (/^[A-Za-z]$/u.test(from) && /^[A-Za-z]$/u.test(to)) {
    const codes = [from, to].map((letter) => BigInt(letter.charCodeAt(0)));
    return numbers(codes[0] ?? 0n, codes[1] ?? 0n, increment, 1, limit).map((code) => {
      const c = String.fromCharCode(Number(code));
      // Between `Z` and `a` is a backslash, which quotes the end of its word and so disappears.
      return c === "\\"
        ? [{ c: "", unquoted: false, part: { kind: "text", text: "", quoted: true } }]
        : [{ c, unquoted: /[A-Za-z]/u.test(c) }];
    });
  }
  const first = legalNumber(from);
  const last = legalNumber(to);
  if (first === undefined || last === undefined) {
    return undefined;
  }
  const isPadded = [from, to].some((number) => /^-?0\d/u.test(number));
  const width = isPadded ? Math.max(from.length, to.length) : 0;
  return numbers(first, last, increment, Math.max(width, 1), limit).map((number) =>
    Array.from(padded(number, width), (c) => ({ c, unquoted: true })),
  );
}

/** The numbers from `first` to `last`; the sign of `increment` does not count, and 0 means 1. */
function numbers(
  first: bigint,
  last: bigint,
  increment: bigint,
  width: number,
  limit: Limit,
): readonly bigint[] {
  const size = increment < 0n ? -increment : increment;
  const step = size === 0n ? 1n : size;
  const distance = first < last ? last - first : first - last;
  const count = distance / step + 1n;
  if (count * BigInt(width) > BigInt(limit.remaining)) {
    throw new TooLong();
  }
  const signed = first <= last ? step : -step;
  return Array.from({ length: Number(count) }, (_, index) => first + signed * BigInt(index));
}

/** `number` with zeros in front up to `width` characters, the sign included. */
function padded(number: bigint, width: number): string {
  return number < 0n
    ? `-${String(-number).padStart(width - 1, "0")}`
    : String(number).padStart(width, "0");
}

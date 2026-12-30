// What the operators of `${name…}` do to a text (ADR 0191): remove a pattern at the start or the end,
// replace a pattern, cut out a part, and change the case. The expansion of the operands is in
// `expand.ts`.

import { type PatternChar, type TextPattern, compileTextPattern, matchEnd } from "./glob";

/** Which match a replacement takes: the first, all, or one at the start or the end. */
export type ReplaceScope = "first" | "all" | "start" | "end";

/** `${name#pattern}`, `##`, `%` and `%%`: `value` without the match at its start or end. */
export function removeMatch(
  value: string,
  pattern: readonly PatternChar[],
  side: "start" | "end",
  longest: boolean,
  budget: MatchSteps,
): string {
  const characters = Array.from(value);
  const compiled = compileTextPattern(pattern);
  if (side === "start") {
    const end = matchEnd(compiled, characters, 0, longest, budget);
    return end === undefined ? value : characters.slice(end).join("");
  }
  // A match at the end is one at the start of the reversed text.
  const reversed = characters.toReversed();
  const end = matchEnd(compiled.toReversed(), reversed, 0, longest, budget);
  return end === undefined ? value : characters.slice(0, characters.length - end).join("");
}

/** How many steps the patterns of one input may still take. */
export interface MatchSteps {
  remaining: number;
}

/**
 * `${name/pattern/replacement}`: replaces the longest match at the first place that has one, or all
 * of them. An unquoted `&` in the replacement stands for the match. `undefined` if the result would
 * be longer than `maximum` characters.
 */
export function replaceMatches(
  value: string,
  pattern: readonly PatternChar[],
  replacement: readonly PatternChar[],
  scope: ReplaceScope,
  budget: MatchSteps,
  maximum: number,
): string | undefined {
  if (pattern.length === 0 && (scope === "first" || scope === "all")) {
    return value;
  }
  const characters = Array.from(value);
  const compiled = compileTextPattern(pattern);
  const replaced = (start: number, end: number) =>
    withMatch(replacement, characters.slice(start, end).join(""));
  if (scope === "start") {
    const end = matchEnd(compiled, characters, 0, true, budget);
    return end === undefined ? value : replaced(0, end) + characters.slice(end).join("");
  }
  if (scope === "end") {
    const length = matchEnd(compiled.toReversed(), characters.toReversed(), 0, true, budget);
    const start = characters.length - (length ?? 0);
    return length === undefined
      ? value
      : characters.slice(0, start).join("") + replaced(start, characters.length);
  }
  const parts: string[] = [];
  let position = 0;
  let length = 0;
  // An empty text has one place, too.
  while (position < characters.length || (position === 0 && characters.length === 0)) {
    const end = matchEnd(compiled, characters, position, true, budget);
    if (end === undefined) {
      parts.push(characters[position] ?? "");
      position++;
      continue;
    }
    const text = replaced(position, end);
    length += text.length;
    if (length > maximum) {
      return undefined;
    }
    parts.push(text);
    if (end === position) {
      parts.push(characters[position] ?? "");
    }
    position = Math.max(end, position + 1);
    if (scope === "first") {
      break;
    }
  }
  return parts.join("") + characters.slice(position).join("");
}

/** The text of a replacement for `match`; `\&` from an expansion is an ordinary `&`. */
function withMatch(replacement: readonly PatternChar[], match: string): string {
  let text = "";
  for (let index = 0; index < replacement.length; index++) {
    const { c = "", quoted = true } = replacement[index] ?? {};
    if (!quoted && c === "\\" && replacement[index + 1]?.c === "&") {
      text += "&";
      index++;
    } else {
      text += !quoted && c === "&" ? match : c;
    }
  }
  return text;
}

/** The part of a list from `offset` on, `length` items long; "negative" for a length below 0. */
export function slice<T>(
  items: readonly T[],
  offset: bigint,
  length: bigint | undefined,
): readonly T[] | "negative" {
  const count = BigInt(items.length);
  const start = offset < 0n ? count + offset : offset;
  if (start < 0n || start > count) {
    return [];
  }
  // A negative length counts from the end.
  const end = length === undefined ? count : length < 0n ? count + length : start + length;
  return end < start ? "negative" : items.slice(Number(start), Number(end > count ? count : end));
}

/**
 * `${name^pattern}`, `^^`, `,` and `,,`: changes the case of the first or of all characters that
 * match `pattern`; without a pattern, every character does.
 */
export function changeCase(
  value: string,
  pattern: readonly PatternChar[] | undefined,
  to: "upper" | "lower",
  all: boolean,
  budget: MatchSteps,
): string {
  const compiled: TextPattern | undefined =
    pattern === undefined || pattern.length === 0 ? undefined : compileTextPattern(pattern);
  return Array.from(value, (c, index) => {
    const applies =
      (all || index === 0) &&
      (compiled === undefined || matchEnd(compiled, [c], 0, true, budget) === 1);
    if (!applies) {
      return c;
    }
    const changed = to === "upper" ? c.toUpperCase() : c.toLowerCase();
    // Like towupper(3), which knows no change that makes more than one character of one ("ß").
    return Array.from(changed).length === 1 ? changed : c;
  }).join("");
}

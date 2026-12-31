// The text in the editor of nano (ADR 0195): its lines, places in it, and the steps between them.
// Every function is pure. A place is a line and an offset in it (UTF-16 code units); a column is
// a place on the screen, where a tab reaches to the next multiple of eight and a control
// character takes two cells (`^A`).

import { displayWidth } from "./display-width";

/** nano's `tabsize`. */
const TAB_SIZE = 8;

/** A place in the text: the line `y` and the offset `x` in it, both from 0. */
export interface Place {
  readonly y: number;
  readonly x: number;
}

/**
 * The lines of the text of a file. As in nano, the last line is always empty (its "magic line"),
 * so a text without a line break at its end gets one.
 */
export function linesOf(text: string): readonly string[] {
  const lines = text.split("\n");
  return lines.at(-1) === "" ? lines : [...lines, ""];
}

/** How many lines nano says a text has: the empty line at the end does not count. */
export function countLines(lines: readonly string[]): number {
  return lines.length - 1;
}

/** "1 line" or "3 lines". */
export function lineCountText(count: number): string {
  return `${String(count)} ${count === 1 ? "line" : "lines"}`;
}

/** The line `y`, or an empty one beyond the end. */
export function lineAt(lines: readonly string[], y: number): string {
  return lines[y] ?? "";
}

/** The offset after the character at `x`, with the marks that combine with it. */
export function nextOffset(line: string, x: number): number {
  let next = x + characterAt(line, x).length;
  while (next < line.length && cellsOf(characterAt(line, next), 0) === 0) {
    next += characterAt(line, next).length;
  }
  return next;
}

/** The offset of the character before `x`, with the marks that combine with it. */
export function previousOffset(line: string, x: number): number {
  let before = 0;
  for (let offset = 0; offset < x; offset = nextOffset(line, offset)) {
    before = offset;
  }
  return before;
}

/** The character at `x`, a surrogate pair as a whole; "" at the end of the line. */
export function characterAt(line: string, x: number): string {
  const code = line.codePointAt(x);
  return code === undefined ? "" : String.fromCodePoint(code);
}

/** How a character looks on the screen at `column`: a tab as spaces, `\u0001` as `^A`. */
export function shownCharacter(character: string, column: number): string {
  if (character === "\t") {
    return " ".repeat(TAB_SIZE - (column % TAB_SIZE));
  }
  const code = character.charCodeAt(0);
  if (code < 0x20 || code === 0x7f) {
    return `^${code === 0x7f ? "?" : String.fromCharCode(code + 0x40)}`;
  }
  return character;
}

/** How many cells a character takes at `column`. */
export function cellsOf(character: string, column: number): number {
  return displayWidth(shownCharacter(character, column));
}

/** The column of the offset `x` in `line`. */
export function columnOf(line: string, x: number): number {
  let column = 0;
  for (const character of line.slice(0, x)) {
    column += cellsOf(character, column);
  }
  return column;
}

/** The offset of the character that covers `column`, or the end of a shorter line. */
export function offsetAt(line: string, column: number): number {
  let reached = 0;
  let x = 0;
  while (x < line.length) {
    const character = characterAt(line, x);
    reached += cellsOf(character, reached);
    if (reached > column) {
      break;
    }
    x += character.length;
  }
  return x;
}

/** The place one character to the right, on the next line after the end of a line. */
export function placeAfter(lines: readonly string[], { y, x }: Place): Place {
  const line = lineAt(lines, y);
  if (x < line.length) {
    return { y, x: nextOffset(line, x) };
  }
  return y < lines.length - 1 ? { y: y + 1, x: 0 } : { y, x };
}

/** The place one character to the left, at the end of the line before at the start of a line. */
export function placeBefore(lines: readonly string[], { y, x }: Place): Place {
  if (x > 0) {
    return { y, x: previousOffset(lineAt(lines, y), x) };
  }
  return y > 0 ? { y: y - 1, x: lineAt(lines, y - 1).length } : { y, x };
}

function isWordAt(lines: readonly string[], { y, x }: Place): boolean {
  return /^[\p{L}\p{N}]/u.test(characterAt(lineAt(lines, y), x));
}

function isSame(first: Place, second: Place): boolean {
  return first.y === second.y && first.x === second.x;
}

/** The start of the next word, or the end of the text. */
export function nextWord(lines: readonly string[], from: Place): Place {
  let place = from;
  let isInWord = isWordAt(lines, from);
  for (;;) {
    const next = placeAfter(lines, place);
    if (isSame(next, place)) {
      return place;
    }
    const isWord = isWordAt(lines, next);
    if (isWord && (!isInWord || next.y !== place.y)) {
      return next;
    }
    isInWord = isWord;
    place = next;
  }
}

/** The start of the word before, or the start of the text. */
export function previousWord(lines: readonly string[], from: Place): Place {
  let place = placeBefore(lines, from);
  while (!isWordAt(lines, place)) {
    const before = placeBefore(lines, place);
    if (isSame(before, place)) {
      return place;
    }
    place = before;
  }
  while (place.x > 0 && isWordAt(lines, placeBefore(lines, place))) {
    place = placeBefore(lines, place);
  }
  return place;
}

/** A changed text and where the cursor is in it. */
export interface Edit extends Place {
  readonly lines: readonly string[];
}

/** Puts `text`, which may have several lines, at `place`; the cursor goes to its end. */
export function insertAt(lines: readonly string[], { y, x }: Place, text: string): Edit {
  const line = lineAt(lines, y);
  const added = `${line.slice(0, x)}${text}`.split("\n");
  const last = added.length - 1;
  const cursor = { y: y + last, x: lineAt(added, last).length };
  added[last] = `${lineAt(added, last)}${line.slice(x)}`;
  const changed = [...lines.slice(0, y), ...added, ...lines.slice(y + 1)];
  // Text on the last line: a new empty line follows it.
  return { lines: changed.at(-1) === "" ? changed : [...changed, ""], ...cursor };
}

/**
 * Removes the character at `place`, or at the end of a line the line break after it. `undefined`
 * if there is nothing to remove: at the end of the text, and before the empty last line, whose line
 * break belongs to the file.
 */
export function deleteAt(lines: readonly string[], { y, x }: Place): Edit | undefined {
  const line = lineAt(lines, y);
  if (x < line.length) {
    const rest = line.slice(nextOffset(line, x));
    return { lines: lines.with(y, line.slice(0, x) + rest), y, x };
  }
  const isBeforeLast = y === lines.length - 2;
  if (y === lines.length - 1 || (isBeforeLast && x !== 0)) {
    return undefined;
  }
  const joined = line + lineAt(lines, y + 1);
  return { lines: [...lines.slice(0, y), joined, ...lines.slice(y + 2)], y, x };
}

/** Where a search found its text. */
export interface Match extends Place {
  readonly length: number;
  /** Whether the search passed the end (or the start) of the text on its way. */
  readonly wrapped: boolean;
}

/**
 * The next place of `text` after `from` (before it if `backwards`), without looking at upper and
 * lower case, as nano searches by default. The search goes on at the other end of the text, and a
 * match at `from` itself comes last.
 */
export function findText(
  lines: readonly string[],
  from: Place,
  text: string,
  backwards: boolean,
): Match | undefined {
  const pattern = new RegExp(text.replace(/[\\^$.*+?()[\]{}|/]/gu, "\\$&"), "giu");
  const matches = lines.flatMap((line, y) =>
    Array.from(line.matchAll(pattern), (match) => ({ y, x: match.index, length: match[0].length })),
  );
  if (backwards) {
    matches.reverse();
  }
  const isAhead = (place: Place): boolean => {
    const distance = place.y === from.y ? place.x - from.x : place.y - from.y;
    return backwards ? distance < 0 : distance > 0;
  };
  const ahead = matches.find(isAhead);
  if (ahead !== undefined) {
    return { ...ahead, wrapped: false };
  }
  const around = matches[0];
  return around && { ...around, wrapped: true };
}

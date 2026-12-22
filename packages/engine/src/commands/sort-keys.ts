// The keys of `sort` 9.7, following `src/sort.c`: `-k POS1[,POS2]` with its ordering letters, the
// ordering options that keys without letters inherit, and the part of a line a key covers.
// Offsets in a field (`-k 1.3`) count bytes, as in Debian 13.

import type { OptionFailure } from "../command-registry";
import { localeQuote } from "../quote";
import { encodeUtf8 } from "../utf8";
import { UINTMAX_MAX } from "../xstrtol";
import { isSortBlank } from "./sort-compare";

/** The ordering letters of `-k` that are options of `sort` too. */
export type OrderingLetter = "b" | "d" | "f" | "g" | "h" | "i" | "M" | "n" | "r" | "R" | "V";

export const ORDERING_LETTERS: readonly OrderingLetter[] = [
  "b",
  "d",
  "f",
  "g",
  "h",
  "i",
  "M",
  "n",
  "R",
  "r",
  "V",
];

export function isOrderingLetter(letter: string | undefined): letter is OrderingLetter {
  return ORDERING_LETTERS.some((known) => known === letter);
}

/** How a key compares. */
export interface Ordering {
  readonly letters: ReadonlySet<OrderingLetter>;
  /** Whether blanks at the start of the first and of the last field are skipped. */
  readonly skipStartBlanks: boolean;
  readonly skipEndBlanks: boolean;
}

/** A sort key: 0-based start field and byte, and the end as sort.c's `eword` and `echar`. */
export interface SortKey extends Ordering {
  readonly startField: number;
  readonly startByte: number;
  /** `undefined` for the end of the line. */
  readonly end: { readonly field: number; readonly byte: number } | undefined;
}

/** The key of the ordering options without `-k`: the whole line. */
export function wholeLineKey(ordering: Ordering): SortKey {
  return { ...ordering, startField: 0, startByte: 0, end: undefined };
}

class KeyError extends Error {}

/** Reads the argument of `-k`, or returns sort's error for it. */
export function parseSortKey(spec: string): SortKey | OptionFailure {
  try {
    return new KeyParser(spec).parse();
  } catch (error) {
    if (error instanceof KeyError) {
      return { message: error.message, tryHelp: false };
    }
    throw error;
  }
}

class KeyParser {
  private position = 0;
  private readonly letters = new Set<OrderingLetter>();

  constructor(private readonly spec: string) {}

  parse(): SortKey {
    const startField = this.count("invalid number at field start") - 1;
    if (startField < 0) {
      this.badSpec("field number is zero");
    }
    let startByte = 0;
    if (this.accept(".")) {
      startByte = this.count("invalid number after '.'") - 1;
      if (startByte < 0) {
        this.badSpec("character offset is zero");
      }
    }
    const skipStartBlanks = this.ordering();
    let end: SortKey["end"];
    let skipEndBlanks = false;
    if (this.accept(",")) {
      const field = this.count("invalid number after ','") - 1;
      if (field < 0) {
        this.badSpec("field number is zero");
      }
      const byte = this.accept(".") ? this.count("invalid number after '.'") : 0;
      end = { field, byte };
      skipEndBlanks = this.ordering();
    }
    if (this.position < this.spec.length) {
      this.badSpec("stray character in field spec");
    }
    return { letters: this.letters, skipStartBlanks, skipEndBlanks, startField, startByte, end };
  }

  /** sort.c's `parse_field_count`; a number that is too large means "beyond every field". */
  private count(message: string): number {
    const rest = this.spec.slice(this.position);
    const digits = /^\d+/u.exec(rest)?.[0];
    if (digits === undefined) {
      throw new KeyError(`${message}: invalid count at start of ${localeQuote(rest)}`);
    }
    this.position += digits.length;
    const value = BigInt(digits);
    return Number(value > UINTMAX_MAX ? UINTMAX_MAX : value);
  }

  private accept(character: string): boolean {
    const found = this.spec[this.position] === character;
    if (found) {
      this.position++;
    }
    return found;
  }

  /** Reads ordering letters; returns whether `b` was among them. */
  private ordering(): boolean {
    let blanks = false;
    for (;;) {
      const letter = this.spec[this.position];
      if (!isOrderingLetter(letter)) {
        return blanks;
      }
      blanks ||= letter === "b";
      this.letters.add(letter);
      this.position++;
    }
  }

  private badSpec(message: string): never {
    throw new KeyError(`${message}: invalid field specification ${localeQuote(this.spec)}`);
  }
}

/** `key` with the global ordering options if it has no ordering of its own. */
export function inheritOrdering(key: SortKey, global: Ordering): SortKey {
  return key.letters.size > 0 ? key : { ...key, ...global };
}

/** The letters of orderings that cannot be combined (`-nM`), as the error names them. */
export function incompatibleLetters(key: Ordering): string | undefined {
  const has = (letter: OrderingLetter) => key.letters.has(letter);
  const exclusive = [
    has("n"),
    has("g"),
    has("h"),
    has("M"),
    has("V") || has("R") || has("d") || has("i"),
  ];
  if (exclusive.filter(Boolean).length <= 1) {
    return undefined;
  }
  const named: readonly OrderingLetter[] = ["d", "f", "g", "h", "i", "M", "n", "R", "V"];
  return named.filter((letter) => has(letter) && !(letter === "i" && has("d"))).join("");
}

/** The part of `line` that `key` covers, like sort.c's `begfield` and `limfield`. */
export function keyText(line: string, key: SortKey, separator: string | undefined): string {
  const end = key.end === undefined ? line.length : keyEnd(line, key, key.end, separator);
  let start = 0;
  for (let field = 0; field < key.startField && start < line.length; field++) {
    start = fieldEnd(line, start, separator);
    if (separator !== undefined && start < line.length) {
      start++;
    }
  }
  if (key.skipStartBlanks) {
    start = skipBlanks(line, start);
  }
  return line.slice(advanceBytes(line, start, key.startByte, "up"), end);
}

function keyEnd(
  line: string,
  key: SortKey,
  end: { readonly field: number; readonly byte: number },
  separator: string | undefined,
): number {
  let position = 0;
  const fields = end.byte === 0 ? end.field + 1 : end.field;
  for (let field = 1; field <= fields && position < line.length; field++) {
    position = fieldEnd(line, position, separator);
    if (separator !== undefined && position < line.length && (field < fields || end.byte > 0)) {
      position++;
    }
  }
  if (end.byte === 0) {
    return position;
  }
  if (key.skipEndBlanks) {
    position = skipBlanks(line, position);
  }
  return advanceBytes(line, position, end.byte, "down");
}

/** The end of the field at `start`: the next separator, or the end of the next word. */
function fieldEnd(line: string, start: number, separator: string | undefined): number {
  if (separator !== undefined) {
    const found = line.indexOf(separator, start);
    return found < 0 ? line.length : found;
  }
  let position = skipBlanks(line, start);
  while (position < line.length && !isSortBlank(line[position])) {
    position++;
  }
  return position;
}

function skipBlanks(line: string, start: number): number {
  let position = start;
  while (isSortBlank(line[position])) {
    position++;
  }
  return position;
}

/**
 * The index in `line` after `count` UTF-8 bytes from `start`. A character that the offset cuts
 * in two counts as outside the key: `up` goes to its end, `down` to its start.
 */
function advanceBytes(line: string, start: number, count: number, cut: "up" | "down"): number {
  let position = start;
  let left = count;
  while (left > 0 && position < line.length) {
    const character = String.fromCodePoint(line.codePointAt(position) ?? 0);
    const size = encodeUtf8(character).length;
    if (size > left && cut === "down") {
      return position;
    }
    left -= size;
    position += character.length;
  }
  return position;
}

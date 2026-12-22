// The two strings of `tr` 9.7, following `src/tr.c`: escapes (`\n`, `\\`, `\101`), ranges
// (`a-z`), classes (`[:upper:]`), `[=c=]` and, in the second string, repeats (`[c*n]`, `[c*]`).
// tr works on bytes in Debian 13, so a character outside ASCII is two to four of them.

import { localeQuote } from "../quote";
import { toByteString } from "./text-input";

/** One element of a string: its bytes and what kind of element they come from. */
export type SetElement =
  | { readonly kind: "characters"; readonly codes: readonly number[] }
  | { readonly kind: "class"; readonly name: string; readonly codes: readonly number[] }
  | { readonly kind: "equivalence"; readonly codes: readonly number[] }
  /** `[c*n]`; a count of `undefined` fills up to the length of the first string. */
  | { readonly kind: "repeat"; readonly code: number; readonly count: number | undefined };

/** The error of an invalid string, whose message `tr` writes before it exits. */
export class SetError extends Error {}

/** The number of byte values. */
export const BYTE_VALUES = 256;

/** The longest repeat the game writes out; longer than any set of bytes. */
const MAX_REPEAT = 65_536;

const CLASS_PATTERNS: ReadonlyMap<string, RegExp> = new Map([
  ["alnum", /[A-Za-z0-9]/u],
  ["alpha", /[A-Za-z]/u],
  ["blank", /[ \t]/u],
  ["cntrl", /[^ -~\u0080-\u00ff]/u],
  ["digit", /[0-9]/u],
  ["graph", /[!-~]/u],
  ["lower", /[a-z]/u],
  ["print", /[ -~]/u],
  ["punct", /[!-/:-@[-`{-~]/u],
  ["space", /[\t-\r ]/u],
  ["upper", /[A-Z]/u],
  ["xdigit", /[0-9A-Fa-f]/u],
]);

const NAMED_ESCAPES: ReadonlyMap<string, number> = new Map([
  ["a", 7],
  ["b", 8],
  ["f", 12],
  ["n", 10],
  ["r", 13],
  ["t", 9],
  ["v", 11],
  ["\\", 92],
]);

/** A byte of a string after its escapes were read; an escaped one has no special meaning. */
interface SetCharacter {
  readonly code: number;
  readonly escaped: boolean;
}

/** tr.c's `unquote`: reads the escapes of `text`; `warn` gets its warnings. */
function readEscapes(text: string, warn: (message: string) => void): readonly SetCharacter[] {
  const bytes = toByteString(text);
  const characters: SetCharacter[] = [];
  for (let index = 0; index < bytes.length; index++) {
    if (bytes[index] !== "\\") {
      characters.push({ code: bytes.charCodeAt(index), escaped: false });
      continue;
    }
    index++;
    const next = bytes[index];
    if (next === undefined) {
      warn("warning: an unescaped backslash at end of string is not portable");
      characters.push({ code: 92, escaped: false });
      break;
    }
    let octal = /^[0-7]{1,3}/u.exec(bytes.slice(index))?.[0];
    if (octal === undefined) {
      const code = NAMED_ESCAPES.get(next) ?? next.charCodeAt(0);
      characters.push({ code, escaped: true });
      continue;
    }
    if (parseInt(octal, 8) >= BYTE_VALUES) {
      warn(
        `warning: the ambiguous octal escape \\${octal} is being\n\tinterpreted as the 2-byte ` +
          `sequence \\0${octal.slice(0, 2)}, ${octal.slice(2)}`,
      );
      octal = octal.slice(0, 2);
    }
    characters.push({ code: parseInt(octal, 8), escaped: true });
    index += octal.length - 1;
  }
  return characters;
}

/** tr.c's `parse_str`: the elements of `text`. Throws a SetError for an invalid string. */
export function parseSet(text: string, warn: (message: string) => void): readonly SetElement[] {
  const characters = readEscapes(text, warn);
  const plain = (index: number, character: string): boolean => {
    const found = characters[index];
    return found !== undefined && !found.escaped && found.code === character.charCodeAt(0);
  };
  const codeAt = (index: number) => characters[index]?.code ?? 0;
  const elements: SetElement[] = [];
  let index = 0;
  while (index + 2 < characters.length) {
    if (plain(index, "[")) {
      const construct = readNamed(characters, index, plain) ?? readRepeat(characters, index, plain);
      if (construct !== undefined) {
        elements.push(construct.element);
        index = construct.next;
        continue;
      }
    }
    if (plain(index + 1, "-")) {
      elements.push(range(codeAt(index), codeAt(index + 2)));
      index += 3;
    } else {
      elements.push({ kind: "characters", codes: [codeAt(index)] });
      index++;
    }
  }
  for (; index < characters.length; index++) {
    elements.push({ kind: "characters", codes: [codeAt(index)] });
  }
  return elements;
}

interface Construct {
  readonly element: SetElement;
  readonly next: number;
}

type IsPlain = (index: number, character: string) => boolean;

function textOf(characters: readonly SetCharacter[]): string {
  return characters.map(({ code }) => String.fromCharCode(code)).join("");
}

/** Reads `[:class:]` or `[=c=]` at `start`. */
function readNamed(
  characters: readonly SetCharacter[],
  start: number,
  plain: IsPlain,
): Construct | undefined {
  const delimiter = [":", "="].find((candidate) => plain(start + 1, candidate));
  if (delimiter === undefined) {
    return undefined;
  }
  let close = start + 2;
  while (close + 1 < characters.length && !(plain(close, delimiter) && plain(close + 1, "]"))) {
    close++;
  }
  if (close + 1 >= characters.length) {
    return undefined;
  }
  const operand = textOf(characters.slice(start + 2, close));
  const next = close + 2;
  if (operand === "") {
    throw new SetError(
      delimiter === ":"
        ? "missing character class name '[::]'"
        : "missing equivalence class character '[==]'",
    );
  }
  // `[:*]` and `[=*3]` are repeats, even if a closing delimiter follows later.
  const isRepeat = /^\*\d*\]/u.test(textOf(characters.slice(start + 2)));
  if (delimiter === ":") {
    const pattern = CLASS_PATTERNS.get(operand);
    if (pattern !== undefined) {
      const codes = allBytes().filter((code) => pattern.test(String.fromCharCode(code)));
      return { element: { kind: "class", name: operand, codes }, next };
    }
    if (isRepeat) {
      return undefined;
    }
    throw new SetError(`invalid character class ${localeQuote(operand)}`);
  }
  if (operand.length === 1) {
    return { element: { kind: "equivalence", codes: [operand.charCodeAt(0)] }, next };
  }
  if (isRepeat) {
    return undefined;
  }
  throw new SetError(`${operand}: equivalence class operand must be a single character`);
}

/** Reads `[c*n]` or `[c*]` at `start`. */
function readRepeat(
  characters: readonly SetCharacter[],
  start: number,
  plain: IsPlain,
): Construct | undefined {
  if (!plain(start + 2, "*")) {
    return undefined;
  }
  let close = start + 3;
  while (characters[close]?.escaped === false && !plain(close, "]")) {
    close++;
  }
  if (!plain(close, "]")) {
    return undefined;
  }
  const digits = textOf(characters.slice(start + 3, close));
  const octal = digits.startsWith("0");
  if (!(octal ? /^[0-7]*$/u : /^\d*$/u).test(digits)) {
    throw new SetError(`invalid repeat count ${localeQuote(digits)} in [c*n] construct`);
  }
  const count = digits === "" ? 0 : parseInt(digits, octal ? 8 : 10);
  return {
    element: {
      kind: "repeat",
      code: characters[start + 1]?.code ?? 0,
      count: count === 0 ? undefined : Math.min(count, MAX_REPEAT),
    },
    next: close + 1,
  };
}

function range(first: number, last: number): SetElement {
  if (first > last) {
    throw new SetError(
      `range-endpoints of '${printable(first)}-${printable(last)}' are in reverse collating ` +
        "sequence order",
    );
  }
  const codes = Array.from({ length: last - first + 1 }, (_, offset) => first + offset);
  return { kind: "characters", codes };
}

function printable(code: number): string {
  return code >= 0x20 && code < 0x7f
    ? String.fromCharCode(code)
    : `\\${code.toString(8).padStart(3, "0")}`;
}

export function allBytes(): number[] {
  return Array.from({ length: BYTE_VALUES }, (_, code) => code);
}

/** The number of bytes `element` stands for, without `[c*]`. */
export function elementLength(element: SetElement): number {
  return element.kind === "repeat" ? (element.count ?? 0) : element.codes.length;
}

/** All bytes of `elements` in order; a `[c*]` stands for `fill` bytes. */
export function expandSet(elements: readonly SetElement[], fill = 0): number[] {
  return elements.flatMap((element) =>
    element.kind === "repeat"
      ? Array.from({ length: element.count ?? fill }, () => element.code)
      : element.codes,
  );
}

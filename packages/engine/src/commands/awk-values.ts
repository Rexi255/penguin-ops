// The values of `awk` (mawk 1.3.4) and how they become numbers and text. mawk works on bytes, so
// every string in the interpreter holds one character for each byte of the UTF-8 text:
// `length("ä")` is 2 and `%5s` counts bytes. `toBytes` and `fromBytes` convert at the edges.

import { decodeUtf8, encodeUtf8 } from "../utf8";
import {
  formatLongDouble,
  isFloatConversion,
  longDouble,
  type LongDouble,
  padNumber,
} from "./printf-float";

/**
 * Text from outside the program: a field, a line of `getline`, an element of `split`, a variable
 * of the command line. If it looks like a number, it compares as one.
 */
export class InputText {
  /** Not a number for a text that is not only a number; missing until it is needed. */
  private parsed: number | undefined;

  constructor(readonly text: string) {}

  /** The number the whole text stands for, or `undefined` if it is not only a number. */
  get number(): number | undefined {
    this.parsed ??= NUMERIC_TEXT.test(this.text) ? textToNumber(this.text) : Number.NaN;
    return Number.isNaN(this.parsed) ? undefined : this.parsed;
  }
}

/** A value; `undefined` is a variable without one, which is both 0 and the empty text. */
export type AwkValue = number | string | InputText | undefined;

const NUMERIC_TEXT =
  /^[ \t\n\v\f\r]*[-+]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][-+]?[0-9]+)?[ \t\n\v\f\r]*$/u;
const NUMBER_PREFIX = /^[ \t\n\v\f\r]*([-+]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][-+]?[0-9]+)?)/u;

/** Text whose characters are all bytes that stand for themselves in UTF-8. */
// eslint-disable-next-line no-control-regex
const ASCII = /^[\x00-\x7f]*$/u;

/** The UTF-8 bytes of `text` as a string with one character for each byte. */
export function toBytes(text: string): string {
  if (ASCII.test(text)) {
    return text;
  }
  const parts: string[] = [];
  for (const byte of encodeUtf8(text)) {
    parts.push(String.fromCharCode(byte));
  }
  return parts.join("");
}

/** The text of the bytes in `bytes`, or `undefined` if they are not valid UTF-8. */
export function fromBytes(bytes: string): string | undefined {
  return ASCII.test(bytes)
    ? bytes
    : decodeUtf8(Array.from(bytes, (character) => character.charCodeAt(0)));
}

/** The number at the start of `text`, or 0. */
export function textToNumber(text: string): number {
  return Number(NUMBER_PREFIX.exec(text)?.[1] ?? 0);
}

export function toNumber(value: AwkValue): number {
  if (typeof value === "number") {
    return value;
  }
  return value === undefined ? 0 : textToNumber(typeof value === "string" ? value : value.text);
}

/** `value` as text; numbers that are not whole use `format` (`CONVFMT` or `OFMT`). */
export function toText(value: AwkValue, format: string): string {
  if (typeof value === "string") {
    return value;
  }
  if (value === undefined) {
    return "";
  }
  return typeof value === "number" ? numberToText(value, format) : value.text;
}

/** mawk's `do_to_S`: whole numbers that fit into a `long` have no decimal point or exponent. */
export function numberToText(value: number, format: string): string {
  if (Number.isInteger(value) && Math.abs(value) < 2 ** 63) {
    return String(BigInt(value));
  }
  const text = formatAwk(format, [value], "%.6g");
  return text.kind === "text" ? text.text : String(value);
}

export function isTrue(value: AwkValue): boolean {
  if (typeof value === "number") {
    return value !== 0;
  }
  if (value instanceof InputText) {
    return value.number === undefined ? value.text !== "" : value.number !== 0;
  }
  return value !== undefined && value !== "";
}

/** Less than 0, 0 or more than 0: as numbers if both sides are or look like numbers. */
export function compareValues(left: AwkValue, right: AwkValue, format: string): number {
  const a = numeric(left);
  const b = numeric(right);
  if (a !== undefined && b !== undefined) {
    return a - b;
  }
  const textA = toText(left, format);
  const textB = toText(right, format);
  return textA < textB ? -1 : textA > textB ? 1 : 0;
}

function numeric(value: AwkValue): number | undefined {
  if (value instanceof InputText) {
    return value.number;
  }
  return value === undefined ? 0 : typeof value === "number" ? value : undefined;
}

/** The result of `printf`: its text, or what is wrong with the format. */
export type Formatted =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "too-few-arguments" }
  | { readonly kind: "improper-conversion"; readonly number: number }
  | { readonly kind: "too-long" };

/** The largest width or precision; more is more output than the game shows. */
const MAX_WIDTH = 65_536;

const CONVERSION = /%([-+ #0]*)(\*|[0-9]*)(?:\.(\*|[0-9]*))?(?:hh|h|ll|l|L|j|z|t)?([^]|$)/gu;

/** `printf(format, ...values)` of awk. */
export function formatAwk(
  format: string,
  values: readonly AwkValue[],
  numberFormat: string,
): Formatted {
  let next = 0;
  let conversions = 0;
  let failure: Formatted | undefined;
  const take = (): AwkValue => {
    if (next >= values.length) {
      failure ??= { kind: "too-few-arguments" };
    }
    return values[next++];
  };
  const text = format.replace(
    CONVERSION,
    (all: string, flags: string, width: string, precision: string | undefined, type: string) => {
      if (type === "%") {
        return "%";
      }
      conversions++;
      if (type === "" || !"cdiouxXeEfFgGs".includes(type)) {
        failure ??= { kind: "improper-conversion", number: conversions };
        return all;
      }
      let spec = { flags, width: 0, precision: undefined as number | undefined };
      const wide = width === "*" ? Math.trunc(toNumber(take())) : Number(width);
      spec = { ...spec, width: Math.abs(wide), flags: wide < 0 ? `${flags}-` : flags };
      if (precision !== undefined) {
        const digits = precision === "*" ? Math.trunc(toNumber(take())) : Number(precision);
        spec = { ...spec, precision: digits < 0 ? undefined : digits };
      }
      if (spec.width > MAX_WIDTH || (spec.precision ?? 0) > MAX_WIDTH) {
        failure ??= { kind: "too-long" };
        return all;
      }
      return convert(type, take(), spec, numberFormat);
    },
  );
  return failure ?? { kind: "text", text };
}

interface Spec {
  readonly flags: string;
  readonly width: number;
  readonly precision: number | undefined;
}

function convert(type: string, value: AwkValue, spec: Spec, numberFormat: string): string {
  const pad = (text: string): string =>
    spec.flags.includes("-") ? text.padEnd(spec.width) : text.padStart(spec.width);
  if (type === "s") {
    return pad(toText(value, numberFormat).slice(0, spec.precision));
  }
  if (type === "c") {
    return pad(
      typeof value === "number"
        ? String.fromCharCode(Number(BigInt.asUintN(8, toLong(value))))
        : // The empty text has only the NUL at its end.
          toText(value, numberFormat).slice(0, 1) || "\0",
    );
  }
  const number = toNumber(value);
  if (isFloatConversion(type)) {
    return formatLongDouble(toLongDouble(number), type, spec);
  }
  const signed = type === "d" || type === "i";
  const long = toLong(number);
  let digits: string;
  if (signed) {
    digits = String(long < 0n ? -long : long);
  } else {
    const unsigned = BigInt.asUintN(64, number >= 2 ** 63 ? toUnsignedLong(number) : long);
    digits = unsigned.toString(type === "o" ? 8 : type === "u" ? 10 : 16);
    digits = type === "X" ? digits.toUpperCase() : digits;
    if (spec.flags.includes("#") && unsigned !== 0n) {
      digits = type === "o" ? `0${digits}` : type === "u" ? digits : `0${type}${digits}`;
    }
  }
  if (spec.precision !== undefined) {
    digits = spec.precision === 0 && digits === "0" ? "" : digits.padStart(spec.precision, "0");
  }
  const flags = signed ? spec.flags : spec.flags.replace(/[+ ]/gu, "");
  return padNumber(digits, signed && long < 0n, { ...spec, flags }, spec.precision === undefined);
}

/** mawk's `d_to_L`: the whole part, limited to what a `long` holds. */
function toLong(value: number): bigint {
  if (Number.isNaN(value) || value <= -(2 ** 63)) {
    return -(2n ** 63n);
  }
  return value >= 2 ** 63 ? 2n ** 63n - 1n : BigInt(Math.trunc(value));
}

function toUnsignedLong(value: number): bigint {
  return value >= 2 ** 64 ? 2n ** 64n - 1n : BigInt(Math.trunc(value));
}

/** The exact value of a `double`. Not a number is negative, as 0/0 is on x86-64. */
function toLongDouble(value: number): LongDouble {
  if (Number.isNaN(value)) {
    return { kind: "nan", negative: true };
  }
  const negative = value < 0 || Object.is(value, -0);
  if (!Number.isFinite(value)) {
    return { kind: "infinite", negative };
  }
  let mantissa = Math.abs(value);
  let shift = 0;
  while (!Number.isInteger(mantissa)) {
    mantissa *= 2;
    shift++;
  }
  return longDouble(BigInt(mantissa), 1n << BigInt(shift), negative);
}

// The numbers of `bc`: decimal fractions of any size with a scale, the number of digits after
// the point, and the rules of GNU bc 1.07 for the scale of every result. Nothing is rounded;
// digits beyond the scale are cut off.

/** The number `digits / 10 ** scale`. */
export interface BcNumber {
  readonly digits: bigint;
  readonly scale: number;
}

export const ZERO: BcNumber = { digits: 0n, scale: 0 };
export const ONE: BcNumber = { digits: 1n, scale: 0 };

/** The characters of a line of output, without the `\` at its end. */
const LINE_WIDTH = 68;

export const powerOfTen = (exponent: number): bigint => 10n ** BigInt(exponent);

const absolute = (value: bigint): bigint => (value < 0n ? -value : value);

export function fromInteger(value: number | bigint): BcNumber {
  return { digits: BigInt(value), scale: 0 };
}

/** `value` with exactly `scale` digits after the point; further digits are cut off. */
export function withScale({ digits, scale }: BcNumber, wanted: number): BcNumber {
  return wanted >= scale
    ? { digits: digits * powerOfTen(wanted - scale), scale: wanted }
    : { digits: digits / powerOfTen(scale - wanted), scale: wanted };
}

/** The whole part of `value`. */
export function integerPart(value: BcNumber): bigint {
  return withScale(value, 0).digits;
}

export function compare(a: BcNumber, b: BcNumber): number {
  const { digits } = subtract(a, b);
  return digits < 0n ? -1 : digits > 0n ? 1 : 0;
}

export function negate({ digits, scale }: BcNumber): BcNumber {
  return { digits: -digits, scale };
}

export function add(a: BcNumber, b: BcNumber): BcNumber {
  const scale = Math.max(a.scale, b.scale);
  return { digits: withScale(a, scale).digits + withScale(b, scale).digits, scale };
}

export function subtract(a: BcNumber, b: BcNumber): BcNumber {
  return add(a, negate(b));
}

export function multiply(a: BcNumber, b: BcNumber, scale: number): BcNumber {
  const exact = a.scale + b.scale;
  const product = { digits: a.digits * b.digits, scale: exact };
  return withScale(product, Math.min(exact, Math.max(scale, a.scale, b.scale)));
}

/** `a / b` with `scale` digits; `b` is not 0. */
export function divide(a: BcNumber, b: BcNumber, scale: number): BcNumber {
  const numerator = a.digits * powerOfTen(scale + b.scale);
  return { digits: numerator / (b.digits * powerOfTen(a.scale)), scale };
}

/** `a % b`: what is left of `a` after the division with `scale` digits. */
export function modulo(a: BcNumber, b: BcNumber, scale: number): BcNumber {
  const quotient = divide(a, b, scale);
  const wanted = Math.max(a.scale, b.scale + scale);
  return withScale(subtract(a, multiply(quotient, b, wanted)), wanted);
}

/** `base ^ exponent`; a base of 0 with a negative exponent is not allowed. */
export function power(base: BcNumber, exponent: bigint, scale: number): BcNumber {
  if (exponent === 0n) {
    return ONE;
  }
  const count = absolute(exponent);
  const exact = { digits: base.digits ** count, scale: base.scale * Number(count) };
  return exponent < 0n
    ? divide(ONE, exact, scale)
    : withScale(exact, Math.min(exact.scale, Math.max(scale, base.scale)));
}

/** The whole square root of a number that is not negative. */
export function integerRoot(value: bigint): bigint {
  if (value < 2n) {
    return value;
  }
  let root = 1n << BigInt(Math.ceil(value.toString(2).length / 2));
  for (;;) {
    const next = (root + value / root) >> 1n;
    if (next >= root) {
      return root;
    }
    root = next;
  }
}

export function squareRoot(value: BcNumber, scale: number): BcNumber {
  const wanted = Math.max(scale, value.scale);
  return { digits: integerRoot(withScale(value, 2 * wanted).digits), scale: wanted };
}

/** The value of `length()`: all digits, without zeros at the front. */
export function lengthOf({ digits, scale }: BcNumber): number {
  const count = String(absolute(digits)).length;
  return digits === 0n ? Math.max(1, scale) : Math.max(count, scale);
}

/** Reads a constant of the program in the base `base`; a digit above it counts as the highest. */
export function parseNumber(text: string, base: number): BcNumber {
  const [whole = "", fraction = ""] = text.split(".");
  const single = whole.length + fraction.length === 1;
  const read = (digits: string): bigint =>
    Array.from(digits).reduce((value, digit) => {
      const number = Number.parseInt(digit, 16);
      return value * BigInt(base) + BigInt(single ? number : Math.min(number, base - 1));
    }, 0n);
  const scale = fraction.length;
  if (base === 10) {
    return { digits: read(whole + fraction), scale };
  }
  const scaled = read(whole + fraction) * powerOfTen(scale);
  return { digits: scaled / BigInt(base) ** BigInt(scale), scale };
}

/** Writes `value` in the base `base`, without breaking lines. */
export function formatNumber(value: BcNumber, base: number): string {
  if (value.digits === 0n) {
    return "0";
  }
  const sign = value.digits < 0n ? "-" : "";
  const digits = absolute(value.digits);
  const one = powerOfTen(value.scale);
  const whole = digits / one;
  let fraction = digits % one;
  if (base === 10) {
    const point = value.scale === 0 ? "" : `.${String(fraction).padStart(value.scale, "0")}`;
    return sign + (whole === 0n ? "" : String(whole)) + point;
  }
  const bigBase = BigInt(base);
  // Above base 16 a digit is a decimal number of fixed width with a blank before it.
  const width = String(base - 1).length;
  const write = (digit: bigint): string =>
    base <= 16 ? digit.toString(16).toUpperCase() : ` ${String(digit).padStart(width, "0")}`;
  const wholeDigits: string[] = [];
  for (let rest = whole; rest > 0n; rest /= bigBase) {
    wholeDigits.push(write(rest % bigBase));
  }
  let text = sign + wholeDigits.reverse().join("");
  if (value.scale > 0) {
    text += ".";
    for (let reached = 1n; String(reached).length <= value.scale; reached *= bigBase) {
      fraction *= bigBase;
      // The first digit has no blank before it.
      text += reached === 1n ? write(fraction / one).trimStart() : write(fraction / one);
      fraction %= one;
    }
  }
  return text;
}

/** Breaks long lines like bc's output, with a `\` at the end; `column` is where the text starts. */
export function breakLines(
  text: string,
  column: number,
): { readonly text: string; readonly column: number } {
  let result = "";
  let position = column;
  for (const character of text) {
    if (character === "\n") {
      position = 0;
    } else {
      if (position === LINE_WIDTH) {
        result += "\\\n";
        position = 0;
      }
      position++;
    }
    result += character;
  }
  return { text: result, column: position };
}

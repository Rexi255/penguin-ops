// Floating-point numbers as C programs on Linux (x86-64) read and write them, for `printf` and
// `seq`: `long double` keeps 64 binary digits, and `%f`, `%e` and `%g` write its exact value
// rounded to the wanted digits. JavaScript's numbers keep only 53 digits, so whole numbers
// (BigInt) do the work. The smallest and largest exponents are not modelled exactly.

/** A `long double`: `mantissa * 2 ** exponent`, infinity or not a number. */
export type LongDouble =
  | { readonly kind: "nan"; readonly negative: boolean }
  | { readonly kind: "infinite"; readonly negative: boolean }
  | {
      readonly kind: "finite";
      readonly negative: boolean;
      readonly mantissa: bigint;
      readonly exponent: number;
    };

const MANTISSA_BITS = 64;

/** Beyond this power of ten a number is infinite or 0. */
const MAX_DECIMAL_EXPONENT = 4932;

function bitLength(value: bigint): number {
  return value === 0n ? 0 : value.toString(2).length;
}

/** `numerator / denominator` rounded to a whole number, a half to the even neighbour. */
export function divideToEven(numerator: bigint, denominator: bigint): bigint {
  const quotient = numerator / denominator;
  const twice = 2n * (numerator % denominator);
  const roundsUp = twice > denominator || (twice === denominator && (quotient & 1n) === 1n);
  return roundsUp ? quotient + 1n : quotient;
}

/** The `long double` nearest to `numerator / denominator`; the denominator is positive. */
export function longDouble(numerator: bigint, denominator: bigint, negative: boolean): LongDouble {
  if (numerator === 0n) {
    return { kind: "finite", negative, mantissa: 0n, exponent: 0 };
  }
  // Scaled so that the quotient has 64 or 65 bits; the second round then takes off one more.
  let exponent = bitLength(numerator) - bitLength(denominator) - MANTISSA_BITS;
  let mantissa = quotientAt(numerator, denominator, exponent);
  if (bitLength(mantissa) > MANTISSA_BITS) {
    exponent++;
    mantissa = quotientAt(numerator, denominator, exponent);
  }
  return { kind: "finite", negative, mantissa, exponent };
}

function quotientAt(numerator: bigint, denominator: bigint, exponent: number): bigint {
  return exponent >= 0
    ? divideToEven(numerator, denominator << BigInt(exponent))
    : divideToEven(numerator << BigInt(-exponent), denominator);
}

/**
 * Reads the number at the start of `text` like strtold(3): white space, a sign, and a decimal or
 * hexadecimal number, `inf` or `nan`. `length` is how much of the text belongs to it; 0 if there
 * is no number.
 */
export function readLongDouble(text: string): {
  readonly value: LongDouble;
  readonly length: number;
} {
  const [all = "", sign, word, hexadecimal, decimal] =
    /^[ \t\n\v\f\r]*([-+]?)(?:(infinity|inf|nan)|0x([0-9a-f]+\.?[0-9a-f]*(?:p[-+]?\d+)?|\.[0-9a-f]+(?:p[-+]?\d+)?)|((?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?))/iu.exec(
      text,
    ) ?? [];
  const negative = sign === "-";
  const length = all.length;
  if (word !== undefined) {
    const kind = word.toLowerCase() === "nan" ? "nan" : "infinite";
    return { value: { kind, negative }, length };
  }
  if (hexadecimal !== undefined) {
    const [digits = "", power = "0"] = hexadecimal.toLowerCase().split("p");
    const [whole = "", fraction = ""] = digits.split(".");
    const mantissa = BigInt(`0x${whole}${fraction}`);
    const exponent = Number(power) - 4 * fraction.length;
    return { value: scaled(mantissa, 2n, exponent, 4 * MAX_DECIMAL_EXPONENT, negative), length };
  }
  const [digits = "0", power = "0"] = (decimal ?? "0").toLowerCase().split("e");
  const [whole = "", fraction = ""] = digits.split(".");
  const mantissa = BigInt(`0${whole}${fraction}`);
  const exponent = Number(power) - fraction.length;
  return { value: scaled(mantissa, 10n, exponent, MAX_DECIMAL_EXPONENT, negative), length };
}

function scaled(
  mantissa: bigint,
  base: bigint,
  exponent: number,
  limit: number,
  negative: boolean,
): LongDouble {
  const magnitude = mantissa === 0n ? 0 : mantissa.toString(Number(base)).length + exponent;
  if (magnitude > limit) {
    return { kind: "infinite", negative };
  }
  if (mantissa === 0n || magnitude < -limit) {
    return longDouble(0n, 1n, negative);
  }
  return exponent >= 0
    ? longDouble(mantissa * base ** BigInt(exponent), 1n, negative)
    : longDouble(mantissa, base ** BigInt(-exponent), negative);
}

/** The flags, width and precision of a conversion such as `%-8.2f`. */
export interface ConversionSpec {
  readonly flags: string;
  readonly width: number;
  readonly precision: number | undefined;
}

/** The conversions of floating-point numbers that `formatLongDouble` writes. */
export type FloatConversion = "f" | "F" | "e" | "E" | "g" | "G";

export function isFloatConversion(character: string): character is FloatConversion {
  return character !== "" && "fFeEgG".includes(character);
}

/** Writes `value` like printf(3) with the conversion `conversion`. */
export function formatLongDouble(
  value: LongDouble,
  conversion: FloatConversion,
  spec: ConversionSpec,
): string {
  const lower = conversion.toLowerCase();
  const alternative = spec.flags.includes("#");
  let digits: string;
  if (value.kind !== "finite") {
    digits = value.kind === "nan" ? "nan" : "inf";
  } else {
    const [numerator, denominator] = asFraction(value.mantissa, value.exponent);
    const precision = spec.precision ?? 6;
    digits =
      lower === "f"
        ? fixed(numerator, denominator, precision, alternative)
        : lower === "e"
          ? exponential(numerator, denominator, precision, alternative)
          : general(numerator, denominator, Math.max(precision, 1), alternative);
  }
  digits = lower === conversion ? digits : digits.toUpperCase();
  return padNumber(digits, value.negative, spec, value.kind === "finite");
}

/** Adds the sign and the padding of `spec` to `digits`; `zeros` allows the flag `0`. */
export function padNumber(
  digits: string,
  negative: boolean,
  { flags, width }: ConversionSpec,
  zeros: boolean,
): string {
  const sign = negative ? "-" : flags.includes("+") ? "+" : flags.includes(" ") ? " " : "";
  if (flags.includes("-")) {
    return (sign + digits).padEnd(width);
  }
  return zeros && flags.includes("0")
    ? sign + digits.padStart(width - sign.length, "0")
    : (sign + digits).padStart(width);
}

function asFraction(mantissa: bigint, exponent: number): readonly [bigint, bigint] {
  return exponent >= 0 ? [mantissa << BigInt(exponent), 1n] : [mantissa, 1n << BigInt(-exponent)];
}

function withPoint(digits: string, precision: number, alternative: boolean): string {
  const padded = digits.padStart(precision + 1, "0");
  const whole = padded.slice(0, padded.length - precision);
  const point = precision > 0 || alternative ? "." : "";
  return whole + point + padded.slice(padded.length - precision);
}

function fixed(
  numerator: bigint,
  denominator: bigint,
  precision: number,
  alternative: boolean,
): string {
  const digits = divideToEven(numerator * 10n ** BigInt(precision), denominator);
  return withPoint(String(digits), precision, alternative);
}

/** The first `count` decimal digits of the fraction, rounded, and the exponent of the first. */
function leadingDigits(
  numerator: bigint,
  denominator: bigint,
  count: number,
): readonly [digits: string, exponent: number] {
  if (numerator === 0n) {
    return ["0".repeat(count), 0];
  }
  let exponent = String(numerator).length - String(denominator).length;
  const at = (power: number): bigint =>
    power >= 0
      ? divideToEven(numerator * 10n ** BigInt(power), denominator)
      : divideToEven(numerator, denominator * 10n ** BigInt(-power));
  // The estimate is right or one too high.
  const isBelow =
    exponent >= 0
      ? numerator < denominator * 10n ** BigInt(exponent)
      : numerator * 10n ** BigInt(-exponent) < denominator;
  exponent -= isBelow ? 1 : 0;
  let digits = String(at(count - 1 - exponent));
  if (digits.length > count) {
    digits = digits.slice(0, count);
    exponent++;
  }
  return [digits, exponent];
}

function exponentText(exponent: number): string {
  return `e${exponent < 0 ? "-" : "+"}${String(Math.abs(exponent)).padStart(2, "0")}`;
}

function exponential(
  numerator: bigint,
  denominator: bigint,
  precision: number,
  alternative: boolean,
): string {
  const [digits, exponent] = leadingDigits(numerator, denominator, precision + 1);
  return withPoint(digits, precision, alternative) + exponentText(exponent);
}

function general(
  numerator: bigint,
  denominator: bigint,
  precision: number,
  alternative: boolean,
): string {
  const [digits, exponent] = leadingDigits(numerator, denominator, precision);
  const strip = (text: string): string =>
    alternative || !text.includes(".") ? text : text.replace(/\.?0+$/u, "");
  if (exponent < -4 || exponent >= precision) {
    return strip(withPoint(digits, precision - 1, alternative)) + exponentText(exponent);
  }
  return strip(fixed(numerator, denominator, precision - 1 - exponent, alternative));
}

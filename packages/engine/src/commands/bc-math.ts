// The functions of `bc -l`: `s` (sine), `c` (cosine), `a` (arctangent), `l` (natural logarithm),
// `e` (exponential function) and `j` (Bessel functions). They are computed with more digits than
// wanted and then cut off, so the last digit can differ from the real library, which computes
// with fewer.

import { type BcNumber, integerPart, integerRoot, powerOfTen, withScale } from "./bc-number";

/** Digits beyond the wanted scale, against errors that add up. */
const GUARD_DIGITS = 15;

/** Larger scales and arguments would take too long. */
const MAX_SCALE = 1000;
const MAX_WHOLE_DIGITS = 50;
const MAX_EXPONENT = 20_000n;

/** The names of the functions with one argument. */
export type MathFunction = "s" | "c" | "a" | "l" | "e";

/** A fixed-point calculation: numbers are multiples of `1 / one`. */
class FixedPoint {
  readonly one: bigint;

  constructor(readonly scale: number) {
    this.one = powerOfTen(scale);
  }

  /** `sum of sign^k * term(k)`, where every term comes from the one before it. */
  series(first: bigint, next: (term: bigint, index: bigint) => bigint): bigint {
    let sum = 0n;
    let term = first;
    for (let index = 1n; term !== 0n; index++) {
      sum += term;
      term = next(term, index);
    }
    return sum;
  }

  /** The arctangent of `1 / divisor` for whole numbers above 1. */
  private inverseTangent(divisor: bigint): bigint {
    let power = this.one / divisor;
    let sum = 0n;
    for (let odd = 1n; power !== 0n; odd += 2n) {
      sum += odd % 4n === 1n ? power / odd : -power / odd;
      power /= divisor * divisor;
    }
    return sum;
  }

  /** Machin's formula. */
  pi(): bigint {
    return 16n * this.inverseTangent(5n) - 4n * this.inverseTangent(239n);
  }

  sine(x: bigint): bigint {
    const square = (x * x) / this.one;
    return this.series(
      x,
      (term, index) => (-term * square) / (this.one * (2n * index) * (2n * index + 1n)),
    );
  }

  cosine(x: bigint): bigint {
    const square = (x * x) / this.one;
    return this.series(
      this.one,
      (term, index) => (-term * square) / (this.one * (2n * index - 1n) * (2n * index)),
    );
  }

  arctangent(x: bigint): bigint {
    if (x < 0n) {
      return -this.arctangent(-x);
    }
    if (x > this.one) {
      return this.pi() / 2n - this.arctangent((this.one * this.one) / x);
    }
    // Twice the half angle, until the series is quick.
    let small = x;
    let factor = 1n;
    while (small * 10n > this.one) {
      const root = integerRoot(this.one * this.one + small * small);
      small = (small * this.one) / (this.one + root);
      factor *= 2n;
    }
    const square = (small * small) / this.one;
    let sum = 0n;
    let power = small;
    for (let odd = 1n; power !== 0n; odd += 2n) {
      sum += power / odd;
      power = (-power * square) / this.one;
    }
    return factor * sum;
  }

  /** The natural logarithm of a positive number. */
  logarithm(x: bigint): bigint {
    let value = x;
    let twos = 0n;
    while (value > 2n * this.one) {
      value /= 2n;
      twos++;
    }
    while (value < this.one) {
      value *= 2n;
      twos--;
    }
    return this.nearOne(value) + (twos === 0n ? 0n : twos * this.nearOne(2n * this.one));
  }

  private nearOne(x: bigint): bigint {
    const ratio = ((x - this.one) * this.one) / (x + this.one);
    const square = (ratio * ratio) / this.one;
    let sum = 0n;
    let power = ratio;
    for (let odd = 1n; power !== 0n; odd += 2n) {
      sum += power / odd;
      power = (power * square) / this.one;
    }
    return 2n * sum;
  }

  /** The exponential function of a number that is not negative. */
  exponential(x: bigint): bigint {
    let small = x;
    let squarings = 0;
    while (small > this.one) {
      small /= 2n;
      squarings++;
    }
    let result = this.series(this.one, (term, index) => (term * small) / (this.one * index));
    for (; squarings > 0; squarings--) {
      result = (result * result) / this.one;
    }
    return result;
  }
}

const isTooLarge = (x: BcNumber, scale: number): boolean =>
  scale > MAX_SCALE || String(integerPart(x)).length > MAX_WHOLE_DIGITS;

/** Computes a function of `bc -l`, or returns `undefined` if that would take too long. */
export function mathFunction(name: MathFunction, x: BcNumber, scale: number): BcNumber | undefined {
  if (isTooLarge(x, scale)) {
    return undefined;
  }
  const guard = GUARD_DIGITS + String(integerPart(x)).length;
  const result = (fixed: FixedPoint, value: bigint): BcNumber =>
    withScale({ digits: value, scale: fixed.scale }, scale);
  switch (name) {
    case "e": {
      const whole = integerPart(x);
      if (whole > MAX_EXPONENT || whole < -MAX_EXPONENT) {
        return undefined;
      }
      // Every factor e makes the number less than half a digit longer, and so its error.
      const growth = Math.ceil(Math.abs(Number(whole)) / 2);
      const fixed = new FixedPoint(scale + guard + growth);
      const { digits } = withScale(x, fixed.scale);
      const value = fixed.exponential(digits < 0n ? -digits : digits);
      return result(fixed, digits < 0n ? (fixed.one * fixed.one) / value : value);
    }
    case "l": {
      if (x.digits <= 0n) {
        // The library's stand-in for minus infinity.
        const digits = (1n - powerOfTen(scale)) * powerOfTen(scale);
        return { digits, scale };
      }
      // A small number needs its own digits too.
      const fixed = new FixedPoint(scale + guard + x.scale);
      return result(fixed, fixed.logarithm(withScale(x, fixed.scale).digits));
    }
    case "a": {
      const fixed = new FixedPoint(scale + guard);
      return result(fixed, fixed.arctangent(withScale(x, fixed.scale).digits));
    }
    case "s":
    case "c": {
      const fixed = new FixedPoint(scale + guard);
      const angle = withScale(x, fixed.scale).digits % (2n * fixed.pi());
      return result(fixed, name === "s" ? fixed.sine(angle) : fixed.cosine(angle));
    }
  }
}

/** The Bessel function of the whole order `order`, or `undefined` if it would take too long. */
export function besselFunction(order: BcNumber, x: BcNumber, scale: number): BcNumber | undefined {
  const n = integerPart(order);
  const size = integerPart(x);
  if (isTooLarge(x, scale) || size > 1000n || size < -1000n || n > 1000n || n < -1000n) {
    return undefined;
  }
  // The terms grow up to e^x before they shrink.
  const fixed = new FixedPoint(scale + GUARD_DIGITS + Math.abs(Number(size)));
  const half = withScale(x, fixed.scale).digits / 2n;
  const count = n < 0n ? -n : n;
  let first = fixed.one;
  for (let index = 1n; index <= count; index++) {
    first = (first * half) / (fixed.one * index);
  }
  const square = (half * half) / fixed.one;
  const sum = fixed.series(
    first,
    (term, index) => (-term * square) / (fixed.one * index * (index + count)),
  );
  const digits = n < 0n && count % 2n === 1n ? -sum : sum;
  return withScale({ digits, scale: fixed.scale }, scale);
}

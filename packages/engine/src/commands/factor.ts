// The coreutils command `factor` 9.7: the prime factors of numbers, from the operands or from
// standard input. The numbers may have any size, but one whose factors would take too long to
// find stops with a game notice.

import { defineCommand } from "../command-registry";
import type { CommandResult } from "../interpreter";
import { localeQuote } from "../quote";
import { TERMINAL_INPUT } from "./head-tail";
import { complain, InputReader } from "./text-input";

const SMALL_PRIMES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n] as const;

/** Trial division finds the factors below this number. */
const TRIAL_LIMIT = 1000n;

/** The steps of Pollard's rho method for one command; enough for every number of 64 bits. */
const STEP_BUDGET = 1_000_000;

function powerModulo(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n;
  let square = base % modulus;
  for (let rest = exponent; rest > 0n; rest >>= 1n) {
    if ((rest & 1n) === 1n) {
      result = (result * square) % modulus;
    }
    square = (square * square) % modulus;
  }
  return result;
}

/** The Miller-Rabin test; with these bases it is exact far beyond 64 bits. */
function isPrime(value: bigint): boolean {
  if (value < 2n) {
    return false;
  }
  for (const prime of SMALL_PRIMES) {
    if (value % prime === 0n) {
      return value === prime;
    }
  }
  let odd = value - 1n;
  let twos = 0;
  while ((odd & 1n) === 0n) {
    odd >>= 1n;
    twos++;
  }
  return SMALL_PRIMES.every((base) => {
    let power = powerModulo(base, odd, value);
    for (let round = 0; round < twos; round++) {
      if (power === 1n || power === value - 1n) {
        return power === value - 1n || round === 0;
      }
      power = (power * power) % value;
    }
    return false;
  });
}

function greatestCommonDivisor(a: bigint, b: bigint): bigint {
  while (b !== 0n) {
    [a, b] = [b, a % b];
  }
  return a;
}

/** Counts the steps of the search across all numbers of one command. */
interface Budget {
  steps: number;
}

/** A factor of the odd composite `value`, or `undefined` if the budget is used up. */
function findFactor(value: bigint, budget: Budget): bigint | undefined {
  for (let shift = 1n; ; shift++) {
    let slow = 2n;
    let fast = 2n;
    let divisor = 1n;
    while (divisor === 1n) {
      // Many differences go into one product, because the common divisor is slow to find.
      let product = 1n;
      const [slowBefore, fastBefore] = [slow, fast];
      for (let round = 0; round < 128; round++) {
        slow = (slow * slow + shift) % value;
        fast = (fast * fast + shift) % value;
        fast = (fast * fast + shift) % value;
        product = (product * (slow - fast)) % value;
      }
      budget.steps -= 128;
      if (budget.steps < 0) {
        return undefined;
      }
      divisor = greatestCommonDivisor(product < 0n ? -product : product, value);
      if (divisor === value) {
        // Once more, step by step.
        [slow, fast, divisor] = [slowBefore, fastBefore, 1n];
        while (divisor === 1n) {
          slow = (slow * slow + shift) % value;
          fast = (fast * fast + shift) % value;
          fast = (fast * fast + shift) % value;
          divisor = greatestCommonDivisor(slow > fast ? slow - fast : fast - slow, value);
        }
      }
    }
    if (divisor !== value) {
      return divisor;
    }
  }
}

/** The prime factors of `value` in ascending order, or `undefined` if that takes too long. */
function primeFactors(value: bigint, budget: Budget): readonly bigint[] | undefined {
  const factors: bigint[] = [];
  let rest = value;
  for (let divisor = 2n; divisor < TRIAL_LIMIT && divisor * divisor <= rest; divisor++) {
    while (rest % divisor === 0n) {
      factors.push(divisor);
      rest /= divisor;
    }
  }
  const pending = rest > 1n ? [rest] : [];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (next < TRIAL_LIMIT * TRIAL_LIMIT || isPrime(next)) {
      factors.push(next);
      continue;
    }
    const factor = findFactor(next, budget);
    if (factor === undefined) {
      return undefined;
    }
    pending.push(factor, next / factor);
  }
  return factors.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** `2^3 3^2 5`: every factor once with its exponent. */
function withExponents(factors: readonly bigint[]): string {
  const counts = new Map<bigint, number>();
  for (const factor of factors) {
    counts.set(factor, (counts.get(factor) ?? 0) + 1);
  }
  return [...counts]
    .map(([factor, count]) => ` ${String(factor)}${count === 1 ? "" : `^${String(count)}`}`)
    .join("");
}

export const factor = defineCommand({
  name: "factor",
  options: [
    { id: "exponents", short: "h", long: "exponents", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["exponents"],
  usageErrorStatus: 1,
  run: (invocation): CommandResult => {
    const { options, operands, stdout } = invocation;
    let words = operands;
    if (operands.length === 0) {
      const input = new InputReader(invocation).readStdin();
      if (input.kind === "terminal") {
        return TERMINAL_INPUT;
      }
      if (input.kind !== "text") {
        complain(invocation, "error reading input: Is a directory");
        return { exitStatus: 1 };
      }
      words = input.text.split(/[ \t\n]+/u).filter((word) => word !== "");
    }
    const budget = { steps: STEP_BUDGET };
    let exitStatus = 0;
    for (const word of words) {
      const [, digits] = /^ *\+?(\d+)$/u.exec(word) ?? [];
      if (digits === undefined) {
        complain(invocation, `${localeQuote(word)} is not a valid positive integer`);
        exitStatus = 1;
        continue;
      }
      const value = BigInt(digits);
      const factors = primeFactors(value, budget);
      if (factors === undefined) {
        return { stop: { key: "command-not-simulated" } };
      }
      const list =
        options.length > 0
          ? withExponents(factors)
          : factors.map((prime) => ` ${String(prime)}`).join("");
      stdout(`${String(value)}:${list}\n`);
    }
    return { exitStatus };
  },
});

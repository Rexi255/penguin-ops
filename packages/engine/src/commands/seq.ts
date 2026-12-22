// The coreutils command `seq` 9.7: writes a sequence of numbers. The real command counts with
// `long double`; here the numbers are exact decimal fractions, which gives the same output for
// every sequence that a person would write.

import { type CommandInvocation, defineCommand, type RegisteredCommand } from "../command-registry";
import type { CommandResult } from "../interpreter";
import { localeQuote } from "../quote";
import {
  type ConversionSpec,
  type FloatConversion,
  formatLongDouble,
  isFloatConversion,
  longDouble,
  readLongDouble,
} from "./printf-float";
import { fail, usageError } from "./text-input";

/** Output is handed over in pieces of this size, so that a limit on it stops the counting. */
const CHUNK_SIZE = 65_536;

/** An operand: the number `digits / 10 ** scale`. */
interface SeqNumber {
  readonly digits: bigint;
  readonly scale: number;
  /** The digits after the point in the output, or `undefined` for hexadecimal fractions. */
  readonly precision: number | undefined;
  /** The width of the number as it was written, without a `+`, and its digits after the point. */
  readonly width: number;
  readonly writtenPrecision: number;
}

type SeqOperand = SeqNumber | "infinite" | "negative-infinite" | "nan" | undefined;

function parseOperand(text: string): SeqOperand {
  const { value, length } = readLongDouble(text);
  if (length === 0 || length < text.length) {
    return undefined;
  }
  if (value.kind === "nan") {
    return "nan";
  }
  if (value.kind === "infinite") {
    return value.negative ? "negative-infinite" : "infinite";
  }
  const written = text.trim().replace(/^\+/u, "");
  const decimal = /^-?(\d*)\.?(\d*)(?:e([-+]?\d+))?$/iu.exec(written);
  if (decimal === null) {
    // A hexadecimal number is a fraction with a power of 2 below, so its decimals are finite.
    const { mantissa, exponent } = value;
    const scale = Math.max(0, -exponent);
    const digits = exponent >= 0 ? mantissa << BigInt(exponent) : mantissa * 5n ** BigInt(scale);
    const isWhole = !/[.p]/iu.test(written);
    return {
      digits: value.negative ? -digits : digits,
      scale,
      precision: isWhole ? 0 : undefined,
      width: 0,
      writtenPrecision: 0,
    };
  }
  const [, whole = "", fraction = "", power = "0"] = decimal;
  const exponent = Number(power);
  const digits = value.mantissa === 0n ? 0n : BigInt(whole + fraction);
  const scale = value.mantissa === 0n ? 0 : fraction.length - exponent;
  return {
    digits: (value.negative ? -digits : digits) * 10n ** BigInt(Math.max(0, -scale)),
    scale: Math.max(0, scale),
    precision: Math.max(0, fraction.length - exponent),
    width: /e/iu.test(written) ? 0 : written.length,
    writtenPrecision: fraction.length,
  };
}

function atScale({ digits, scale }: SeqNumber, wanted: number): bigint {
  return digits * 10n ** BigInt(wanted - scale);
}

/** A format of `-f`: the texts around its only conversion. */
interface SeqFormat {
  readonly prefix: string;
  readonly suffix: string;
  readonly conversion: FloatConversion;
  readonly spec: ConversionSpec;
}

/** Reads the format of `-f`, or returns the message about it, or the conversion not simulated. */
function parseFormat(
  format: string,
): SeqFormat | { readonly message: string } | { readonly notSimulated: string } {
  const error = (problem: string) => ({ message: `format ${localeQuote(format)} ${problem}` });
  const [prefix = ""] = /^(?:[^%]|%%)*/u.exec(format) ?? [];
  if (prefix.length === format.length) {
    return error("has no % directive");
  }
  const rest = format.slice(prefix.length + 1);
  const [directive = "", flags = "", width = "", precision, letter = ""] =
    /^([-+#0 ']*)(\d*)(?:\.(\d*))?L?([^]?)/u.exec(rest) ?? [];
  if (letter === "") {
    return error("ends in %");
  }
  if (letter === "a" || letter === "A") {
    return { notSimulated: `%${letter}` };
  }
  if (!isFloatConversion(letter)) {
    return error(`has unknown %${letter} directive`);
  }
  const suffix = rest.slice(directive.length);
  if (suffix.replaceAll("%%", "").includes("%")) {
    return error("has too many % directives");
  }
  return {
    prefix: prefix.replaceAll("%%", "%"),
    suffix: suffix.replaceAll("%%", "%"),
    conversion: letter,
    spec: {
      flags,
      width: Number(width),
      precision: precision === undefined ? undefined : Number(precision),
    },
  };
}

const definition = defineCommand({
  name: "seq",
  options: [
    { id: "equal-width", short: "w", long: "equal-width", argument: "none" },
    { id: "format", short: "f", long: "format", argument: "required" },
    { id: "separator", short: "s", long: "separator", argument: "required" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["equal-width", "format", "separator"],
  order: "require-order",
  usageErrorStatus: 1,
  run: runSeq,
});

/** The arguments with `--` before the first negative number, which is not an option for `seq`. */
function separateNumbers(args: readonly string[]): readonly string[] {
  let index = 0;
  while (index < args.length) {
    const argument = args[index] ?? "";
    if (/^-[.\d]/u.test(argument)) {
      return [...args.slice(0, index), "--", ...args.slice(index)];
    }
    if (argument === "--" || !argument.startsWith("-")) {
      return args;
    }
    // The separator or format in the next argument may look like a number.
    index += /^(?:-w*[sf]|--[sf][a-z]*)$/u.test(argument) ? 2 : 1;
  }
  return args;
}

export const seq: RegisteredCommand = {
  name: definition.name,
  run: (context) => definition.run({ ...context, args: separateNumbers(context.args) }),
};

function runSeq(invocation: CommandInvocation): CommandResult {
  const { options, operands } = invocation;
  const last = (id: string) => options.findLast((option) => option.id === id)?.argument;
  const formatText = last("format");
  const equalWidth = options.some((option) => option.id === "equal-width");
  if (operands.length === 0) {
    return usageError(invocation, "missing operand");
  }
  if (operands.length > 3) {
    return usageError(invocation, `extra operand ${localeQuote(operands[3] ?? "")}`);
  }
  let format: SeqFormat | undefined;
  if (formatText !== undefined) {
    const parsed = parseFormat(formatText);
    if ("message" in parsed) {
      return fail(invocation, parsed.message);
    }
    if ("notSimulated" in parsed) {
      return { stop: { key: "option-not-simulated", option: parsed.notSimulated } };
    }
    if (equalWidth) {
      return usageError(
        invocation,
        "format string may not be specified when printing equal width strings",
      );
    }
    format = parsed;
  }

  const texts =
    operands.length === 1
      ? ["1", "1", operands[0] ?? ""]
      : operands.length === 2
        ? [operands[0] ?? "", "1", operands[1] ?? ""]
        : operands;
  const numbers: Exclude<SeqOperand, undefined>[] = [];
  for (const [index, text] of texts.entries()) {
    const number = parseOperand(text);
    if (number === undefined) {
      return usageError(invocation, `invalid floating point argument: ${localeQuote(text)}`);
    }
    if (number === "nan") {
      return usageError(
        invocation,
        `invalid ${localeQuote("not-a-number")} argument: ${localeQuote(text)}`,
      );
    }
    if (index === 1 && typeof number === "object" && number.digits === 0n) {
      return usageError(invocation, `invalid Zero increment value: ${localeQuote(text)}`);
    }
    numbers.push(number);
  }
  const [first, step, limit] = numbers;
  if (typeof first !== "object" || typeof step !== "object" || limit === undefined) {
    return { stop: { key: "command-not-simulated" } };
  }
  if (typeof limit !== "object") {
    // Counting to infinity never ends; in the other direction there is nothing to count.
    return (limit === "infinite") === step.digits > 0n
      ? { stop: { key: "large-output-not-simulated" } }
      : { exitStatus: 0 };
  }
  writeSequence(
    invocation,
    { first, step, limit },
    { format, equalWidth, separator: last("separator") ?? "\n" },
  );
  return { exitStatus: 0 };
}

function writeSequence(
  { stdout }: CommandInvocation,
  sequence: { readonly first: SeqNumber; readonly step: SeqNumber; readonly limit: SeqNumber },
  style: {
    readonly format: SeqFormat | undefined;
    readonly equalWidth: boolean;
    readonly separator: string;
  },
): void {
  const { first, step, limit } = sequence;
  const scale = Math.max(first.scale, step.scale, limit.scale);
  const base = 10n ** BigInt(scale);
  const [start, increment, end] = [
    atScale(first, scale),
    atScale(step, scale),
    atScale(limit, scale),
  ];
  const precision =
    first.precision === undefined || step.precision === undefined || limit.precision === undefined
      ? undefined
      : Math.max(first.precision, step.precision);
  const plain = (value: bigint, decimals: number): string => {
    const digits = String(value < 0n ? -value : value).padStart(scale + 1, "0");
    const whole = digits.slice(0, digits.length - scale);
    const fraction = digits.slice(digits.length - scale, digits.length - scale + decimals);
    return (value < 0n ? "-" : "") + (decimals === 0 ? whole : `${whole}.${fraction}`);
  };
  let write: (value: bigint) => string;
  if (style.format !== undefined || precision === undefined) {
    const { prefix, suffix, conversion, spec } = style.format ?? {
      prefix: "",
      suffix: "",
      conversion: "g" as const,
      spec: { flags: "", width: 0, precision: undefined },
    };
    write = (value) => {
      const number = longDouble(value < 0n ? -value : value, base, value < 0n);
      return prefix + formatLongDouble(number, conversion, spec) + suffix;
    };
  } else if (style.equalWidth) {
    const pointWidth = precision === 0 ? 0 : precision + 1;
    const width = Math.max(
      ...[first, limit].map((number) => {
        const written = number.writtenPrecision === 0 ? 0 : number.writtenPrecision + 1;
        return Math.max(
          plain(atScale(number, scale), precision).length,
          number.width - written + pointWidth,
        );
      }),
    );
    write = (value) => {
      const text = plain(value, precision);
      return value < 0n ? `-${text.slice(1).padStart(width - 1, "0")}` : text.padStart(width, "0");
    };
  } else {
    write = (value) => plain(value, precision);
  }

  const isInside = (value: bigint): boolean => (increment > 0n ? value <= end : value >= end);
  if (!isInside(start)) {
    return;
  }
  let text = write(start);
  for (let value = start + increment; isInside(value); value += increment) {
    text += style.separator + write(value);
    if (text.length > CHUNK_SIZE) {
      stdout(text);
      text = "";
    }
  }
  stdout(`${text}\n`);
}

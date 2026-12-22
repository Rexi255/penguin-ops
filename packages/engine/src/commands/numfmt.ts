// The coreutils command `numfmt` 9.7: turns numbers into sizes such as `1.5K` and back. It reads
// the operands or the lines of standard input and converts the wanted fields. The numbers are
// exact fractions here, where the real command uses `long double`.

import { type CommandInvocation, defineCommand } from "../command-registry";
import type { CommandResult } from "../interpreter";
import { localeQuote } from "../quote";
import { TERMINAL_INPUT } from "./head-tail";
import { divideToEven, formatLongDouble, longDouble } from "./printf-float";
import {
  complain,
  HELP_AND_VERSION,
  InputReader,
  lastArgument,
  matchArgument,
  splitRecords,
} from "./text-input";

/** The exit status after a number that cannot be converted, `EXIT_CONVERSION_WARNINGS`. */
const CONVERSION_FAILURE = 2;

const SUFFIXES = "KMGTPEZYRQ";

/** From this many digits on a number needs `--to`, and from the second it cannot be read. */
const MAX_UNSCALED_DIGITS = 18;
const MAX_ACCEPTABLE_DIGITS = 33;

const FROM_SCALES = [["none"], ["auto"], ["si"], ["iec"], ["iec-i"]] as const;
const TO_SCALES = [["none"], ["si"], ["iec"], ["iec-i"]] as const;
const ROUNDINGS = [["up"], ["down"], ["from-zero"], ["towards-zero"], ["nearest"]] as const;
const INVALID_MODES = [["abort"], ["fail"], ["warn"], ["ignore"]] as const;

type Scale = (typeof FROM_SCALES)[number][0];
type Rounding = (typeof ROUNDINGS)[number][0];

/** The number `numerator / denominator`; the denominator is positive. */
interface Fraction {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

interface NumberFormat {
  readonly prefix: string;
  readonly suffix: string;
  readonly precision: number | undefined;
  /** The width of `%10f` or `%-10f`, and of the zeros of `%010f`. */
  readonly padding: number;
  readonly zeroWidth: number;
}

const DIRECTIVE = "directive must be %[0]['][-][N][.][N]f";

/** Reads the argument of `--format`, or returns the message about it. */
function parseFormat(format: string): NumberFormat | string {
  const quoted = localeQuote(format);
  const [prefix = ""] = /^(?:[^%]|%%)*/u.exec(format) ?? [];
  if (prefix.length === format.length) {
    return `format ${quoted} has no % directive`;
  }
  const rest = format.slice(prefix.length + 1);
  const [directive = "", flags = "", minus = "", width = "", precision, letter = ""] =
    /^([ '0]*)(-?)(\d*)(?:\.(\d*))?([^]?)/u.exec(rest) ?? [];
  if (letter === "") {
    return `format ${quoted} ends in %`;
  }
  if (letter !== "f") {
    return `invalid format ${quoted}, ${DIRECTIVE}`;
  }
  const suffix = rest.slice(directive.length);
  if (suffix.replaceAll("%%", "").includes("%")) {
    return `format ${quoted} has too many % directives`;
  }
  const isZeroFilled = flags.includes("0") && minus === "";
  return {
    prefix: prefix.replaceAll("%%", "%"),
    suffix: suffix.replaceAll("%%", "%"),
    precision: precision === undefined ? undefined : Number(precision),
    padding: isZeroFilled ? 0 : Number(`${minus}${width === "" ? "0" : width}`),
    zeroWidth: isZeroFilled ? Number(width) : 0,
  };
}

/** The unit size of `--from-unit` and `--to-unit`: a number with an optional SI or IEC suffix. */
function parseUnit(text: string): bigint | undefined {
  const [, digits, letter, isBinary] = /^(\d+)(?:([KMGTPEZYRQ])(i?))?$/u.exec(text) ?? [];
  if (digits === undefined || BigInt(digits) === 0n) {
    return undefined;
  }
  const power = letter === undefined ? 0 : SUFFIXES.indexOf(letter) + 1;
  return BigInt(digits) * (isBinary === "i" ? 1024n : 1000n) ** BigInt(power);
}

/** The fields of `--field`: ranges as in `cut`, or the message about the list. */
function parseFields(text: string): ((field: number) => boolean) | string {
  if (text === "-") {
    return () => true;
  }
  const ranges: (readonly [number, number])[] = [];
  for (const part of text.split(/[, ]/u)) {
    const [all, first, isRange, last] = /^(\d*)(-?)(\d*)$/u.exec(part) ?? [];
    if (all === undefined) {
      return `invalid field value ${localeQuote(part)}`;
    }
    if (all === "-") {
      return "invalid range with no endpoint: -";
    }
    if (all === "" || (Number(first) === 0 && first !== "") || last === "0") {
      return "fields are numbered from 1";
    }
    const from = first === "" ? 1 : Number(first);
    const to = isRange === "" ? from : last === "" ? Infinity : Number(last);
    if (to < from) {
      return "invalid decreasing range";
    }
    ranges.push([from, to]);
  }
  return (field) => ranges.some(([from, to]) => field >= from && field <= to);
}

/** Everything that the options say. */
interface Settings {
  readonly from: Scale;
  readonly to: Scale;
  readonly fromUnit: bigint;
  readonly toUnit: bigint;
  readonly rounding: Rounding;
  readonly format: NumberFormat;
  readonly padding: number;
  readonly unitSuffix: string;
  readonly delimiter: string | undefined;
}

type Conversion = { readonly ok: true; readonly text: string } | Failure;
interface Failure {
  readonly ok: false;
  readonly message: string;
}

const failure = (message: string): Failure => ({ ok: false, message });

/** Reads a number such as `1.5K`; `precision` is how many digits after the point it has. */
function parseNumber(
  text: string,
  scale: Scale,
): { readonly ok: true; readonly value: Fraction; readonly precision: number } | Failure {
  const quoted = localeQuote(text);
  const [all, sign, whole = "", point = "", fraction = ""] =
    /^(-?)(\d*)(\.?)(\d*)/u.exec(text) ?? [];
  if (all === undefined || (whole === "" && point === "") || (point !== "" && fraction === "")) {
    return failure(`invalid number: ${quoted}`);
  }
  if (whole.replace(/^0+/u, "").length > MAX_ACCEPTABLE_DIGITS) {
    return failure(`value too large to be converted: ${quoted}`);
  }
  let base = scale === "iec" || scale === "iec-i" ? 1024n : 1000n;
  let power = 0;
  let precision = fraction.length;
  let rest = text.slice(all.length).replace(/^[ \t]+/u, "");
  if (rest !== "") {
    power = SUFFIXES.indexOf(rest.charAt(0)) + 1;
    if (power === 0) {
      return failure(`invalid suffix in input: ${quoted}`);
    }
    if (scale === "none") {
      return failure(`rejecting suffix in input: ${quoted} (consider using --from)`);
    }
    rest = rest.slice(1);
    if (scale === "auto" && rest.startsWith("i")) {
      base = 1024n;
      rest = rest.slice(1);
    } else if (scale === "iec-i") {
      if (!rest.startsWith("i")) {
        return failure(`missing 'i' suffix in input: ${quoted} (e.g Ki/Mi/Gi)`);
      }
      rest = rest.slice(1);
    }
    precision = 0;
    if (rest !== "") {
      return failure(`invalid suffix in input ${quoted}: ${localeQuote(rest)}`);
    }
  }
  const numerator = BigInt(whole + fraction) * base ** BigInt(power);
  return {
    ok: true,
    value: {
      numerator: sign === "-" ? -numerator : numerator,
      denominator: 10n ** BigInt(fraction.length),
    },
    precision,
  };
}

/** The whole number that `numerator / denominator` becomes with `rounding`. */
function round({ numerator, denominator }: Fraction, rounding: Rounding): bigint {
  const truncated = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder === 0n) {
    return truncated;
  }
  const away = truncated + (numerator < 0n ? -1n : 1n);
  switch (rounding) {
    case "up":
      return numerator > 0n ? away : truncated;
    case "down":
      return numerator < 0n ? away : truncated;
    case "from-zero":
      return away;
    case "towards-zero":
      return truncated;
    case "nearest":
      return 2n * (remainder < 0n ? -remainder : remainder) >= denominator ? away : truncated;
  }
}

const magnitude = ({ numerator }: Fraction): bigint => (numerator < 0n ? -numerator : numerator);

/** Writes `value` with exactly `precision` digits after the point. */
function fixed(value: Fraction, precision: number, zeroWidth: number): string {
  const digits = String(
    divideToEven(magnitude(value) * 10n ** BigInt(precision), value.denominator),
  ).padStart(precision + 1, "0");
  const whole = digits.slice(0, digits.length - precision);
  const text = precision === 0 ? whole : `${whole}.${digits.slice(digits.length - precision)}`;
  const sign = value.numerator < 0n ? "-" : "";
  return sign + text.padStart(zeroWidth - sign.length, "0");
}

/** Writes `value` as the options want it, without padding. */
function formatNumber(value: Fraction, inputPrecision: number, settings: Settings): Conversion {
  const { to, rounding, format } = settings;
  const { numerator, denominator } = value;
  const digits = String(magnitude(value) / denominator).length;
  const isScaled = to !== "none";
  const precision = format.precision ?? inputPrecision;
  if (
    digits > MAX_ACCEPTABLE_DIGITS ||
    (!isScaled && digits + precision > MAX_UNSCALED_DIGITS + 1)
  ) {
    const general = formatLongDouble(
      longDouble(magnitude(value), denominator, numerator < 0n),
      "g",
      { flags: "", width: 0, precision: undefined },
    );
    return failure(
      digits > MAX_ACCEPTABLE_DIGITS
        ? `value too large to be printed: '${general}' (cannot handle values > 999Q)`
        : precision > 0
          ? `value/precision too large to be printed: '${general}/${String(precision)}'` +
            " (consider using --to)"
          : `value too large to be printed: '${general}' (consider using --to)`,
    );
  }
  if (!isScaled) {
    const scale = 10n ** BigInt(precision);
    const rounded = round({ numerator: numerator * scale, denominator }, rounding);
    const text = fixed({ numerator: rounded, denominator: scale }, precision, format.zeroWidth);
    return { ok: true, text };
  }
  const base = to === "si" ? 1000n : 1024n;
  let power = 0;
  let divisor = denominator;
  while (magnitude(value) >= base * divisor) {
    divisor *= base;
    power++;
  }
  const isSmall = magnitude(value) < 10n * divisor;
  const decimals =
    format.precision === undefined ? (isSmall ? 1 : 0) : Math.min(power * 3, format.precision);
  const scale = 10n ** BigInt(decimals);
  let shown: Fraction = {
    numerator: round({ numerator: numerator * scale, denominator: divisor }, rounding),
    denominator: scale,
  };
  if (magnitude(shown) >= base * shown.denominator) {
    shown = { numerator: shown.numerator, denominator: shown.denominator * base };
    power++;
  }
  const hasPoint = power > 0 && magnitude(shown) < 10n * shown.denominator;
  const letter = power === 0 ? "" : SUFFIXES.charAt(power - 1) + (to === "iec-i" ? "i" : "");
  const text = fixed(shown, format.precision ?? (hasPoint ? 1 : 0), format.zeroWidth);
  return { ok: true, text: text + letter };
}

/** Converts one field; blanks before the number keep the width of the column. */
function convertField(field: string, index: number, settings: Settings): Conversion {
  const { unitSuffix, format, delimiter } = settings;
  const trimmed = field.replace(/^[ \t]+/u, "");
  const isAutomatic = settings.padding === 0 && delimiter === undefined;
  const padding =
    isAutomatic && (trimmed.length < field.length || index > 1) ? field.length : settings.padding;
  const number =
    unitSuffix !== "" && trimmed.length > unitSuffix.length && trimmed.endsWith(unitSuffix)
      ? trimmed.slice(0, -unitSuffix.length)
      : trimmed;
  const parsed = parseNumber(number, settings.from);
  if (!parsed.ok) {
    return parsed;
  }
  const value = {
    numerator: parsed.value.numerator * settings.fromUnit,
    denominator: parsed.value.denominator * settings.toUnit,
  };
  const formatted = formatNumber(value, parsed.precision, settings);
  if (!formatted.ok) {
    return formatted;
  }
  const text = formatted.text + unitSuffix;
  const padded = padding < 0 ? text.padEnd(-padding) : text.padStart(padding);
  return { ok: true, text: format.prefix + padded + format.suffix };
}

/** The fields of a line and the text between them: one blank, or the delimiter. */
function splitFields(line: string, delimiter: string | undefined): readonly string[] {
  if (delimiter !== undefined) {
    return delimiter === "" ? [line] : line.split(delimiter);
  }
  const fields: string[] = [];
  let rest = line;
  for (;;) {
    const [field = ""] = /^[ \t\n]*[^ \t\n]*/u.exec(rest) ?? [];
    fields.push(field);
    if (field.length === rest.length) {
      return fields;
    }
    rest = rest.slice(field.length + 1);
  }
}

export const numfmt = defineCommand({
  name: "numfmt",
  options: [
    { id: "from", long: "from", argument: "required" },
    { id: "from-unit", long: "from-unit", argument: "required" },
    { id: "to", long: "to", argument: "required" },
    { id: "to-unit", long: "to-unit", argument: "required" },
    { id: "round", long: "round", argument: "required" },
    { id: "padding", long: "padding", argument: "required" },
    { id: "suffix", long: "suffix", argument: "required" },
    { id: "grouping", long: "grouping", argument: "none" },
    { id: "delimiter", short: "d", long: "delimiter", argument: "required" },
    { id: "field", long: "field", argument: "required" },
    { id: "debug", long: "debug", argument: "none" },
    { id: "header", long: "header", argument: "optional" },
    { id: "format", long: "format", argument: "required" },
    { id: "invalid", long: "invalid", argument: "required" },
    { id: "zero-terminated", short: "z", long: "zero-terminated", argument: "none" },
    ...HELP_AND_VERSION,
  ],
  simulated: [
    "from",
    "from-unit",
    "to",
    "to-unit",
    "round",
    "padding",
    "suffix",
    "grouping",
    "delimiter",
    "field",
    "header",
    "format",
    "invalid",
    "zero-terminated",
  ],
  usageErrorStatus: 1,
  checkOption: ({ id, argument }, before) => {
    if (argument === undefined) {
      return undefined;
    }
    const error = (message: string, tryHelp = false) => ({ message, tryHelp });
    const quoted = localeQuote(argument);
    const chooses = (groups: readonly (readonly [string])[]) => {
      const match = matchArgument(argument, `--${id}`, groups);
      return match.ok ? undefined : match.failure;
    };
    switch (id) {
      case "from":
        return chooses(FROM_SCALES);
      case "to":
        return chooses(TO_SCALES);
      case "round":
        return chooses(ROUNDINGS);
      case "invalid":
        return chooses(INVALID_MODES);
      case "from-unit":
      case "to-unit":
        return parseUnit(argument) === undefined
          ? error(`invalid unit size: ${quoted}`)
          : undefined;
      case "padding":
        return /^[-+]?\d{1,7}$/u.test(argument) && Number(argument) !== 0
          ? undefined
          : error(`invalid padding value ${quoted}`);
      case "header":
        return /^\+?\d+$/u.test(argument) && Number(argument) > 0
          ? undefined
          : error(`invalid header value ${quoted}`);
      case "delimiter":
        return Array.from(argument).length > 1
          ? error("the delimiter must be a single character")
          : undefined;
      case "field": {
        if (before.some((option) => option.id === "field")) {
          return error("multiple field specifications");
        }
        const fields = parseFields(argument);
        return typeof fields === "string" ? error(fields, true) : undefined;
      }
      case "debug":
      case "format":
      case "grouping":
      case "help":
      case "suffix":
      case "version":
      case "zero-terminated":
        return undefined;
    }
  },
  run: (invocation) => {
    const { options, operands, stdout } = invocation;
    const last = (id: (typeof options)[number]["id"]) => lastArgument(options, id);
    const has = (id: string): boolean => options.some((option) => option.id === id);
    const abort = (message: string, exitStatus = 1): CommandResult => {
      complain(invocation, message);
      return { exitStatus };
    };
    const choose = <Value extends string>(
      id: "from" | "to" | "round" | "invalid",
      groups: readonly (readonly [Value])[],
      otherwise: Value,
    ): Value => {
      const match = matchArgument(last(id) ?? otherwise, "", groups);
      return match.ok ? match.value : otherwise;
    };
    const formatText = last("format");
    const format = parseFormat(formatText ?? "%f");
    if (typeof format === "string") {
      return abort(format);
    }
    const to = choose("to", TO_SCALES, "none");
    if (has("grouping") && formatText !== undefined) {
      return abort("--grouping cannot be combined with --format");
    }
    if (has("grouping") && to !== "none") {
      return abort("grouping cannot be combined with --to");
    }
    const settings: Settings = {
      from: choose("from", FROM_SCALES, "none"),
      to,
      fromUnit: parseUnit(last("from-unit") ?? "1") ?? 1n,
      toUnit: parseUnit(last("to-unit") ?? "1") ?? 1n,
      rounding: choose("round", ROUNDINGS, "from-zero"),
      format,
      padding: format.padding === 0 ? Number(last("padding") ?? 0) : format.padding,
      unitSuffix: last("suffix") ?? "",
      delimiter: last("delimiter"),
    };
    const invalid = choose("invalid", INVALID_MODES, "abort");
    const parsedFields = parseFields(last("field") ?? "1");
    const isWanted = typeof parsedFields === "string" ? () => false : parsedFields;

    const failures: string[] = [];
    /** Converts a line; `undefined` after an error that ends the command. */
    const convertLine = (line: string): string | undefined => {
      const separator = settings.delimiter ?? " ";
      let text = "";
      for (const [index, field] of splitFields(line, settings.delimiter).entries()) {
        text += index === 0 ? "" : separator;
        const converted: Conversion = isWanted(index + 1)
          ? convertField(field, index + 1, settings)
          : { ok: true, text: field };
        if (!converted.ok) {
          if (invalid !== "ignore") {
            complain(invocation, converted.message);
          }
          if (invalid === "abort") {
            stdout(text);
            return undefined;
          }
          failures.push(field);
        }
        text += converted.ok ? converted.text : field;
      }
      return text;
    };

    const end = has("zero-terminated") ? "\0" : "\n";
    const input = readLines(invocation, end);
    if (input === undefined) {
      return TERMINAL_INPUT;
    }
    const header = operands.length === 0 && has("header") ? Number(last("header") ?? 1) : 0;
    for (const [index, line] of input.records.entries()) {
      const converted = index < header ? line : convertLine(line);
      if (converted === undefined) {
        return { exitStatus: CONVERSION_FAILURE };
      }
      const isLast = index === input.records.length - 1;
      stdout(converted + (isLast && !input.terminated ? "" : end));
    }
    return { exitStatus: invalid === "fail" && failures.length > 0 ? CONVERSION_FAILURE : 0 };
  },
});

/** The operands, or the lines of standard input; `undefined` for the terminal. */
function readLines(
  invocation: CommandInvocation,
  end: string,
): ReturnType<typeof splitRecords> | undefined {
  if (invocation.operands.length > 0) {
    return { records: invocation.operands, terminated: true };
  }
  const input = new InputReader(invocation).readStdin();
  if (input.kind === "terminal") {
    return undefined;
  }
  if (input.kind !== "text") {
    complain(invocation, "error reading input: Is a directory");
    return { records: [], terminated: true };
  }
  return splitRecords(input.text, end);
}

// The coreutils command `split` 9.7, following `src/split.c`: writes its input to several files,
// 1000 lines each or as many as `-l` says, in parts of `-b` bytes, of whole lines up to `-C`
// bytes, or in `-n` parts of the same size (`l/N` without splitting lines, `r/N` line by line in
// turn, `K/N` only the K-th part to standard output). The files are called `xaa`, `xab` and so on;
// `-d` and `-x` count with digits, `-a` sets the length. Without `-a` the names grow before they
// run out: `xyz` is followed by `xzaaa`.
//
// The game's files hold text only, so parts that cut a character in two are not simulated, as is
// `--filter`.

import { type CommandInvocation, defineCommand, type OptionFailure } from "../command-registry";
import { writeFile } from "../fs-write";
import type { CommandResult } from "../interpreter";
import type { ParsedOption } from "../options";
import { localeQuote, shellQuote, shellQuoteAlways } from "../quote";
import type { World } from "../world";
import { UINTMAX_MAX, xnumtoumax } from "../xstrtol";
import { COUNT_SUFFIXES, INVALID_UTF8, STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";
import {
  complain,
  extraOperand,
  fail,
  FAILURE,
  fromByteString,
  hasOption,
  HELP_AND_VERSION,
  InputReader,
  IS_A_DIRECTORY,
  LARGE_OUTPUT,
  lastArgument,
  toByteString,
  usageError,
  WRITE_ERROR_MESSAGES,
  writeByteString,
} from "./text-input";

type SplitOption =
  | "bytes"
  | "lines"
  | "line-bytes"
  | "number"
  | "elide-empty-files"
  | "unbuffered"
  | "suffix-length"
  | "additional-suffix"
  | "numeric-suffixes"
  | "hex-suffixes"
  | "filter"
  | "verbose"
  | "separator"
  | "io-blksize"
  | "digits"
  | "help"
  | "version";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

const DEFAULT_LINES = 1000;

export const split = defineCommand<SplitOption>({
  name: "split",
  options: [
    { id: "bytes", short: "b", long: "bytes", argument: "required" },
    { id: "lines", short: "l", long: "lines", argument: "required" },
    { id: "line-bytes", short: "C", long: "line-bytes", argument: "required" },
    { id: "number", short: "n", long: "number", argument: "required" },
    { id: "elide-empty-files", short: "e", long: "elide-empty-files", argument: "none" },
    { id: "unbuffered", short: "u", long: "unbuffered", argument: "none" },
    { id: "suffix-length", short: "a", long: "suffix-length", argument: "required" },
    { id: "additional-suffix", long: "additional-suffix", argument: "required" },
    { id: "numeric-suffixes", long: "numeric-suffixes", argument: "optional" },
    { id: "numeric-suffixes", short: "d", argument: "none" },
    { id: "hex-suffixes", long: "hex-suffixes", argument: "optional" },
    { id: "hex-suffixes", short: "x", argument: "none" },
    { id: "filter", long: "filter", argument: "required" },
    { id: "verbose", long: "verbose", argument: "none" },
    { id: "separator", short: "t", long: "separator", argument: "required" },
    { id: "io-blksize", long: "-io-blksize", argument: "required" },
    ...HELP_AND_VERSION,
    ...DIGITS.map((digit) => ({
      id: "digits" as const,
      short: digit,
      argument: "optional" as const,
    })),
  ],
  simulated: [
    "bytes",
    "lines",
    "line-bytes",
    "number",
    "elide-empty-files",
    "suffix-length",
    "additional-suffix",
    "numeric-suffixes",
    "hex-suffixes",
    "verbose",
    "digits",
  ],
  usageErrorStatus: FAILURE,
  checkOption: checkSplitOption,
  run: runSplit,
});

/** How `split` cuts its input. */
type Method =
  | { readonly kind: "lines" | "bytes" | "line-bytes"; readonly size: number }
  | {
      readonly kind: "number";
      readonly by: "bytes" | "lines" | "round-robin";
      readonly count: number;
      /** The part that goes to standard output, from 1. */
      readonly only: number | undefined;
    };

/** The most files the game writes in one go, and the longest suffix it gives them. */
const MAX_PARTS = 5000;
const MAX_SUFFIX_LENGTH = 200;

const RANGE_ERROR = ": Numerical result out of range";

/** Reads a number from 1 on, or returns `MESSAGE: ‘TEXT’`. */
function readPositive(text: string, message: string, suffixes: string): number | string {
  const value = xnumtoumax(text, suffixes);
  if (value === undefined) {
    return `${message}: ${localeQuote(text)}`;
  }
  if (value === 0n) {
    return `${message}: ${localeQuote(text)}${RANGE_ERROR}`;
  }
  return value === UINTMAX_MAX
    ? `${message}: ${localeQuote(text)}: Value too large for defined data type`
    : Number(value);
}

/** The method that `option` sets, the error for its argument, or `undefined`. */
function readMethod(option: ParsedOption<SplitOption>): Method | string | undefined {
  const argument = option.argument ?? "";
  switch (option.id) {
    case "lines":
    case "digits": {
      const text = option.id === "digits" ? option.name.slice(1) + argument : argument;
      const size = readPositive(text, "invalid number of lines", "");
      return typeof size === "string" ? size : { kind: "lines", size };
    }
    case "bytes":
    case "line-bytes": {
      const size = readPositive(argument, "invalid number of bytes", COUNT_SUFFIXES);
      return typeof size === "string" ? size : { kind: option.id, size };
    }
    case "number": {
      const match = /^([lr]\/)?(?:(.*?)\/)?(.*)$/su.exec(argument);
      const by = match?.[1] === "l/" ? "lines" : match?.[1] === "r/" ? "round-robin" : "bytes";
      const count = readPositive(match?.[3] ?? "", "invalid number of chunks", "");
      if (typeof count === "string") {
        return count;
      }
      const onlyText = match?.[2];
      if (onlyText === undefined) {
        return { kind: "number", by, count, only: undefined };
      }
      const only = readPositive(onlyText, "invalid chunk number", "");
      if (typeof only === "string") {
        return only;
      }
      return only > count
        ? `invalid chunk number: ${localeQuote(onlyText)}${RANGE_ERROR}`
        : { kind: "number", by, count, only };
    }
    case "elide-empty-files":
    case "unbuffered":
    case "suffix-length":
    case "additional-suffix":
    case "numeric-suffixes":
    case "hex-suffixes":
    case "filter":
    case "verbose":
    case "separator":
    case "io-blksize":
    case "help":
    case "version":
      return undefined;
  }
}

function checkSplitOption(
  option: ParsedOption<SplitOption>,
  before: readonly ParsedOption<SplitOption>[],
): OptionFailure | undefined {
  const argument = option.argument ?? "";
  const method = readMethod(option);
  if (method !== undefined) {
    const digitsOnly = (id: SplitOption) => id === "digits";
    const earlier = before.filter((other) => typeof readMethod(other) === "object");
    // `-5 -5` is one number written twice, but `-l 5 -b 5` is two methods.
    if (earlier.some((other) => !(digitsOnly(other.id) && digitsOnly(option.id)))) {
      return { message: "cannot split in more than one way", tryHelp: true };
    }
    return typeof method === "string" ? { message: method, tryHelp: false } : undefined;
  }
  switch (option.id) {
    case "suffix-length":
      return xnumtoumax(argument, "") === undefined
        ? { message: `invalid suffix length: ${localeQuote(argument)}`, tryHelp: false }
        : undefined;
    case "additional-suffix":
      return argument.includes("/")
        ? {
            message: `invalid suffix ${localeQuote(argument)}, contains directory separator`,
            tryHelp: true,
          }
        : undefined;
    case "numeric-suffixes":
    case "hex-suffixes": {
      const [digits, kind] =
        option.id === "numeric-suffixes" ? [/^\d*$/u, "numerical"] : [/^[\da-f]*$/u, "hexadecimal"];
      return digits.test(argument)
        ? undefined
        : {
            message: `${localeQuote(argument)}: invalid start value for ${kind} suffix`,
            tryHelp: true,
          };
    }
    case "bytes":
    case "lines":
    case "line-bytes":
    case "number":
    case "digits":
    case "elide-empty-files":
    case "unbuffered":
    case "filter":
    case "verbose":
    case "separator":
    case "io-blksize":
    case "help":
    case "version":
      return undefined;
  }
}

function runSplit(invocation: CommandInvocation<SplitOption>): CommandResult {
  const { options } = invocation;
  const extra = extraOperand(invocation, 2);
  if (extra !== undefined) {
    return extra;
  }
  const methods = options.map(readMethod).filter((method) => typeof method === "object");
  const method: Method = methods.at(-1) ?? { kind: "lines", size: DEFAULT_LINES };
  const [operand = STDIN_OPERAND, prefix = "x"] = invocation.operands;
  if (method.kind === "number" && method.count > MAX_PARTS) {
    return LARGE_OUTPUT;
  }
  const names = suffixSettings(options, method);
  if (typeof names === "string") {
    return usageErrorOrFail(invocation, names);
  }
  if (names.length > MAX_SUFFIX_LENGTH) {
    return LARGE_OUTPUT;
  }
  const input = new InputReader(invocation).read(operand);
  switch (input.kind) {
    case "terminal":
      return TERMINAL_INPUT;
    case "failed":
      return fail(
        invocation,
        `cannot open ${shellQuoteAlways(operand)} for reading: ${input.message}`,
      );
    case "directory":
      return fail(invocation, `${shellQuote(operand)}: ${IS_A_DIRECTORY}`);
    case "text":
      break;
  }
  const parts = splitBytes(toByteString(input.text), method);
  if (method.kind === "number" && method.only !== undefined) {
    return writeByteString(invocation, parts[method.only - 1] ?? "") ?? { exitStatus: 0 };
  }
  const kept = hasOption(invocation, "elide-empty-files")
    ? parts.filter((part) => part !== "")
    : parts;
  if (kept.length > MAX_PARTS) {
    return LARGE_OUTPUT;
  }
  const texts: string[] = [];
  for (const part of kept) {
    const text = fromByteString(part);
    if (text === undefined) {
      return INVALID_UTF8;
    }
    texts.push(text);
  }
  return writeParts(invocation, texts, prefix, names);
}

/** Only the check of the suffix length has no "Try ... --help" line. */
function usageErrorOrFail(invocation: CommandInvocation, message: string): CommandResult {
  return message.startsWith("the suffix length")
    ? fail(invocation, message)
    : usageError(invocation, message);
}

function writeParts(
  invocation: CommandInvocation<SplitOption>,
  texts: readonly string[],
  prefix: string,
  names: SuffixSettings,
): CommandResult {
  const { session, clock } = invocation;
  const additional = lastArgument(invocation.options, "additional-suffix") ?? "";
  let world: World = invocation.world;
  for (const [index, text] of texts.entries()) {
    const suffix = partSuffix(names, index);
    if (suffix === undefined) {
      complain(invocation, "output file suffixes exhausted");
      return { exitStatus: FAILURE, world };
    }
    const path = prefix + suffix + additional;
    if (hasOption(invocation, "verbose")) {
      invocation.stdout(`creating file ${shellQuoteAlways(path)}\n`);
    }
    const written = writeFile(world, session, { path, text, mode: "truncate" }, clock);
    if (!written.ok) {
      complain(invocation, `${shellQuote(path)}: ${WRITE_ERROR_MESSAGES[written.error]}`);
      return { exitStatus: FAILURE, world };
    }
    world = written.world;
  }
  return { exitStatus: 0, world };
}

/** How the names of the parts count. */
export interface SuffixSettings {
  readonly alphabet: string;
  readonly length: number;
  /** Whether the names get longer before they run out. */
  readonly widens: boolean;
  readonly start: number;
}

/** The suffixes that the options ask for, or the error for a length that is too short. */
function suffixSettings(
  options: readonly ParsedOption<SplitOption>[],
  method: Method,
): SuffixSettings | string {
  const kind = options.findLast(({ id }) => id === "numeric-suffixes" || id === "hex-suffixes");
  const alphabet =
    kind === undefined
      ? "abcdefghijklmnopqrstuvwxyz"
      : kind.id === "hex-suffixes"
        ? "0123456789abcdef"
        : "0123456789";
  const start = kind?.argument ?? "";
  const startValue = start === "" ? 0 : parseInt(start, alphabet.length);
  const lengthArgument = Number(
    xnumtoumax(lastArgument(options, "suffix-length") ?? "0", "") ?? 0n,
  );
  if (start.length > (lengthArgument === 0 ? 2 : lengthArgument) && method.kind !== "number") {
    return `${alphabet.length === 10 ? "numerical" : "hexadecimal"} suffix start value is too large for the suffix length`;
  }
  let needed = 0;
  if (method.kind === "number") {
    // The names of a fixed number of parts are long enough from the start.
    const last = method.count - 1 + (startValue < method.count ? startValue : 0);
    needed = last.toString(alphabet.length).length;
  }
  if (lengthArgument > 0) {
    return lengthArgument < needed
      ? `the suffix length needs to be at least ${String(needed)}`
      : { alphabet, length: lengthArgument, widens: false, start: startValue };
  }
  return {
    alphabet,
    length: Math.max(2, needed, start.length),
    widens: method.kind !== "number" && start === "",
    start: startValue,
  };
}

/**
 * The suffix of the part `index`, or `undefined` once all are used. When names may widen, the
 * last letter in front (`z`, `9`) is kept for longer names: `yz` is followed by `zaaa`.
 */
export function partSuffix(settings: SuffixSettings, index: number): string | undefined {
  const { alphabet, widens } = settings;
  const base = alphabet.length;
  let { length } = settings;
  let position = index + settings.start;
  let front = "";
  while (widens && position >= (base - 1) * base ** (length - 1)) {
    position -= (base - 1) * base ** (length - 1);
    front += alphabet[base - 1] ?? "";
    length++;
  }
  if (position >= base ** length) {
    return undefined;
  }
  let suffix = "";
  for (let place = 0; place < length; place++) {
    suffix = (alphabet[position % base] ?? "") + suffix;
    position = Math.floor(position / base);
  }
  return front + suffix;
}

/** The parts of the byte string `bytes`. */
export function splitBytes(bytes: string, method: Method): readonly string[] {
  switch (method.kind) {
    case "lines": {
      const lines = linesOf(bytes);
      return groupsOf(lines.length, method.size).map(([start, end]) =>
        lines.slice(start, end).join(""),
      );
    }
    case "bytes":
      return groupsOf(bytes.length, method.size).map(([start, end]) => bytes.slice(start, end));
    case "line-bytes":
      return fillWithLines(bytes, method.size);
    case "number":
      return splitInto(bytes, method.by, method.count);
  }
}

/** The lines of `bytes` with their newlines. */
function linesOf(bytes: string): readonly string[] {
  return bytes.match(/[^\n]*\n|[^\n]+$/gu) ?? [];
}

function groupsOf(length: number, size: number): readonly (readonly [number, number])[] {
  return Array.from({ length: Math.ceil(length / size) }, (_, index) => [
    index * size,
    (index + 1) * size,
  ]);
}

/** `-C`: as many whole lines as fit into `size` bytes; a longer line is cut. */
function fillWithLines(bytes: string, size: number): readonly string[] {
  const parts: string[] = [];
  let part = "";
  for (const line of linesOf(bytes)) {
    let rest = line;
    if (part !== "" && part.length + rest.length > size) {
      parts.push(part);
      part = "";
    }
    while (rest.length > size) {
      parts.push(rest.slice(0, size));
      rest = rest.slice(size);
    }
    part += rest;
  }
  return part === "" ? parts : [...parts, part];
}

/** `-n`: `count` parts, some of which may be empty. */
function splitInto(
  bytes: string,
  by: "bytes" | "lines" | "round-robin",
  count: number,
): readonly string[] {
  // The first parts get one byte more if the size does not divide evenly.
  const size = Math.floor(bytes.length / count);
  const larger = bytes.length % count;
  const startOf = (part: number) => part * size + Math.min(part, larger);
  const numbers = Array.from({ length: count }, (_, part) => part);
  if (by === "bytes") {
    return numbers.map((part) => bytes.slice(startOf(part), startOf(part + 1)));
  }
  const lines = linesOf(bytes);
  const parts = numbers.map((): string[] => []);
  let position = 0;
  let current = 0;
  for (const [index, line] of lines.entries()) {
    if (by === "round-robin") {
      current = index % count;
    } else {
      // A line belongs to the part in which it starts.
      while (current < count - 1 && position >= startOf(current + 1)) {
        current++;
      }
    }
    parts[current]?.push(line);
    position += line.length;
  }
  return parts.map((part) => part.join(""));
}

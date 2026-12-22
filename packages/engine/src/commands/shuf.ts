// The coreutils command `shuf` 9.7, following `src/shuf.c`: writes the lines of its input, its
// arguments (`-e`) or the numbers of a range (`-i LO-HI`) in random order. `-n` limits the number
// of lines, `-r` lets lines repeat and `-o` writes to a file.
//
// The engine has no source of randomness for commands, so the generator starts from the game
// time: the same input at the same time gives the same order, a second later another one.
// `--random-source` is not simulated.

import { type CommandInvocation, defineCommand, type OptionFailure } from "../command-registry";
import { writeFile } from "../fs-write";
import type { CommandResult } from "../interpreter";
import { MAX_TEXT_LENGTH } from "../limits";
import type { ParsedOption } from "../options";
import { localeQuote, shellQuote } from "../quote";
import { createRandom, type RandomGenerator } from "../random";
import { xnumtoumax } from "../xstrtol";
import { STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";
import {
  extraOperand,
  fail,
  FAILURE,
  hasOption,
  HELP_AND_VERSION,
  InputReader,
  IS_A_DIRECTORY,
  LARGE_OUTPUT,
  lastArgument,
  splitRecords,
  usageError,
  WRITE_ERROR_MESSAGES,
} from "./text-input";

type ShufOption =
  | "echo"
  | "input-range"
  | "head-count"
  | "output"
  | "random-source"
  | "repeat"
  | "zero-terminated"
  | "help"
  | "version";

export const shuf = defineCommand<ShufOption>({
  name: "shuf",
  options: [
    { id: "echo", short: "e", long: "echo", argument: "none" },
    { id: "input-range", short: "i", long: "input-range", argument: "required" },
    { id: "head-count", short: "n", long: "head-count", argument: "required" },
    { id: "output", short: "o", long: "output", argument: "required" },
    { id: "random-source", long: "random-source", argument: "required" },
    { id: "repeat", short: "r", long: "repeat", argument: "none" },
    { id: "zero-terminated", short: "z", long: "zero-terminated", argument: "none" },
    ...HELP_AND_VERSION,
  ],
  simulated: ["echo", "input-range", "head-count", "output", "repeat", "zero-terminated"],
  usageErrorStatus: FAILURE,
  checkOption: checkShufOption,
  run: runShuf,
});

/** The range of `-i`; one with no numbers (`5-4`) is allowed. */
interface NumberRange {
  readonly low: bigint;
  readonly count: bigint;
}

/** Reads `LO-HI`, or returns the text that shuf's error quotes. */
function readRange(text: string): NumberRange | string {
  const dash = text.indexOf("-");
  if (dash < 0) {
    return text;
  }
  const [lowText, highText] = [text.slice(0, dash), text.slice(dash + 1)];
  const low = xnumtoumax(lowText, "");
  if (low === undefined) {
    return lowText;
  }
  const high = xnumtoumax(highText, "");
  if (high === undefined) {
    return highText;
  }
  return high + 1n < low ? text : { low, count: high - low + 1n };
}

function checkShufOption(
  option: ParsedOption<ShufOption>,
  before: readonly ParsedOption<ShufOption>[],
): OptionFailure | undefined {
  const failure = (message: string): OptionFailure => ({ message, tryHelp: false });
  const argument = option.argument ?? "";
  switch (option.id) {
    case "input-range": {
      if (before.some((earlier) => earlier.id === "input-range")) {
        return failure("multiple -i options specified");
      }
      const range = readRange(argument);
      return typeof range === "string"
        ? failure(`invalid input range: ${localeQuote(range)}`)
        : undefined;
    }
    case "head-count":
      return xnumtoumax(argument, "") === undefined
        ? failure(`invalid line count: ${localeQuote(argument)}`)
        : undefined;
    case "output": {
      const earlier = lastArgument(before, "output");
      return earlier !== undefined && earlier !== argument
        ? failure("multiple output files specified")
        : undefined;
    }
    case "echo":
    case "repeat":
    case "random-source":
    case "zero-terminated":
    case "help":
    case "version":
      return undefined;
  }
}

/** The lines `shuf` chooses from, by their index. */
interface Choices {
  readonly count: number;
  readonly at: (index: number) => string;
}

function runShuf(invocation: CommandInvocation<ShufOption>): CommandResult {
  const { options, operands } = invocation;
  const echo = hasOption(invocation, "echo");
  const rangeText = lastArgument(options, "input-range");
  if (echo && rangeText !== undefined) {
    return usageError(invocation, "cannot combine -e and -i options");
  }
  const extra = echo ? undefined : extraOperand(invocation, rangeText === undefined ? 1 : 0);
  if (extra !== undefined) {
    return extra;
  }
  // `-n` may be given several times; the smallest number counts.
  const limits = options
    .filter((option) => option.id === "head-count")
    .map((option) => xnumtoumax(option.argument ?? "", "") ?? 0n);
  const limit = limits.length === 0 ? undefined : limits.reduce((a, b) => (a < b ? a : b));
  const end = hasOption(invocation, "zero-terminated") ? "\0" : "\n";
  const repeat = hasOption(invocation, "repeat");

  let choices: Choices = { count: 0, at: () => "" };
  if (echo) {
    choices = listChoices(operands);
  } else if (rangeText !== undefined) {
    const range = readRange(rangeText);
    if (typeof range !== "string") {
      if (range.count > BigInt(MAX_TEXT_LENGTH) && (limit === undefined || limit === range.count)) {
        return LARGE_OUTPUT;
      }
      choices = {
        count: Number(range.count),
        at: (index) => (range.low + BigInt(index)).toString(),
      };
    }
  } else if (limit !== 0n) {
    const [operand = STDIN_OPERAND] = operands;
    const input = new InputReader(invocation).read(operand);
    switch (input.kind) {
      case "terminal":
        return TERMINAL_INPUT;
      case "failed":
        return fail(invocation, `${shellQuote(operand)}: ${input.message}`);
      case "directory":
        return fail(invocation, `read error: ${IS_A_DIRECTORY}`);
      case "text":
        choices = listChoices(splitRecords(input.text, end).records);
    }
  }
  if (repeat && limit !== 0n && choices.count === 0) {
    return fail(invocation, "no lines to repeat");
  }
  const wanted = repeat
    ? Number(limit ?? BigInt(MAX_TEXT_LENGTH))
    : Math.min(choices.count, Number(limit ?? BigInt(choices.count)));
  // Endless output (`-r` without `-n`) and very long output end with a notice.
  if (wanted >= MAX_TEXT_LENGTH) {
    return LARGE_OUTPUT;
  }
  const random = createRandom(invocation.clock.now() >>> 0);
  const indexes = repeat
    ? Array.from({ length: wanted }, () => randomIndex(random, choices.count))
    : randomOrder(random, choices.count, wanted);
  const text = indexes.map((index) => choices.at(index) + end).join("");
  const output = lastArgument(options, "output");
  if (output === undefined) {
    invocation.stdout(text);
    return { exitStatus: 0 };
  }
  const written = writeFile(
    invocation.world,
    invocation.session,
    { path: output, text, mode: "truncate" },
    invocation.clock,
  );
  return written.ok
    ? { exitStatus: 0, world: written.world }
    : fail(invocation, `${shellQuote(output)}: ${WRITE_ERROR_MESSAGES[written.error]}`);
}

function listChoices(lines: readonly string[]): Choices {
  return { count: lines.length, at: (index) => lines[index] ?? "" };
}

/** A random index below `count`, which may be larger than the generator's 2^32. */
function randomIndex(random: RandomGenerator, count: number): number {
  return Math.floor(random.next() * count);
}

/** The first `wanted` places of a random order of `count` indexes (Fisher and Yates). */
function randomOrder(random: RandomGenerator, count: number, wanted: number): number[] {
  // Only places that were swapped are kept, so a huge range needs little memory.
  const moved = new Map<number, number>();
  const order: number[] = [];
  for (let place = 0; place < wanted; place++) {
    const other = place + randomIndex(random, count - place);
    order.push(moved.get(other) ?? other);
    moved.set(other, moved.get(place) ?? place);
  }
  return order;
}

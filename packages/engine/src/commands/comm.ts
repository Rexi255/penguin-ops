// The coreutils command `comm` 9.7, following `src/comm.c`: compares two sorted files line by line
// and writes three columns: lines only in the first file, only in the second, and in both. `-1`,
// `-2` and `-3` leave a column out, `--total` adds the counts. comm.c complains about a file that
// is not sorted once a line had no partner, unless `--check-order` or `--nocheck-order` is given.

import { compareNames } from "../collation";
import { type CommandInvocation, defineCommand, type OptionFailure } from "../command-registry";
import type { CommandResult } from "../interpreter";
import type { ParsedOption } from "../options";
import { shellQuote } from "../quote";
import {
  complain,
  fail,
  FAILURE,
  hasOption,
  HELP_AND_VERSION,
  lastArgument,
  needsTwoOperands,
} from "./text-input";
import { readTwoFiles } from "./two-files";

type CommOption =
  | "hide-1"
  | "hide-2"
  | "hide-3"
  | "check-order"
  | "nocheck-order"
  | "output-delimiter"
  | "total"
  | "zero-terminated"
  | "help"
  | "version";

export const comm = defineCommand<CommOption>({
  name: "comm",
  options: [
    { id: "check-order", long: "check-order", argument: "none" },
    { id: "nocheck-order", long: "nocheck-order", argument: "none" },
    { id: "output-delimiter", long: "output-delimiter", argument: "required" },
    { id: "total", long: "total", argument: "none" },
    { id: "zero-terminated", short: "z", long: "zero-terminated", argument: "none" },
    { id: "hide-1", short: "1", argument: "none" },
    { id: "hide-2", short: "2", argument: "none" },
    { id: "hide-3", short: "3", argument: "none" },
    ...HELP_AND_VERSION,
  ],
  simulated: [
    "check-order",
    "nocheck-order",
    "output-delimiter",
    "total",
    "zero-terminated",
    "hide-1",
    "hide-2",
    "hide-3",
  ],
  usageErrorStatus: FAILURE,
  checkOption: checkCommOption,
  run: runComm,
});

function checkCommOption(
  option: ParsedOption<CommOption>,
  before: readonly ParsedOption<CommOption>[],
): OptionFailure | undefined {
  const earlier = lastArgument(before, "output-delimiter");
  return option.id === "output-delimiter" && earlier !== undefined && earlier !== option.argument
    ? { message: "multiple output delimiters specified", tryHelp: false }
    : undefined;
}

function runComm(invocation: CommandInvocation<CommOption>): CommandResult {
  const operandError = needsTwoOperands(invocation);
  if (operandError !== undefined) {
    return operandError;
  }
  const end = hasOption(invocation, "zero-terminated") ? "\0" : "\n";
  const files = readTwoFiles(invocation, end, shellQuote);
  if (!("first" in files)) {
    return files;
  }
  const { first, second } = files;
  const checksAlways = hasOption(invocation, "check-order");
  const checksNever = hasOption(invocation, "nocheck-order");
  const delimiter = lastArgument(invocation.options, "output-delimiter") ?? "\t";
  const separator = delimiter === "" ? "\0" : delimiter;
  const shows = [
    !hasOption(invocation, "hide-1"),
    !hasOption(invocation, "hide-2"),
    !hasOption(invocation, "hide-3"),
  ] as const;
  const prefixes = [
    "",
    shows[0] ? separator : "",
    (shows[0] ? separator : "") + (shows[1] ? separator : ""),
  ] as const;
  const totals: [number, number, number] = [0, 0, 0];
  const write = (line: string, column: 0 | 1 | 2) => {
    totals[column]++;
    if (shows[column]) {
      invocation.stdout(prefixes[column] + line + end);
    }
  };

  let seenUnpairable = false;
  const disordered = [false, false];
  /** Complains if line `index` of a file sorts before the one above it, once for each file. */
  const isDisordered = (file: 0 | 1, index: number): boolean => {
    const lines = file === 0 ? first : second;
    const previous = lines[index - 1];
    const line = lines[index];
    if (
      checksNever ||
      !(checksAlways || seenUnpairable) ||
      disordered[file] === true ||
      previous === undefined ||
      line === undefined ||
      compareNames(previous, line) <= 0
    ) {
      return false;
    }
    complain(invocation, `file ${String(file + 1)} is not in sorted order`);
    disordered[file] = true;
    return true;
  };

  let i = 0;
  let j = 0;
  while (i < first.length || j < second.length) {
    const a = first[i];
    const b = second[j];
    const order = a === undefined ? 1 : b === undefined ? -1 : compareNames(a, b);
    if (order === 0) {
      write(b ?? "", 2);
    } else {
      seenUnpairable = true;
      write((order < 0 ? a : b) ?? "", order < 0 ? 0 : 1);
    }
    for (const file of [0, 1] as const) {
      const advances = file === 0 ? order <= 0 : order >= 0;
      if (!advances) {
        continue;
      }
      const next = file === 0 ? ++i : ++j;
      const length = file === 0 ? first.length : second.length;
      // At the end of a file comm.c looks at its last two lines again.
      if (isDisordered(file, next < length ? next : length - 1) && checksAlways) {
        return { exitStatus: FAILURE };
      }
    }
  }
  if (hasOption(invocation, "total")) {
    invocation.stdout([...totals, "total"].join(separator) + end);
  }
  return disordered.includes(true)
    ? fail(invocation, "input is not in sorted order")
    : { exitStatus: 0 };
}

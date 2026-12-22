// The coreutils command `cut` 9.7, following `src/cut.c` and `src/set-fields.c`: writes the bytes
// (`-b`), characters (`-c`, which are bytes too in Debian 13) or fields (`-f`) of each line that a
// list such as `1,3-5,7-` selects, always in the order of the line. Fields end at a tab or at the
// delimiter of `-d`; `-s` leaves out lines without one, `--complement` turns the selection around
// and `--output-delimiter` changes what stands between the selected parts. A byte selection that
// cuts a character in two gives bytes that the game cannot show.

import { type CommandInvocation, defineCommand, type OptionFailure } from "../command-registry";
import type { CommandResult } from "../interpreter";
import type { ParsedOption } from "../options";
import { localeQuote } from "../quote";
import { UINTMAX_MAX } from "../xstrtol";
import {
  FAILURE,
  filterInputs,
  hasOption,
  HELP_AND_VERSION,
  lastArgument,
  splitRecords,
  toByteString,
  usageError,
  writeByteString,
} from "./text-input";

type CutOption =
  | "bytes"
  | "characters"
  | "fields"
  | "delimiter"
  | "n"
  | "only-delimited"
  | "output-delimiter"
  | "complement"
  | "zero-terminated"
  | "help"
  | "version";

export const cut = defineCommand<CutOption>({
  name: "cut",
  options: [
    { id: "bytes", short: "b", long: "bytes", argument: "required" },
    { id: "characters", short: "c", long: "characters", argument: "required" },
    { id: "fields", short: "f", long: "fields", argument: "required" },
    { id: "delimiter", short: "d", long: "delimiter", argument: "required" },
    { id: "only-delimited", short: "s", long: "only-delimited", argument: "none" },
    { id: "output-delimiter", long: "output-delimiter", argument: "required" },
    { id: "complement", long: "complement", argument: "none" },
    { id: "zero-terminated", short: "z", long: "zero-terminated", argument: "none" },
    ...HELP_AND_VERSION,
    { id: "n", short: "n", argument: "none" },
  ],
  // cut.c accepts `-n` and ignores it.
  simulated: [
    "bytes",
    "characters",
    "fields",
    "delimiter",
    "only-delimited",
    "output-delimiter",
    "complement",
    "zero-terminated",
    "n",
  ],
  usageErrorStatus: FAILURE,
  checkOption: checkCutOption,
  run: runCut,
});

function isListOption(id: CutOption): boolean {
  return id === "bytes" || id === "characters" || id === "fields";
}

function checkCutOption(
  option: ParsedOption<CutOption>,
  before: readonly ParsedOption<CutOption>[],
): OptionFailure | undefined {
  if (isListOption(option.id) && before.some((earlier) => isListOption(earlier.id))) {
    return { message: "only one list may be specified", tryHelp: true };
  }
  if (option.id === "delimiter" && toByteString(option.argument ?? "").length > 1) {
    return { message: "the delimiter must be a single character", tryHelp: true };
  }
  return undefined;
}

/** A selected range of 1-based positions, both ends included. */
export interface PositionRange {
  readonly first: number;
  readonly last: number;
}

class ListError extends Error {}

/**
 * Reads the list of `-b`, `-c` or `-f` like `set_fields`: ranges in ascending order, with those
 * that overlap merged. Returns the message of cut's error for an invalid list.
 */
export function parseList(list: string, fields: boolean): readonly PositionRange[] | string {
  try {
    const ranges = list.split(/[, \t]/u).map((item) => parseRange(item, fields));
    return mergeRanges(ranges);
  } catch (error) {
    if (error instanceof ListError) {
      return error.message;
    }
    throw error;
  }
}

function parseRange(item: string, fields: boolean): PositionRange {
  const ends = item.split("-");
  if (ends.length > 2) {
    throw new ListError(fields ? "invalid field range" : "invalid byte or character range");
  }
  const [first, last] = ends.map((end) => parsePosition(end, fields));
  if (ends.length === 1) {
    const position = first ?? 0;
    if (position === 0) {
      throw new ListError(numberedFromOne(fields));
    }
    return { first: position, last: position };
  }
  if (first === undefined && last === undefined) {
    throw new ListError("invalid range with no endpoint: -");
  }
  if (first === 0) {
    throw new ListError(numberedFromOne(fields));
  }
  const start = first ?? 1;
  const end = last ?? Infinity;
  if (end < start) {
    throw new ListError("invalid decreasing range");
  }
  return { first: start, last: end };
}

function numberedFromOne(fields: boolean): string {
  return fields ? "fields are numbered from 1" : "byte/character positions are numbered from 1";
}

/** One number of a range, `undefined` for an end left out. */
function parsePosition(text: string, fields: boolean): number | undefined {
  if (text === "") {
    return undefined;
  }
  const digits = /^\d*/u.exec(text)?.[0] ?? "";
  if (digits.length < text.length) {
    const rest = localeQuote(text.slice(digits.length));
    throw new ListError(
      fields ? `invalid field value ${rest}` : `invalid byte/character position ${rest}`,
    );
  }
  if (BigInt(digits) >= UINTMAX_MAX) {
    throw new ListError(
      fields
        ? `field number ${localeQuote(digits)} is too large`
        : `byte/character offset ${localeQuote(digits)} is too large`,
    );
  }
  return Number(digits);
}

function mergeRanges(ranges: readonly PositionRange[]): readonly PositionRange[] {
  const merged: PositionRange[] = [];
  for (const range of ranges.toSorted((a, b) => a.first - b.first)) {
    const last = merged.at(-1);
    if (last !== undefined && range.first <= last.last) {
      merged[merged.length - 1] = { first: last.first, last: Math.max(last.last, range.last) };
    } else {
      merged.push(range);
    }
  }
  return merged;
}

/** The ranges between `ranges`, for `--complement`. */
function complementRanges(ranges: readonly PositionRange[]): readonly PositionRange[] {
  const gaps: PositionRange[] = [];
  let next = 1;
  for (const { first, last } of ranges) {
    if (first > next) {
      gaps.push({ first: next, last: first - 1 });
    }
    next = last + 1;
  }
  if (next !== Infinity) {
    gaps.push({ first: next, last: Infinity });
  }
  return gaps;
}

function runCut(invocation: CommandInvocation<CutOption>): CommandResult {
  const { options } = invocation;
  const list = options.find((option) => isListOption(option.id));
  if (list === undefined) {
    return usageError(invocation, "you must specify a list of bytes, characters, or fields");
  }
  const byFields = list.id === "fields";
  const delimiterArgument = lastArgument(options, "delimiter");
  if (!byFields && delimiterArgument !== undefined) {
    return usageError(
      invocation,
      "an input delimiter may be specified only when operating on fields",
    );
  }
  const onlyDelimited = hasOption(invocation, "only-delimited");
  if (!byFields && onlyDelimited) {
    return usageError(
      invocation,
      "suppressing non-delimited lines makes sense\n\tonly when operating on fields",
    );
  }
  const parsed = parseList(list.argument ?? "", byFields);
  if (typeof parsed === "string") {
    return usageError(invocation, parsed);
  }
  const ranges = hasOption(invocation, "complement") ? complementRanges(parsed) : parsed;
  const end = hasOption(invocation, "zero-terminated") ? "\0" : "\n";
  // An empty delimiter stands for NUL.
  const delimiter = delimiterArgument === "" ? "\0" : (delimiterArgument ?? "\t");
  const outputArgument = lastArgument(options, "output-delimiter");
  const outputDelimiter =
    outputArgument === undefined
      ? undefined
      : toByteString(outputArgument === "" ? "\0" : outputArgument);

  const cutRecord = (record: string, terminated: boolean): string | undefined => {
    if (!byFields) {
      return select(ranges, (first, last) => record.slice(first - 1, last)).join(
        outputDelimiter ?? "",
      );
    }
    if (!record.includes(delimiter) && !(delimiter === end && terminated)) {
      return onlyDelimited ? undefined : record;
    }
    const parts = record.split(delimiter);
    return select(ranges, (first, last) => parts.slice(first - 1, last))
      .flat()
      .join(outputDelimiter ?? delimiter);
  };
  return filterInputs(invocation, (text) => {
    const { records, terminated } = splitRecords(toByteString(text), end);
    // With the line end as the delimiter, the lines are the fields of one record.
    const units =
      byFields && delimiter === end && records.length > 0 ? [records.join(end)] : records;
    const output = units
      .map((unit) => cutRecord(unit, terminated))
      .filter((record) => record !== undefined)
      .map((record) => record + end)
      .join("");
    return writeByteString(invocation, output);
  });
}

/** What `take` gives for each range, without the ranges after the end of the line. */
function select<Part extends { readonly length: number }>(
  ranges: readonly PositionRange[],
  take: (first: number, last: number) => Part,
): Part[] {
  return ranges.map(({ first, last }) => take(first, last)).filter((part) => part.length > 0);
}

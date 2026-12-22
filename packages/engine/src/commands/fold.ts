// The coreutils command `fold` 9.7, following `src/fold.c`: breaks lines that are longer than 80
// columns, or the width of `-w`. `-s` breaks after the last blank that fits. A tab goes to the
// next tab stop and a backspace takes a column back, unless `-b` counts bytes. Every other byte is
// one column in Debian 13, so a break may cut a character outside ASCII in two, whose bytes the
// game cannot show. The obsolete form `-72` stands for `-w 72`.

import { defineCommand, type OptionFailure } from "../command-registry";
import type { ParsedOption } from "../options";
import { localeQuote } from "../quote";
import { UINTMAX_MAX, xnumtoumax } from "../xstrtol";
import {
  FAILURE,
  filterInputs,
  hasOption,
  HELP_AND_VERSION,
  toByteString,
  writeByteString,
} from "./text-input";

type FoldOption = "bytes" | "spaces" | "width" | "digits" | "help" | "version";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

const DEFAULT_WIDTH = 80;

const TAB_WIDTH = 8;

export const fold = defineCommand<FoldOption>({
  name: "fold",
  options: [
    { id: "bytes", short: "b", long: "bytes", argument: "none" },
    { id: "spaces", short: "s", long: "spaces", argument: "none" },
    { id: "width", short: "w", long: "width", argument: "required" },
    ...HELP_AND_VERSION,
    ...DIGITS.map((digit) => ({
      id: "digits" as const,
      short: digit,
      argument: "optional" as const,
    })),
  ],
  simulated: ["bytes", "spaces", "width", "digits"],
  usageErrorStatus: FAILURE,
  checkOption: checkFoldOption,
  run: (invocation) => {
    const widthOption = invocation.options.findLast((option) => widthText(option) !== undefined);
    const text = widthOption === undefined ? undefined : widthText(widthOption);
    const width = text === undefined ? DEFAULT_WIDTH : Number(xnumtoumax(text, "") ?? 0n);
    const settings = {
      width,
      bytes: hasOption(invocation, "bytes"),
      spaces: hasOption(invocation, "spaces"),
    };
    return filterInputs(invocation, (input) =>
      writeByteString(invocation, foldBytes(toByteString(input), settings)),
    );
  },
});

/** The width that `-w N` or `-N` gives. */
function widthText(option: ParsedOption<FoldOption>): string | undefined {
  switch (option.id) {
    case "width":
      return option.argument ?? "";
    case "digits":
      return option.name.slice(1) + (option.argument ?? "");
    case "bytes":
    case "spaces":
    case "help":
    case "version":
      return undefined;
  }
}

function checkFoldOption(option: ParsedOption<FoldOption>): OptionFailure | undefined {
  const text = widthText(option);
  if (text === undefined) {
    return undefined;
  }
  const value = xnumtoumax(text, "");
  if (value !== undefined && value > 0n && value < UINTMAX_MAX) {
    return undefined;
  }
  const reason = value === undefined ? "" : ": Numerical result out of range";
  return {
    message: `invalid number of columns: ${localeQuote(text)}${reason}`,
    tryHelp: false,
  };
}

interface FoldSettings {
  readonly width: number;
  readonly bytes: boolean;
  readonly spaces: boolean;
}

function foldBytes(input: string, settings: FoldSettings): string {
  let output = "";
  let line = "";
  let column = 0;
  for (const byte of input) {
    if (byte === "\n") {
      output += `${line}\n`;
      line = "";
      column = 0;
      continue;
    }
    let next = advance(column, byte, settings);
    while (next > settings.width && line !== "") {
      const cut = settings.spaces ? lastBlankEnd(line) : line.length;
      output += `${line.slice(0, cut)}\n`;
      line = line.slice(cut);
      column = Array.from(line).reduce((sum, kept) => advance(sum, kept, settings), 0);
      next = advance(column, byte, settings);
    }
    line += byte;
    column = next;
  }
  return output + line;
}

/** The index after the last blank of `line`, or its length without a blank. */
function lastBlankEnd(line: string): number {
  const last = Math.max(line.lastIndexOf(" "), line.lastIndexOf("\t"));
  return last < 0 ? line.length : last + 1;
}

/** fold.c's `adjust_column`: the column after `byte`. */
function advance(column: number, byte: string, settings: FoldSettings): number {
  if (settings.bytes) {
    return column + 1;
  }
  switch (byte) {
    case "\b":
      return Math.max(0, column - 1);
    case "\r":
      return 0;
    case "\t":
      return column + TAB_WIDTH - (column % TAB_WIDTH);
    default:
      return column + 1;
  }
}

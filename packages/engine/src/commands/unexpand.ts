// The coreutils command `unexpand` 9.7, following `src/unexpand.c`: writes its inputs with the
// blanks at the start of each line replaced by tabs. `-a` replaces all runs of two or more blanks
// before a tab stop, as does `-t`, which sets the tab stops (`tab-stops.ts`), unless
// `--first-only` is given. Every byte is one column in Debian 13.

import { defineCommand } from "../command-registry";
import { DIGITS, type NextTabStop, readTabStops, tabLists } from "./tab-stops";
import {
  fail,
  FAILURE,
  filterInputs,
  hasOption,
  HELP_AND_VERSION,
  toByteString,
  writeByteString,
} from "./text-input";

export const unexpand = defineCommand({
  name: "unexpand",
  options: [
    { id: "tabs", short: "t", long: "tabs", argument: "required" },
    { id: "all", short: "a", long: "all", argument: "none" },
    { id: "first-only", long: "first-only", argument: "none" },
    ...HELP_AND_VERSION,
    ...DIGITS.map((digit) => ({
      id: "digits" as const,
      short: digit,
      argument: "optional" as const,
    })),
  ],
  simulated: ["tabs", "all", "first-only", "digits"],
  usageErrorStatus: FAILURE,
  run: (invocation) => {
    const nextStop = readTabStops(tabLists(invocation.options));
    if (typeof nextStop === "string") {
      return fail(invocation, nextStop);
    }
    const entire =
      (hasOption(invocation, "all") || hasOption(invocation, "tabs")) &&
      !hasOption(invocation, "first-only");
    return filterInputs(invocation, (text) => {
      const lines = toByteString(text).split("\n");
      return writeByteString(
        invocation,
        lines.map((line) => unexpandLine(line, nextStop, entire)).join("\n"),
      );
    });
  },
});

/** One line of unexpand.c's loop, which keeps blanks back until it knows if a tab replaces them. */
function unexpandLine(line: string, nextStop: NextTabStop, entire: boolean): string {
  let output = "";
  let column = 0;
  let pending = "";
  let previousBlank = true;
  let blankBeforeStop = false;
  let convert = true;
  for (const byte of line) {
    if (!convert) {
      output += byte;
      continue;
    }
    let written = byte;
    const blank = byte === " " || byte === "\t";
    if (blank) {
      const stop = nextStop(column);
      if (stop === undefined) {
        convert = false;
      } else {
        if (byte === "\t") {
          column = stop;
          pending = pending === "" ? "" : `\t${pending.slice(1)}`;
        } else {
          column++;
          if (!(previousBlank && column === stop)) {
            blankBeforeStop ||= column === stop;
            pending += byte;
            previousBlank = true;
            continue;
          }
          written = "\t";
          pending = `\t${pending.slice(1)}`;
        }
        // The blanks before go, except a single one just before the last tab stop.
        pending = blankBeforeStop ? pending.slice(0, 1) : "";
      }
    } else {
      column = byte === "\b" ? Math.max(0, column - 1) : column + 1;
    }
    output += flush(pending, blankBeforeStop) + written;
    pending = "";
    blankBeforeStop = false;
    previousBlank = blank;
    convert &&= entire || blank;
  }
  return output + flush(pending, blankBeforeStop);
}

function flush(pending: string, blankBeforeStop: boolean): string {
  return pending.length > 1 && blankBeforeStop ? `\t${pending.slice(1)}` : pending;
}

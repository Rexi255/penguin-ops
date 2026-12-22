// The coreutils command `expand` 9.7, following `src/expand.c`: writes its inputs with every tab
// replaced by the spaces up to the next tab stop. `-t` sets the tab stops (`tab-stops.ts`), `-i`
// leaves the tabs after the first other character. Every byte is one column in Debian 13. The
// obsolete form `-4` stands for `-t 4`.

import { defineCommand } from "../command-registry";
import { MAX_TEXT_LENGTH } from "../limits";
import { DIGITS, type NextTabStop, readTabStops, tabLists } from "./tab-stops";
import {
  fail,
  FAILURE,
  filterInputs,
  hasOption,
  HELP_AND_VERSION,
  LARGE_OUTPUT,
  toByteString,
  writeByteString,
} from "./text-input";

export const expand = defineCommand({
  name: "expand",
  options: [
    { id: "initial", short: "i", long: "initial", argument: "none" },
    { id: "tabs", short: "t", long: "tabs", argument: "required" },
    ...HELP_AND_VERSION,
    ...DIGITS.map((digit) => ({
      id: "digits" as const,
      short: digit,
      argument: "optional" as const,
    })),
  ],
  simulated: ["initial", "tabs", "digits"],
  usageErrorStatus: FAILURE,
  run: (invocation) => {
    const nextStop = readTabStops(tabLists(invocation.options));
    if (typeof nextStop === "string") {
      return fail(invocation, nextStop);
    }
    const initial = hasOption(invocation, "initial");
    return filterInputs(invocation, (text) => {
      const expanded = expandBytes(toByteString(text), nextStop, initial);
      return expanded === undefined ? LARGE_OUTPUT : writeByteString(invocation, expanded);
    });
  },
});

/** `input` without tabs, or `undefined` if a tab stop is too far away for the game. */
function expandBytes(input: string, nextStop: NextTabStop, initial: boolean): string | undefined {
  let output = "";
  let column = 0;
  let convert = true;
  for (const byte of input) {
    if (byte === "\n") {
      output += byte;
      column = 0;
      convert = true;
      continue;
    }
    if (convert && byte === "\t") {
      // After the last tab stop a tab becomes one space.
      const next = nextStop(column) ?? column + 1;
      if (next - column > MAX_TEXT_LENGTH) {
        return undefined;
      }
      output += " ".repeat(next - column);
      column = next;
      continue;
    }
    output += byte;
    column = byte === "\b" ? Math.max(0, column - 1) : column + 1;
    if (initial && byte !== " " && byte !== "\t") {
      convert = false;
    }
  }
  return output;
}

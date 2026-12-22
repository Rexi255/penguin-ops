// The coreutils command `tac` 9.7, following `src/tac.c`: writes each input with its lines in
// reverse order, the last one first. A line keeps its end, so a last line without one runs into
// the next. `-s` sets another separator than the newline, `-b` attaches it to the start of the
// parts instead of their end. Separators that are regular expressions (`-r`) are not simulated.

import { defineCommand } from "../command-registry";
import { shellQuote, shellQuoteAlways } from "../quote";
import { STDIN_NAME, STDIN_OPERAND } from "./head-tail";
import {
  FAILURE,
  filterInputs,
  hasOption,
  HELP_AND_VERSION,
  IS_A_DIRECTORY,
  lastArgument,
} from "./text-input";

export const tac = defineCommand({
  name: "tac",
  options: [
    { id: "before", short: "b", long: "before", argument: "none" },
    { id: "regex", short: "r", long: "regex", argument: "none" },
    { id: "separator", short: "s", long: "separator", argument: "required" },
    ...HELP_AND_VERSION,
  ],
  simulated: ["before", "separator"],
  usageErrorStatus: FAILURE,
  run: (invocation) => {
    const argument = lastArgument(invocation.options, "separator") ?? "\n";
    const separator = argument === "" ? "\0" : argument;
    const before = hasOption(invocation, "before");
    return filterInputs(
      invocation,
      (text) => {
        invocation.stdout(splitAtSeparators(text, separator, before).reverse().join(""));
        return undefined;
      },
      {
        open: (operand, message) =>
          `failed to open ${shellQuoteAlways(operand)} for reading: ${message}`,
        read: (operand) =>
          `${shellQuote(operand === STDIN_OPERAND ? STDIN_NAME : operand)}: read error: ${IS_A_DIRECTORY}`,
      },
    );
  },
});

/** The parts of `text` with their separators; tac looks for these from the end. */
function splitAtSeparators(text: string, separator: string, before: boolean): string[] {
  const parts: string[] = [];
  let end = text.length;
  let from = text.length - separator.length;
  while (from >= 0) {
    const found = text.lastIndexOf(separator, from);
    if (found < 0) {
      break;
    }
    const cut = before ? found : found + separator.length;
    parts.push(text.slice(cut, end));
    end = cut;
    from = found - separator.length;
  }
  parts.push(text.slice(0, end));
  return parts.reverse();
}

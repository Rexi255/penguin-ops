// The coreutils command `basename` 9.7: the last component of a name, without a suffix if one is
// given. It works on the text of the name alone; the file does not have to exist.

import { defineCommand } from "../command-registry";
import { tryHelpMessage } from "../options";
import { localeQuote } from "../quote";
import { lastComponent, stripTrailingSlashes } from "./file-names";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
const FAILURE = 1;

export const basename = defineCommand({
  name: "basename",
  options: [
    { id: "multiple", short: "a", long: "multiple", argument: "none" },
    { id: "suffix", short: "s", long: "suffix", argument: "required" },
    { id: "zero", short: "z", long: "zero", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["multiple", "suffix", "zero"],
  order: "require-order",
  usageErrorStatus: FAILURE,
  run: ({ name, options, operands, stdout, stderr }) => {
    const suffixOption = options.findLast((option) => option.id === "suffix")?.argument;
    // `-s` implies `-a`.
    const multiple = suffixOption !== undefined || options.some(({ id }) => id === "multiple");
    const end = options.some((option) => option.id === "zero") ? "\0" : "\n";
    const extra = multiple ? undefined : operands[2];
    if (operands.length === 0 || extra !== undefined) {
      const problem =
        extra === undefined ? "missing operand" : `extra operand ${localeQuote(extra)}`;
      stderr(`${name}: ${problem}\n${tryHelpMessage(name)}`);
      return { exitStatus: FAILURE };
    }
    const names = multiple ? operands : operands.slice(0, 1);
    const suffix = suffixOption ?? (multiple ? "" : (operands[1] ?? ""));
    for (const operand of names) {
      stdout(removeSuffix(baseName(operand), suffix) + end);
    }
    return { exitStatus: 0 };
  },
});

/** gnulib's `base_name` without trailing slashes; a name of slashes gives `/`. */
export function baseName(name: string): string {
  return stripTrailingSlashes(lastComponent(name) || name);
}

/** `name` without `suffix` at its end, unless nothing would be left. */
function removeSuffix(name: string, suffix: string): string {
  return suffix !== "" && name !== suffix && name.endsWith(suffix)
    ? name.slice(0, -suffix.length)
    : name;
}

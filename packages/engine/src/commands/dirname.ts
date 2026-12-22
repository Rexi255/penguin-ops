// The coreutils command `dirname` 9.7: each name without its last component, or `.` if it has only
// one. It works on the text of the name alone; the file does not have to exist.

import { defineCommand } from "../command-registry";
import { tryHelpMessage } from "../options";
import { lastComponent } from "./file-names";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
const FAILURE = 1;

export const dirname = defineCommand({
  name: "dirname",
  options: [
    { id: "zero", short: "z", long: "zero", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["zero"],
  usageErrorStatus: FAILURE,
  run: ({ name, options, operands, stdout, stderr }) => {
    if (operands.length === 0) {
      stderr(`${name}: missing operand\n${tryHelpMessage(name)}`);
      return { exitStatus: FAILURE };
    }
    const end = options.length > 0 ? "\0" : "\n";
    for (const operand of operands) {
      stdout(directoryName(operand) + end);
    }
    return { exitStatus: 0 };
  },
});

/** gnulib's `dir_name`: what comes before the last component, without the slashes between them. */
export function directoryName(name: string): string {
  const directory = name.slice(0, name.length - lastComponent(name).length);
  const stripped = directory.replace(/\/+$/u, "");
  if (stripped !== "") {
    return stripped;
  }
  return directory === "" ? "." : "/";
}

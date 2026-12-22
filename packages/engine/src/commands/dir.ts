// The coreutils commands `dir` and `vdir` 9.7, which are `ls` with other defaults: `dir` is
// `ls -C -b` (columns, also into a pipe) and `vdir` is `ls -l -b`. They run the game's `ls`. `-b`
// writes special characters in names as backslash escapes instead of quoting the names, which `ls`
// does not simulate; as long as no name needs quotes, the output is the same. Else the command stops
// with a notice instead of showing the names in the wrong style.

import type { RegisteredCommand } from "../command-registry";
import type { CommandContext, CommandResult, CommandTerminal } from "../interpreter";
import { ls } from "./ls";

/** The width of the lines of `dir` when its output goes to a pipe or a file. */
const DEFAULT_COLUMNS = 80;

export const dir: RegisteredCommand = { name: "dir", run: (context) => runLs(context, []) };

export const vdir: RegisteredCommand = { name: "vdir", run: (context) => runLs(context, ["-l"]) };

function runLs(context: CommandContext, options: readonly string[]): CommandResult {
  let output = "";
  let errors = "";
  const unused = () => undefined;
  // On a terminal `ls` quotes the names that need it, which shows whether there are any.
  const terminal: CommandTerminal = context.terminal ?? {
    columns: DEFAULT_COLUMNS,
    clearScreen: unused,
    showGameOutput: unused,
    runFullScreen: unused,
  };
  const result = ls.run({
    ...context,
    terminal,
    args: [...options, ...context.args],
    stdout: (text) => {
      output += text;
    },
    stderr: (text) => {
      errors += text;
    },
  });
  if (/['"]/u.test(output)) {
    return { stop: { key: "option-not-simulated", option: "--escape" } };
  }
  context.stderr(errors);
  context.stdout(output);
  return result;
}

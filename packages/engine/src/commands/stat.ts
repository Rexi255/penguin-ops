// The coreutils command `stat` 9.7: everything that stat(2) says about a file, in the default layout,
// in one line (`-t`) or in a format of the user (`-c`, `--printf`; see `stat-format.ts` for what the
// game simplifies). `-f`, which shows the file system, is not simulated.

import { type CommandInvocation, defineCommand } from "../command-registry";
import type { CommandResult } from "../interpreter";
import { hostOf } from "../fs-tree";
import { tryHelpMessage } from "../options";
import { shellQuoteAlways } from "../quote";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { lstatPath, statPath } from "./file-details";
import { INVALID_UTF8, STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";
import { formatStat } from "./stat-format";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
const FAILURE = 1;

type StatOption =
  "dereference" | "file-system" | "format" | "printf" | "terse" | "cached" | "help" | "version";

const DEFAULT_FORMAT =
  "  File: %n\n" +
  "  Size: %-10s\tBlocks: %-10b IO Block: %-6o %F\n" +
  "Device: %Hd,%Ld\tInode: %-10i  Links: %h\n" +
  "Access: (%04a/%10.10A)  Uid: (%5u/%8U)   Gid: (%5g/%8G)\n" +
  "Access: %x\n" +
  "Modify: %y\n" +
  "Change: %z\n" +
  " Birth: %w\n";

/** The default format of a device, which also shows its two numbers. */
const DEVICE_FORMAT = DEFAULT_FORMAT.replace("Links: %h\n", "Links: %-5h Device type: %Hr,%Lr\n");

const TERSE_FORMAT = "%n %s %b %f %u %g %D %i %h %t %T %X %Y %Z %W %o\n";

export const stat = defineCommand<StatOption>({
  name: "stat",
  options: [
    { id: "dereference", short: "L", long: "dereference", argument: "none" },
    { id: "file-system", short: "f", long: "file-system", argument: "none" },
    { id: "format", short: "c", long: "format", argument: "required" },
    { id: "printf", long: "printf", argument: "required" },
    { id: "terse", short: "t", long: "terse", argument: "none" },
    { id: "cached", long: "cached", argument: "required" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["dereference", "format", "printf", "terse"],
  usageErrorStatus: FAILURE,
  run: runStat,
});

function runStat(invocation: CommandInvocation<StatOption>): CommandResult {
  const { world, session, name, options, operands, stdout, stderr } = invocation;
  if (operands.length === 0) {
    stderr(`${name}: missing operand\n${tryHelpMessage(name)}`);
    return { exitStatus: FAILURE };
  }
  const custom = options.findLast(({ id }) => id === "format" || id === "printf");
  const terse = options.some((option) => option.id === "terse");
  const find = options.some((option) => option.id === "dereference") ? statPath : lstatPath;
  // `-c` ends each file with a newline, `--printf` does not.
  const end = custom?.id === "format" ? "\n" : "";
  let exitStatus = 0;
  for (const operand of operands) {
    if (operand === STDIN_OPERAND) {
      // fstat(2) of standard input: the game has no terminals and pipes as files.
      return TERMINAL_INPUT;
    }
    const found = find(world, session, operand);
    if (!found.ok) {
      const reason = LOOKUP_ERROR_MESSAGES[found.error];
      stderr(`${name}: cannot statx ${shellQuoteAlways(operand)}: ${reason}\n`);
      exitStatus = FAILURE;
      continue;
    }
    const { node } = found;
    // The default format names the target of a symbolic link, without quotes.
    const isDefault = custom === undefined && !terse;
    const format =
      custom?.argument ??
      (terse ? TERSE_FORMAT : node.kind === "character-device" ? DEVICE_FORMAT : DEFAULT_FORMAT);
    const file = {
      name: isDefault && node.kind === "symlink" ? `${operand} -> ${node.target}` : operand,
      node,
      path: found.path,
      host: hostOf(world, session),
    };
    const { text, warnings } = formatStat(format, file, custom?.id === "printf");
    for (const warning of warnings) {
      stderr(`${name}: ${warning}\n`);
    }
    if (text === undefined) {
      return INVALID_UTF8;
    }
    stdout(text + end);
  }
  return { exitStatus };
}

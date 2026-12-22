// GNU `sed` 4.9, the stream editor: it runs a script on every line of its files or of standard
// input. `sed-script.ts` parses the script, `sed-execute.ts` runs it. `-n` prints only what the
// script prints, `-e` and `-f` add scripts, `-E` (or `-r`) reads extended regular expressions,
// `-i` edits the files in place (with a suffix it keeps a backup), `-s` treats the files one by
// one, `-z` ends lines with NUL and `-l` sets the width of the command `l`. The exit status is 1
// after an error in the script, 2 if a file could not be read, 4 after an error that ends sed at
// once, or the number of `q` and `Q`.
//
// Not simulated are `--debug`, `--posix`, `--sandbox` and the command `e`.

import type { CommandInvocation } from "../command-registry";
import { openForReading } from "../fs-read";
import type { CommandResult } from "../interpreter";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { type SedSettings, SedRun, SedStop } from "./sed-execute";
import {
  BAD_USAGE,
  PANIC,
  SedError,
  type SedProgram,
  SedScriptParser,
  SedTooComplex,
} from "./sed-script";
import { defineUsageCommand } from "./usage-command";

type SedOption =
  | "binary"
  | "regexp-extended"
  | "debug"
  | "in-place"
  | "line-length"
  | "null-data"
  | "quiet"
  | "posix"
  | "sandbox"
  | "separate"
  | "unbuffered"
  | "version"
  | "help"
  | "expression"
  | "file"
  | "follow-symlinks";

/** The width of the lines of `l` without `-l`. */
const LINE_LENGTH = 70;

export const sed = defineUsageCommand<SedOption>({
  name: "sed",
  // The `longopts` of sed 4.9, then the short option without a long name.
  options: [
    { id: "binary", short: "b", long: "binary", argument: "none" },
    { id: "regexp-extended", short: "r", long: "regexp-extended", argument: "none" },
    { id: "debug", long: "debug", argument: "none" },
    { id: "in-place", short: "i", long: "in-place", argument: "optional" },
    { id: "line-length", short: "l", long: "line-length", argument: "required" },
    { id: "null-data", short: "z", long: "null-data", argument: "none" },
    { id: "null-data", long: "zero-terminated", argument: "none" },
    { id: "quiet", short: "n", long: "quiet", argument: "none" },
    { id: "posix", short: "p", long: "posix", argument: "none" },
    { id: "quiet", long: "silent", argument: "none" },
    { id: "sandbox", long: "sandbox", argument: "none" },
    { id: "separate", short: "s", long: "separate", argument: "none" },
    { id: "unbuffered", short: "u", long: "unbuffered", argument: "none" },
    { id: "version", long: "version", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "expression", short: "e", long: "expression", argument: "required" },
    { id: "file", short: "f", long: "file", argument: "required" },
    { id: "follow-symlinks", long: "follow-symlinks", argument: "none" },
    { id: "regexp-extended", short: "E", argument: "none" },
  ],
  // Files hold text without carriage return processing and there are no symbolic links, so
  // `-b`, `-u` and `--follow-symlinks` change nothing.
  simulated: [
    "binary",
    "regexp-extended",
    "in-place",
    "line-length",
    "null-data",
    "quiet",
    "separate",
    "unbuffered",
    "expression",
    "file",
    "follow-symlinks",
  ],
  usageErrorStatus: BAD_USAGE,
  usage,
  run: runSed,
});

function runSed(invocation: CommandInvocation<SedOption>): CommandResult {
  const { options, stderr, name } = invocation;
  const operands = [...invocation.operands];
  let run: SedRun | undefined;
  const changes = () => (run === undefined ? {} : { world: run.world });
  try {
    const program = parseProgram(invocation, operands);
    if (program === undefined) {
      stderr(usage(name));
      return { exitStatus: BAD_USAGE };
    }
    const has = (id: SedOption): boolean => options.some((option) => option.id === id);
    const argument = (id: SedOption): string | undefined =>
      options.findLast((option) => option.id === id)?.argument;
    const settings: SedSettings = {
      quiet: has("quiet"),
      separate: has("separate") || has("in-place"),
      inPlace: has("in-place") ? (argument("in-place") ?? "") : undefined,
      nullData: has("null-data"),
      // sed reads the number with atoi, which takes 0 for a text without digits.
      lineLength: has("line-length")
        ? Number(/^\s*\+?([0-9]+)/u.exec(argument("line-length") ?? "")?.[1] ?? 0)
        : LINE_LENGTH,
    };
    run = new SedRun(invocation, program, settings, operands);
    return { exitStatus: run.run(), world: run.world };
  } catch (failure) {
    if (failure instanceof SedError) {
      stderr(`${name}: ${failure.message}\n`);
      return { exitStatus: failure.exitStatus, ...changes() };
    }
    if (failure instanceof SedStop) {
      return { stop: failure.notice, ...changes() };
    }
    if (failure instanceof SedTooComplex) {
      return { stop: { key: "complex-pattern-not-simulated" } };
    }
    throw failure;
  }
}

/**
 * Parses the scripts of `-e` and `-f` in order, or the first operand, which it takes from
 * `operands`. Returns `undefined` if there is no script at all.
 */
function parseProgram(
  invocation: CommandInvocation<SedOption>,
  operands: string[],
): SedProgram | undefined {
  const parser = new SedScriptParser();
  let expressions = 0;
  let scripts = 0;
  for (const option of invocation.options) {
    if (option.id === "regexp-extended") {
      parser.extended = true;
    } else if (option.id === "expression") {
      scripts++;
      expressions++;
      parser.parse(option.argument ?? "", { kind: "expression", number: expressions });
    } else if (option.id === "file") {
      scripts++;
      const file = option.argument ?? "";
      parser.parse(readScript(invocation, file), { kind: "file", name: file });
    }
  }
  if (scripts === 0) {
    const script = operands.shift();
    if (script === undefined) {
      return undefined;
    }
    parser.parse(script, { kind: "expression", number: 1 });
  }
  return parser.finish();
}

/** The script file of `-f`; `-` is standard input. */
function readScript(invocation: CommandInvocation<SedOption>, file: string): string {
  const { world, session, stdin } = invocation;
  if (file === "-" || file === "/dev/stdin") {
    switch (stdin.kind) {
      case "terminal":
        throw new SedStop({ key: "terminal-input-not-simulated" });
      case "directory":
        throw new SedError("read error on stdin: Is a directory", PANIC);
      case "text":
        return stdin.text;
    }
  }
  const opened = openForReading(world, session, file);
  if (!opened.ok) {
    throw new SedError(`couldn't open file ${file}: ${LOOKUP_ERROR_MESSAGES[opened.error]}`, PANIC);
  }
  if (opened.opened.kind === "directory") {
    throw new SedError(`read error on ${file}: Is a directory`, PANIC);
  }
  return opened.opened.content;
}

/** sed's `usage`, which it writes after every usage error. */
function usage(name: string): string {
  return `Usage: ${name} [OPTION]... {script-only-if-no-other-script} [input-file]...

  -n, --quiet, --silent
                 suppress automatic printing of pattern space
      --debug
                 annotate program execution
  -e script, --expression=script
                 add the script to the commands to be executed
  -f script-file, --file=script-file
                 add the contents of script-file to the commands to be executed
  --follow-symlinks
                 follow symlinks when processing in place
  -i[SUFFIX], --in-place[=SUFFIX]
                 edit files in place (makes backup if SUFFIX supplied)
  -l N, --line-length=N
                 specify the desired line-wrap length for the \`l' command
  --posix
                 disable all GNU extensions.
  -E, -r, --regexp-extended
                 use extended regular expressions in the script
                 (for portability use POSIX -E).
  -s, --separate
                 consider files as separate rather than as a single,
                 continuous long stream.
      --sandbox
                 operate in sandbox mode (disable e/r/w commands).
  -u, --unbuffered
                 load minimal amounts of data from the input files and flush
                 the output buffers more often
  -z, --null-data
                 separate lines by NUL characters
      --help     display this help and exit
      --version  output version information and exit

If no -e, --expression, -f, or --file option is given, then the first
non-option argument is taken as the sed script to interpret.  All
remaining arguments are names of input files; if no input files are
specified, then the standard input is read.

GNU sed home page: <https://www.gnu.org/software/sed/>.
General help using GNU software: <https://www.gnu.org/gethelp/>.
`;
}

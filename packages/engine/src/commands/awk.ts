// `awk` of Debian 13, which is mawk 1.3.4: runs a program for every line of its files or of
// standard input. `awk-tokens.ts` and `awk-parser.ts` read the program, `awk-interpreter.ts` runs
// it. `-F` sets the field separator, `-v` a variable and `-f` reads the program from a file;
// operands of the form `name=value` set variables between the files. The exit status is 2 after
// an error, or the number of `exit`.
//
// Not simulated are `-W` and the long options, `system()`, `rand()`, `srand()` and pipes to and
// from commands inside the program.

import type { RegisteredCommand } from "../command-registry";
import { openForReading } from "../fs-read";
import type { CommandContext, CommandResult } from "../interpreter";
import { AwkFatal, AwkStop, COMPLEX_PATTERN, TOO_LARGE } from "./awk-io";
import { ASSIGNMENT, AwkInterpreter } from "./awk-interpreter";
import { AwkTooComplex, parseAwk } from "./awk-parser";
import { AwkSyntaxError } from "./awk-tokens";
import { toBytes } from "./awk-values";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";

/** The exit status after an error. */
const TROUBLE = 2;

interface CommandLine {
  /** The text of the program, or `undefined` if there is none. */
  readonly program: string | undefined;
  readonly assignments: readonly (readonly [name: string, value: string])[];
  readonly operands: readonly string[];
}

/** mawk's `process_cmdline`: options end at the first operand, at `-` or after `--`. */
function readCommandLine(context: CommandContext): CommandLine {
  const { args } = context;
  const assignments: (readonly [string, string])[] = [];
  const programs: string[] = [];
  let index = 0;
  for (; index < args.length; index++) {
    const arg = args[index] ?? "";
    if (arg === "--") {
      index++;
      break;
    }
    if (!arg.startsWith("-") || arg === "-") {
      break;
    }
    const letter = arg.slice(1, 2);
    if (arg.startsWith("--") || letter === "W") {
      throw new AwkStop({
        key: "option-not-simulated",
        option: letter === "W" ? "-W" : (arg.split("=")[0] ?? arg),
      });
    }
    if (!"Fvf".includes(letter)) {
      throw new AwkFatal(`not an option: ${arg}`);
    }
    let value = arg.slice(2);
    if (value === "") {
      index++;
      const next = args[index];
      if (next === undefined) {
        throw new AwkFatal(`option -${letter} lacks argument`);
      }
      value = next;
    }
    if (letter === "F") {
      assignments.push(["FS", value]);
    } else if (letter === "f") {
      programs.push(readProgram(context, value));
    } else {
      const [, name, text] = ASSIGNMENT.exec(value) ?? [];
      if (name === undefined || text === undefined) {
        throw new AwkFatal(`improper assignment: -v ${value}`);
      }
      assignments.push([name, text]);
    }
  }
  const operands = args.slice(index);
  const program = programs.length > 0 ? programs.join("\n") : operands.shift();
  return { program, assignments, operands };
}

/** The program file of `-f`; `-` is standard input. */
function readProgram(context: CommandContext, file: string): string {
  const { world, session, stdin } = context;
  if (file === "-" || file === "/dev/stdin") {
    switch (stdin.kind) {
      case "terminal":
        throw new AwkStop({ key: "terminal-input-not-simulated" });
      case "directory":
        throw new AwkFatal("read error on /dev/stdin (Is a directory)");
      case "text":
        return stdin.text;
    }
  }
  const opened = openForReading(world, session, file);
  if (!opened.ok) {
    throw new AwkFatal(`cannot open ${file} (${LOOKUP_ERROR_MESSAGES[opened.error]})`);
  }
  if (opened.opened.kind === "directory") {
    throw new AwkFatal(`read error on ${file} (Is a directory)`);
  }
  return opened.opened.content;
}

function run(context: CommandContext): CommandResult {
  const { name, stderr } = context;
  let interpreter: AwkInterpreter | undefined;
  const changes = () => (interpreter === undefined ? {} : { world: interpreter.files.world });
  try {
    const { program, assignments, operands } = readCommandLine(context);
    if (program === undefined) {
      stderr(usage(name));
      return { exitStatus: TROUBLE };
    }
    interpreter = new AwkInterpreter(context, parseAwk(toBytes(program)), operands);
    for (const [variable, value] of assignments) {
      interpreter.assignOperand(variable, value);
    }
    return { exitStatus: interpreter.run(), ...changes() };
  } catch (failure) {
    if (failure instanceof AwkFatal) {
      stderr(`${name}: ${failure.message}\n`);
      return { exitStatus: TROUBLE, ...changes() };
    }
    if (failure instanceof AwkSyntaxError) {
      stderr(`${name}: line ${String(failure.line)}: ${failure.message}\n`);
      return { exitStatus: TROUBLE };
    }
    if (failure instanceof AwkStop) {
      try {
        interpreter?.files.flush();
      } catch (again) {
        // What is pending may be the very output that stopped awk.
        if (!(again instanceof AwkStop)) {
          throw again;
        }
      }
      return { stop: failure.notice, ...changes() };
    }
    if (failure instanceof AwkTooComplex) {
      return { stop: COMPLEX_PATTERN };
    }
    if (failure instanceof RangeError) {
      // The program needs more of JavaScript's stack or memory than there is.
      return { stop: TOO_LARGE, ...changes() };
    }
    throw failure;
  }
}

/** mawk's `usage`. */
function usage(name: string): string {
  return `Usage: ${name} [Options] [Program] [file ...]

Program:
    The -f option value is the name of a file containing program text.
    If no -f option is given, a "--" ends option processing; the following
    parameters are the program text.

Options:
    -f program-file  Program  text is read from file instead of from the
                     command-line.  Multiple -f options are accepted.
    -F value         sets the field separator, FS, to value.
    -v var=value     assigns value to program variable var.
    --               unambiguous end of options.

    Implementation-specific options are prefixed with "-W".  They can be
    abbreviated:

    -W version       show version information and exit.
    -W dump          show assembler-like listing of program and exit.
    -W help          show this message and exit.
    -W interactive   set unbuffered output, line-buffered input.
    -W exec file     use file as program as well as last option.
    -W posix         stricter POSIX checking.
    -W random=number set initial random seed.
    -W sprintf=number adjust size of sprintf buffer.
    -W usage         show this message and exit.
`;
}

export const awk: RegisteredCommand = { name: "awk", run };

/** The real program behind the name `awk`. */
export const mawk: RegisteredCommand = { name: "mawk", run };

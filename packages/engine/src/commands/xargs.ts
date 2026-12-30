// The command `xargs` of findutils 4.10: builds command lines from its input and runs them.
// Without options, the input is split at white space, and quotes and backslashes protect it; `-d` and
// `-0` split at one character only, and `-I` takes whole lines. Each command runs in the world as the
// commands before it left it, and reads an empty input like from /dev/null. `-P` is accepted, but the
// commands run one after the other.

import { type CommandInvocation, defineCommand, type OptionFailure } from "../command-registry";
import { openForReading } from "../fs-read";
import type { ParsedOption } from "../options";
import type { CommandResult, CommandStop, StandardInput } from "../interpreter";
import { localeQuote, shellQuote } from "../quote";
import { encodeUtf8 } from "../utf8";
import type { World } from "../world";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";

const FAILURE = 1;

/** The exit statuses of xargs for its commands. */
const CHILD_FAILED = 123;
const CHILD_ABORTED = 124;
const COMMAND_NOT_FOUND = 127;

/** A command that exits with this status stops xargs. */
const ABORT_STATUS = 255;

/** The longest command line in bytes, the default of xargs. */
const MAX_COMMAND_LENGTH = 131_072;

type XargsOption =
  | "null"
  | "arg-file"
  | "delimiter"
  | "eof"
  | "replace"
  | "max-lines"
  | "max-args"
  | "open-tty"
  | "interactive"
  | "no-run-if-empty"
  | "max-chars"
  | "show-limits"
  | "verbose"
  | "max-procs"
  | "process-slot-var"
  | "exit"
  | "help"
  | "version";

export const xargs = defineCommand<XargsOption>({
  name: "xargs",
  options: [
    { id: "null", short: "0", long: "null", argument: "none" },
    { id: "arg-file", short: "a", long: "arg-file", argument: "required" },
    { id: "delimiter", short: "d", long: "delimiter", argument: "required" },
    { id: "eof", short: "e", long: "eof", argument: "optional" },
    { id: "eof", short: "E", argument: "required" },
    { id: "replace", short: "i", long: "replace", argument: "optional" },
    { id: "replace", short: "I", argument: "required" },
    { id: "max-lines", short: "l", long: "max-lines", argument: "optional" },
    { id: "max-lines", short: "L", argument: "required" },
    { id: "max-args", short: "n", long: "max-args", argument: "required" },
    { id: "open-tty", short: "o", long: "open-tty", argument: "none" },
    { id: "interactive", short: "p", long: "interactive", argument: "none" },
    { id: "no-run-if-empty", short: "r", long: "no-run-if-empty", argument: "none" },
    { id: "max-chars", short: "s", long: "max-chars", argument: "required" },
    { id: "show-limits", long: "show-limits", argument: "none" },
    { id: "verbose", short: "t", long: "verbose", argument: "none" },
    { id: "max-procs", short: "P", long: "max-procs", argument: "required" },
    { id: "process-slot-var", long: "process-slot-var", argument: "required" },
    { id: "exit", short: "x", long: "exit", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: [
    "null",
    "arg-file",
    "delimiter",
    "replace",
    "max-lines",
    "max-args",
    "interactive",
    "no-run-if-empty",
    "verbose",
    "max-procs",
    "exit",
  ],
  // xargs passes everything after the command to it.
  order: "require-order",
  usageErrorStatus: FAILURE,
  checkOption: checkXargsOption,
  run: runXargs,
});

function checkXargsOption(option: ParsedOption<XargsOption>): OptionFailure | undefined {
  const text = option.argument;
  if (option.id === "delimiter" && parseDelimiter(text ?? "") === undefined) {
    return {
      message:
        `Invalid input delimiter specification ${text ?? ""}: the delimiter must be either a ` +
        "single character or an escape sequence starting with \\.",
      tryHelp: false,
    };
  }
  const isNumber = ["max-args", "max-lines", "max-procs"].includes(option.id);
  if (!isNumber || text === undefined) {
    return undefined;
  }
  // The messages name the short option.
  const letter = { "max-args": "n", "max-procs": "P" }[option.id as string] ?? "L";
  if (!/^\s*[-+]?\d+$/u.test(text)) {
    return { message: `invalid number "${text}" for -${letter} option`, tryHelp: true };
  }
  const minimum = option.id === "max-procs" ? 0 : 1;
  return Number(text) < minimum
    ? {
        message: `value ${text} for -${letter} option should be >= ${String(minimum)}`,
        tryHelp: true,
      }
    : undefined;
}

/** The delimiter of `-d`: one character, or an escape such as `\n`, `\0`, `\x2c` or `\054`. */
function parseDelimiter(text: string): string | undefined {
  if (Array.from(text).length === 1) {
    return text;
  }
  const escapes: Readonly<Record<string, string>> = {
    "\\a": "\x07",
    "\\b": "\b",
    "\\f": "\f",
    "\\n": "\n",
    "\\r": "\r",
    "\\t": "\t",
    "\\v": "\v",
    "\\\\": "\\",
  };
  const named = escapes[text];
  if (named !== undefined) {
    return named;
  }
  const hex = /^\\x([0-7][0-9a-f]|[0-9a-f])$/iu.exec(text)?.[1];
  const octal = /^\\(0*[0-7]{1,2}|[01][0-7]{2})$/u.exec(text)?.[1];
  if (hex === undefined && octal === undefined) {
    return undefined;
  }
  return String.fromCodePoint(
    hex === undefined ? Number.parseInt(octal ?? "0", 8) : Number.parseInt(hex, 16),
  );
}

/** An argument from the input, and whether an input line ends after it (for `-L`). */
interface InputItem {
  readonly text: string;
  readonly endsLine: boolean;
}

interface ParsedInput {
  readonly items: readonly InputItem[];
  /** The message for a quote without its end; the items before it still count. */
  readonly error: string | undefined;
}

/**
 * Splits `text` at blanks and line breaks. Quotes protect everything up to the same quote in the
 * same line, a backslash the next character. With `wholeLines` (`-I`), only line breaks split, and
 * blanks at the start of a line do not count.
 */
export function splitInput(text: string, wholeLines: boolean): ParsedInput {
  const items: InputItem[] = [];
  let current: string | undefined;
  let lineHasItem = false;
  let previousIsBlank = false;
  const characters = Array.from(text);
  const finish = () => {
    if (current !== undefined) {
      items.push({ text: current, endsLine: false });
      lineHasItem = true;
      current = undefined;
    }
  };
  const endLine = () => {
    finish();
    // A blank at the end of a line continues it on the next one; empty lines do not count.
    if (lineHasItem && !previousIsBlank) {
      const last = items.pop();
      if (last !== undefined) {
        items.push({ ...last, endsLine: true });
      }
      lineHasItem = false;
    }
  };
  for (let index = 0; index < characters.length; index++) {
    const character = characters[index] ?? "";
    const isBlank = character === " " || character === "\t";
    if (character === "\n") {
      endLine();
    } else if (isBlank && !wholeLines) {
      finish();
    } else if (isBlank && current === undefined) {
      // Blanks before the first word of a line.
    } else if (character === "'" || character === '"') {
      const end = characters.indexOf(character, index + 1);
      const quoted = characters.slice(index + 1, end === -1 ? undefined : end);
      if (end === -1 || quoted.includes("\n")) {
        const kind = character === "'" ? "single" : "double";
        return {
          items,
          error:
            `unmatched ${kind} quote; by default quotes are special to xargs ` +
            "unless you use the -0 option",
        };
      }
      current = (current ?? "") + quoted.join("");
      index = end;
    } else if (character === "\\" && index + 1 < characters.length) {
      index++;
      current = (current ?? "") + (characters[index] ?? "");
    } else {
      current = (current ?? "") + character;
    }
    previousIsBlank = isBlank;
  }
  endLine();
  return { items, error: undefined };
}

/** Splits `text` at `delimiter`; quotes and blanks are ordinary, a delimiter at the end is too. */
function splitAtDelimiter(text: string, delimiter: string): ParsedInput {
  const parts = text.split(delimiter);
  if (parts.at(-1) === "") {
    parts.pop();
  }
  return { items: parts.map((part) => ({ text: part, endsLine: true })), error: undefined };
}

/** How the input is spread over commands; of `-I`, `-L` and `-n` the last one counts. */
type Grouping =
  | { readonly kind: "replace"; readonly placeholder: string }
  | { readonly kind: "lines" | "args"; readonly count: number }
  | { readonly kind: "all" };

function grouping(options: readonly ParsedOption<XargsOption>[]): Grouping {
  const last = options.findLast(({ id }) => ["replace", "max-lines", "max-args"].includes(id));
  if (last === undefined) {
    return { kind: "all" };
  }
  const argument = last.argument ?? "";
  if (last.id === "replace") {
    return { kind: "replace", placeholder: argument === "" ? "{}" : argument };
  }
  const count = argument === "" ? 1 : Number(argument);
  return { kind: last.id === "max-lines" ? "lines" : "args", count };
}

const EMPTY_INPUT: StandardInput = { kind: "text", text: "" };

function runXargs(invocation: CommandInvocation<XargsOption>): CommandResult {
  const { world, session, name, options, stdin, stderr } = invocation;
  const last = (id: XargsOption) => options.findLast((option) => option.id === id);
  let input = stdin;
  let childInput = EMPTY_INPUT;
  const argFile = last("arg-file")?.argument;
  if (argFile !== undefined && argFile !== STDIN_OPERAND) {
    const opened = openForReading(world, session, argFile);
    if (!opened.ok) {
      const reason = LOOKUP_ERROR_MESSAGES[opened.error];
      stderr(`${name}: Cannot open input file ${localeQuote(argFile)}: ${reason}\n`);
      return { exitStatus: FAILURE };
    }
    input =
      opened.opened.kind === "file" ? { kind: "text", text: opened.opened.content } : opened.opened;
    childInput = stdin;
  }
  switch (input.kind) {
    case "terminal":
      return TERMINAL_INPUT;
    case "directory":
      stderr(`${name}: read error: Is a directory\n`);
      return { exitStatus: FAILURE };
    case "text":
      break;
  }
  const groups = grouping(options);
  const splitter = options.findLast(({ id }) => id === "null" || id === "delimiter");
  const parsed =
    splitter === undefined
      ? splitInput(input.text, groups.kind === "replace")
      : splitAtDelimiter(
          input.text,
          splitter.id === "null" ? "\0" : (parseDelimiter(splitter.argument ?? "") ?? "\0"),
        );
  return new CommandBuilder(invocation, groups, childInput).run(parsed);
}

/** Ends xargs with an exit status, or with a stop of one of its commands. */
class End extends Error {
  constructor(readonly result: { readonly exitStatus: number } | CommandStop) {
    super("xargs ends");
  }
}

/** Runs the command for the items of the input. */
class CommandBuilder {
  private world: World;
  private exitStatus = 0;
  /** How many commands ran. */
  private runs = 0;
  private readonly command: readonly string[];

  constructor(
    private readonly invocation: CommandInvocation<XargsOption>,
    private readonly groups: Grouping,
    private readonly childInput: StandardInput,
  ) {
    this.world = invocation.world;
    this.command = invocation.operands.length === 0 ? ["echo"] : invocation.operands;
  }

  run({ items, error }: ParsedInput): CommandResult {
    const { stderr, name } = this.invocation;
    try {
      this.runGroups(items, error !== undefined);
      if (error !== undefined) {
        stderr(`${name}: ${error}\n`);
        return { exitStatus: FAILURE, world: this.world };
      }
    } catch (end) {
      if (!(end instanceof End)) {
        throw end;
      }
      return { world: this.world, ...end.result };
    }
    return { exitStatus: this.exitStatus, world: this.world };
  }

  /**
   * Like `exec_if_possible`, a group that an error in the input (`failed`) cuts off still runs if it
   * has items, but not with `-x`, which `-L` implies.
   */
  private runGroups(items: readonly InputItem[], failed: boolean): void {
    const { groups } = this;
    if (groups.kind === "replace") {
      for (const { text } of items) {
        this.execute(this.command.map((part) => part.replaceAll(groups.placeholder, () => text)));
      }
      return;
    }
    const initialLength = commandLength(this.command);
    let args: string[] = [];
    let length = initialLength;
    let lines = 0;
    const flush = () => {
      this.execute([...this.command, ...args]);
      args = [];
      length = initialLength;
      lines = 0;
    };
    for (const { text, endsLine } of items) {
      const itemLength = commandLength([text]);
      if (initialLength + itemLength > MAX_COMMAND_LENGTH) {
        this.invocation.stderr(`${this.invocation.name}: argument line too long\n`);
        throw new End({ exitStatus: FAILURE });
      }
      if (length + itemLength > MAX_COMMAND_LENGTH) {
        flush();
      }
      args.push(text);
      length += itemLength;
      lines += endsLine ? 1 : 0;
      if (
        (groups.kind === "args" && args.length === groups.count) ||
        (groups.kind === "lines" && lines === groups.count)
      ) {
        flush();
      }
    }
    // Without any input the command still runs once, unless -r is given.
    const has = (id: XargsOption) => this.invocation.options.some((option) => option.id === id);
    const runsEmpty = this.runs === 0 && !has("no-run-if-empty");
    const runsCutOff = groups.kind !== "lines" && !has("exit");
    if (failed ? args.length > 0 && runsCutOff : args.length > 0 || runsEmpty) {
      flush();
    }
  }

  private execute(command: readonly string[]): void {
    const { name, session, options, stderr, runCommand } = this.invocation;
    const [program = "", ...args] = command;
    this.runs++;
    const asks = options.some((option) => option.id === "interactive");
    if (asks || options.some((option) => option.id === "verbose")) {
      const line = command.map((part) => shellQuote(part)).join(" ");
      stderr(asks ? `${line} ?...` : `${line}\n`);
    }
    if (asks) {
      throw new End(TERMINAL_INPUT);
    }
    const result = runCommand({
      name: program,
      args,
      world: this.world,
      session,
      stdin: this.childInput,
    });
    switch (result.kind) {
      case "not-found":
        stderr(`${name}: ${program}: No such file or directory\n`);
        throw new End({ exitStatus: COMMAND_NOT_FOUND });
      case "stop":
        throw new End(result.stop);
      case "exit":
        this.world = result.world;
        if (result.exitStatus === ABORT_STATUS) {
          stderr(`${name}: ${program}: exited with status 255; aborting\n`);
          throw new End({ exitStatus: CHILD_ABORTED });
        }
        if (result.exitStatus !== 0) {
          this.exitStatus = CHILD_FAILED;
        }
    }
  }
}

/** The bytes that `parts` take in a command line, each with the NUL character at its end. */
function commandLength(parts: readonly string[]): number {
  return parts.reduce((sum, part) => sum + encodeUtf8(part).length + 1, 0);
}

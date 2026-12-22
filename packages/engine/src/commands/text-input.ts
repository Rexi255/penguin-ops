// What the text filters of the coreutils and util-linux share (`sort`, `cut`, `tr`, `paste` and
// so on): reading file operands and standard input, splitting text into records, working on
// bytes, and gnulib's `argmatch` for options such as `sort --sort=WORD`.
//
// Several of these commands work on bytes in Debian 13, not on characters. A "byte string" here
// is a JavaScript string whose characters are the bytes 0 to 255 of the UTF-8 text, so that the
// string functions work on bytes.

import type { CommandInvocation, OptionFailure } from "../command-registry";
import { openForReading } from "../fs-read";
import type { WriteError } from "../fs-write";
import type { CommandResult, CommandStop } from "../interpreter";
import type { ParsedOption } from "../options";
import { localeQuote, shellQuote } from "../quote";
import { decodeUtf8, encodeUtf8 } from "../utf8";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { INVALID_UTF8, STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
export const FAILURE = 1;

/** The stop for output that would be longer than the game allows (ADR 0172). */
export const LARGE_OUTPUT: CommandStop = { stop: { key: "large-output-not-simulated" } };

/** The message of read(2) on a directory. */
export const IS_A_DIRECTORY = "Is a directory";

/** The messages of the errors of open(2) for writing. */
export const WRITE_ERROR_MESSAGES: Readonly<Record<WriteError, string>> = {
  ...LOOKUP_ERROR_MESSAGES,
  EISDIR: IS_A_DIRECTORY,
};

/** The options that every coreutils command has and the game does not simulate. */
export const HELP_AND_VERSION = [
  { id: "help", long: "help", argument: "none" },
  { id: "version", long: "version", argument: "none" },
] as const;

/** An input after open(2): its text, a directory (whose reads fail), the terminal, or an error. */
export type TextInput =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "directory" }
  | { readonly kind: "terminal" }
  | { readonly kind: "failed"; readonly message: string };

/** Reads the inputs of one command. Standard input is empty after it was read once. */
export class InputReader {
  private stdinRead = false;

  constructor(private readonly invocation: CommandInvocation) {}

  /** Opens the file operand `operand`, or standard input for `-`. */
  read(operand: string): TextInput {
    return operand === STDIN_OPERAND ? this.readStdin() : this.readFile(operand);
  }

  /** Opens the file `path`, also one with the name `-`. */
  readFile(path: string): TextInput {
    const { world, session } = this.invocation;
    const opened = openForReading(world, session, path);
    if (!opened.ok) {
      return { kind: "failed", message: LOOKUP_ERROR_MESSAGES[opened.error] };
    }
    return opened.opened.kind === "file"
      ? { kind: "text", text: opened.opened.content }
      : { kind: "directory" };
  }

  readStdin(): TextInput {
    const { stdin } = this.invocation;
    switch (stdin.kind) {
      case "terminal":
      case "directory":
        return { kind: stdin.kind };
      case "text": {
        const text = this.stdinRead ? "" : stdin.text;
        this.stdinRead = true;
        return { kind: "text", text };
      }
    }
  }
}

/** The messages of a filter for inputs it cannot open or read, without the command's name. */
export interface InputMessages {
  readonly open: (operand: string, message: string) => string;
  readonly read: (operand: string) => string;
}

/** The messages of most filters: `NAME: FILE: MESSAGE`. */
const PLAIN_MESSAGES: InputMessages = {
  open: (operand, message) => `${shellQuote(operand)}: ${message}`,
  read: (operand) => `${shellQuote(operand)}: ${IS_A_DIRECTORY}`,
};

/**
 * Runs `process` for the text of every operand, or of standard input without operands, as most
 * filters do: an input that cannot be read gives a message and the exit status 1, and the next
 * one follows. A stop from `process` ends the command.
 */
export function filterInputs(
  invocation: CommandInvocation,
  process: (text: string) => CommandStop | undefined,
  messages: InputMessages = PLAIN_MESSAGES,
): CommandResult {
  const reader = new InputReader(invocation);
  const operands = invocation.operands.length === 0 ? [STDIN_OPERAND] : invocation.operands;
  let failed = false;
  for (const operand of operands) {
    const input = reader.read(operand);
    switch (input.kind) {
      case "terminal":
        return TERMINAL_INPUT;
      case "directory":
        complain(invocation, messages.read(operand));
        failed = true;
        break;
      case "failed":
        complain(invocation, messages.open(operand, input.message));
        failed = true;
        break;
      case "text": {
        const stop = process(input.text);
        if (stop !== undefined) {
          return stop;
        }
        break;
      }
    }
  }
  return { exitStatus: failed ? FAILURE : 0 };
}

/** Writes `NAME: MESSAGE` to standard error. */
export function complain(invocation: CommandInvocation, message: string): void {
  invocation.stderr(`${invocation.name}: ${message}\n`);
}

/** Writes `NAME: MESSAGE` and returns the exit status 1. */
export function fail(invocation: CommandInvocation, message: string): CommandResult {
  complain(invocation, message);
  return { exitStatus: FAILURE };
}

/** Writes `NAME: MESSAGE` and the "Try ... --help" line, like `usage (EXIT_FAILURE)`. */
export function usageError(invocation: CommandInvocation, message: string): CommandResult {
  complain(invocation, message);
  invocation.stderr(`Try '${invocation.name} --help' for more information.\n`);
  return { exitStatus: FAILURE };
}

/** The usage error for operands beyond the first `maximum`, or `undefined`. */
export function extraOperand(
  invocation: CommandInvocation,
  maximum: number,
): CommandResult | undefined {
  const extra = invocation.operands[maximum];
  return extra === undefined
    ? undefined
    : usageError(invocation, `extra operand ${localeQuote(extra)}`);
}

/** The usage error of commands that need two file operands (`join`, `comm`), or `undefined`. */
export function needsTwoOperands(invocation: CommandInvocation): CommandResult | undefined {
  const [first, second] = invocation.operands;
  if (first === undefined) {
    return usageError(invocation, "missing operand");
  }
  if (second === undefined) {
    return usageError(invocation, `missing operand after ${localeQuote(first)}`);
  }
  return extraOperand(invocation, 2);
}

/** Whether the option `id` was given. */
export function hasOption<Id extends string>(invocation: CommandInvocation<Id>, id: Id): boolean {
  return invocation.options.some((option) => option.id === id);
}

/** The argument of the last option `id`, or `undefined` without the option. */
export function lastArgument<Id extends string>(
  options: readonly ParsedOption<Id>[],
  id: Id,
): string | undefined {
  return options.findLast((option) => option.id === id)?.argument;
}

/** The records of a text without their ends, and whether the last one had its end. */
export interface Records {
  readonly records: readonly string[];
  readonly terminated: boolean;
}

/** Splits `text` into records that end with `end`; an empty text has none. */
export function splitRecords(text: string, end: string): Records {
  if (text === "") {
    return { records: [], terminated: true };
  }
  const terminated = text.endsWith(end);
  const body = terminated ? text.slice(0, -end.length) : text;
  return { records: body.split(end), terminated };
}

/** `text` with the record end `end` after it if its last record lacks one. */
export function terminate(text: string, end: string): string {
  return text === "" || text.endsWith(end) ? text : text + end;
}

/** Whether `text` has only ASCII characters, so that it is its own byte string. */
function isAscii(text: string): boolean {
  for (let index = 0; index < text.length; index++) {
    if (text.charCodeAt(index) > 0x7f) {
      return false;
    }
  }
  return true;
}

/** The byte string of the UTF-8 bytes of `text`. */
export function toByteString(text: string): string {
  if (isAscii(text)) {
    return text;
  }
  let bytes = "";
  for (const byte of encodeUtf8(text)) {
    bytes += String.fromCharCode(byte);
  }
  return bytes;
}

/** The text of the byte string `bytes`, or `undefined` if it is not valid UTF-8. */
export function fromByteString(bytes: string): string | undefined {
  if (isAscii(bytes)) {
    return bytes;
  }
  return decodeUtf8(Array.from(bytes, (byte) => byte.charCodeAt(0)));
}

/** Writes the byte string `bytes`; returns the stop for bytes that are not valid UTF-8. */
export function writeByteString(
  invocation: CommandInvocation,
  bytes: string,
): CommandStop | undefined {
  const text = fromByteString(bytes);
  if (text === undefined) {
    return INVALID_UTF8;
  }
  invocation.stdout(text);
  return undefined;
}

/** The result of `matchArgument`: the first name of the matched group, or the error. */
export type ArgumentMatch<Value extends string> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly failure: OptionFailure };

/**
 * gnulib's `argmatch` with its message: `argument` names one of the `groups` of names with the
 * same meaning, exactly or by a prefix that only fits one group. `option` is the option's name.
 */
export function matchArgument<Value extends string>(
  argument: string,
  option: string,
  groups: readonly (readonly [Value, ...string[]])[],
): ArgumentMatch<Value> {
  const exact = groups.find((group) => group.some((name) => name === argument));
  const matching =
    exact === undefined
      ? groups.filter((group) => group.some((name) => name.startsWith(argument)))
      : [exact];
  const [only] = matching;
  if (only !== undefined && matching.length === 1) {
    return { ok: true, value: only[0] };
  }
  const kind = only === undefined ? "invalid" : "ambiguous";
  const valid = groups.map((group) => `\n  - ${group.map(localeQuote).join(", ")}`).join("");
  return {
    ok: false,
    failure: {
      message: `${kind} argument ${localeQuote(argument)} for ${localeQuote(option)}\nValid arguments are:${valid}`,
      tryHelp: true,
    },
  };
}

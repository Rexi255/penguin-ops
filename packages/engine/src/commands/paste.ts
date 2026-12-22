// The coreutils command `paste` 9.7, following `src/paste.c`: joins the lines of its inputs side
// by side, with a tab or the characters of `-d` in turn between them; a file that ends earlier
// gives empty columns. `-s` joins the lines of each input into one line instead. Every `-` takes
// the next line of standard input, so `paste - -` writes two columns. paste.c takes the
// delimiters as bytes; the game takes them as characters.

import { type CommandInvocation, defineCommand } from "../command-registry";
import type { CommandResult } from "../interpreter";
import { shellQuote } from "../quote";
import { STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";
import {
  complain,
  fail,
  FAILURE,
  hasOption,
  HELP_AND_VERSION,
  InputReader,
  IS_A_DIRECTORY,
  lastArgument,
  splitRecords,
} from "./text-input";

/** The escapes of `-d`; `\0` stands for no delimiter. */
const DELIMITER_ESCAPES: ReadonlyMap<string, string> = new Map([
  ["0", ""],
  ["b", "\b"],
  ["f", "\f"],
  ["n", "\n"],
  ["r", "\r"],
  ["t", "\t"],
  ["v", "\v"],
]);

export const paste = defineCommand({
  name: "paste",
  options: [
    { id: "serial", short: "s", long: "serial", argument: "none" },
    { id: "delimiters", short: "d", long: "delimiters", argument: "required" },
    { id: "zero-terminated", short: "z", long: "zero-terminated", argument: "none" },
    ...HELP_AND_VERSION,
  ],
  simulated: ["serial", "delimiters", "zero-terminated"],
  usageErrorStatus: FAILURE,
  run: (invocation) => {
    const argument = lastArgument(invocation.options, "delimiters") ?? "\t";
    const delimiters = readDelimiters(argument);
    if (delimiters === undefined) {
      return fail(invocation, `delimiter list ends with an unescaped backslash: ${argument}`);
    }
    const between = (index: number) => delimiters[index % delimiters.length] ?? "";
    const operands = invocation.operands.length === 0 ? [STDIN_OPERAND] : invocation.operands;
    const end = hasOption(invocation, "zero-terminated") ? "\0" : "\n";
    if (operands.includes(STDIN_OPERAND) && invocation.stdin.kind === "terminal") {
      return TERMINAL_INPUT;
    }
    return hasOption(invocation, "serial")
      ? pasteSerial(invocation, operands, between, end)
      : pasteParallel(invocation, operands, between, end);
  },
});

/** The delimiters of `-d`, or `undefined` if the list ends with a lone backslash. */
function readDelimiters(argument: string): readonly string[] | undefined {
  const delimiters: string[] = [];
  const characters = Array.from(argument);
  for (let index = 0; index < characters.length; index++) {
    const character = characters[index] ?? "";
    if (character !== "\\") {
      delimiters.push(character);
      continue;
    }
    index++;
    const escaped = characters[index];
    if (escaped === undefined) {
      return undefined;
    }
    delimiters.push(DELIMITER_ESCAPES.get(escaped) ?? escaped);
  }
  return delimiters.length === 0 ? [""] : delimiters;
}

type Between = (index: number) => string;

/** The parts with the delimiters in turn between them. */
function joinWith(parts: readonly string[], between: Between): string {
  return parts.map((part, index) => (index === 0 ? part : between(index - 1) + part)).join("");
}

function pasteSerial(
  invocation: CommandInvocation,
  operands: readonly string[],
  between: Between,
  end: string,
): CommandResult {
  const reader = new InputReader(invocation);
  let failed = false;
  for (const operand of operands) {
    const input = reader.read(operand);
    if (input.kind === "failed") {
      complain(invocation, `${shellQuote(operand)}: ${input.message}`);
      failed = true;
      continue;
    }
    const lines = input.kind === "text" ? splitRecords(input.text, end).records : [];
    invocation.stdout(joinWith(lines, between) + end);
    if (input.kind !== "text") {
      complain(invocation, `${shellQuote(operand)}: ${IS_A_DIRECTORY}`);
      failed = true;
    }
  }
  return { exitStatus: failed ? FAILURE : 0 };
}

function pasteParallel(
  invocation: CommandInvocation,
  operands: readonly string[],
  between: Between,
  end: string,
): CommandResult {
  const reader = new InputReader(invocation);
  const columns: string[][] = [];
  let shared: string[] | undefined;
  const directories: string[] = [];
  for (const operand of operands) {
    if (operand === STDIN_OPERAND && shared !== undefined) {
      columns.push(shared);
      continue;
    }
    const input = reader.read(operand);
    if (input.kind === "failed") {
      return fail(invocation, `${shellQuote(operand)}: ${input.message}`);
    }
    const lines = input.kind === "text" ? [...splitRecords(input.text, end).records] : [];
    if (input.kind !== "text") {
      directories.push(operand);
    }
    if (operand === STDIN_OPERAND) {
      shared = lines;
    }
    columns.push(lines);
  }
  for (const operand of directories) {
    complain(invocation, `${shellQuote(operand)}: ${IS_A_DIRECTORY}`);
  }
  while (columns.some((column) => column.length > 0)) {
    invocation.stdout(
      joinWith(
        columns.map((column) => column.shift() ?? ""),
        between,
      ) + end,
    );
  }
  return { exitStatus: directories.length > 0 ? FAILURE : 0 };
}

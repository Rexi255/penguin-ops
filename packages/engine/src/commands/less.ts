// The pager `less` 668 of Debian 13 (ADR 0149). On the terminal it opens its files, or standard
// input without operands and for `-`, in the pager (`pager.ts`), the game's first full-screen
// program: the UI runs it on the whole terminal until the player quits. Into a pipe or a file it
// copies its inputs like `cat`, as less does when its output is no terminal.
//
// Files that cannot be opened are reported first, in less's words (`NAME: No such file or
// directory`, `NAME is a directory`); the pager shows the others. less has many options and
// commands on its command line (`+G`); the game simulates none of them yet.

import type { CommandContext, CommandResult, CommandStop } from "../interpreter";
import { openForReading } from "../fs-read";
import type { PagerFile } from "../pager";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { statPath } from "./file-details";
import { STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";

/** less's exit status after an error (`QUIT_ERROR`). */
const FAILURE = 1;

/** The message for less without a file and a terminal as its input. */
const MISSING_FILENAME = 'Missing filename ("less --help" for help)\n';

export const less = {
  name: "less",
  run: (context: CommandContext): CommandResult => {
    const parsed = parseArguments(context.args);
    if ("stop" in parsed) {
      return parsed;
    }
    const operands = parsed.operands.length === 0 ? [STDIN_OPERAND] : parsed.operands;
    if (
      operands.length === 1 &&
      operands[0] === STDIN_OPERAND &&
      context.stdin.kind === "terminal"
    ) {
      context.stderr(MISSING_FILENAME);
      return { exitStatus: FAILURE };
    }
    const files: PagerFile[] = [];
    let failed = false;
    for (const operand of operands) {
      const opened = openInput(context, operand);
      switch (opened.kind) {
        case "terminal":
          return TERMINAL_INPUT;
        case "failed":
          context.stderr(`${opened.message}\n`);
          failed = true;
          break;
        case "file":
          files.push(opened.file);
          break;
      }
    }
    if (context.terminal === undefined) {
      // Not a terminal: less copies its inputs like cat.
      for (const file of files) {
        context.stdout(file.text);
      }
    } else if (files.length > 0) {
      context.terminal.runFullScreen({ kind: "pager", files });
    }
    return { exitStatus: failed && files.length === 0 ? FAILURE : 0 };
  },
};

/**
 * The operands of less's command line, or the stop for the first option: every argument that
 * starts with `-` or `+` before `--` is an option or a command, except `-` alone.
 */
function parseArguments(
  args: readonly string[],
): { readonly operands: readonly string[] } | CommandStop {
  const operands: string[] = [];
  let optionsEnd = false;
  for (const arg of args) {
    if (!optionsEnd && arg === "--") {
      optionsEnd = true;
    } else if (
      !optionsEnd &&
      arg !== STDIN_OPERAND &&
      (arg.startsWith("-") || arg.startsWith("+"))
    ) {
      return { stop: { key: "option-not-simulated", option: optionName(arg) } };
    } else {
      operands.push(arg);
    }
  }
  return { operands };
}

/** The option an argument starts with: `--name` up to `=`, else its first two characters. */
function optionName(arg: string): string {
  if (arg.startsWith("--")) {
    const equals = arg.indexOf("=");
    return equals === -1 ? arg : arg.slice(0, equals);
  }
  return Array.from(arg).slice(0, 2).join("");
}

type OpenedInput =
  | { readonly kind: "file"; readonly file: PagerFile }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "terminal" };

/** Opens a file operand, or standard input for `-`, as less does. */
function openInput(context: CommandContext, operand: string): OpenedInput {
  if (operand === STDIN_OPERAND) {
    switch (context.stdin.kind) {
      case "terminal":
        return { kind: "terminal" };
      case "directory":
        // Every read(2) of a directory fails; less shows what it read: nothing.
        return { kind: "file", file: { name: undefined, text: "" } };
      case "text":
        return { kind: "file", file: { name: undefined, text: context.stdin.text } };
    }
  }
  const opened = openForReading(context.world, context.session, operand);
  if (!opened.ok) {
    return { kind: "failed", message: `${operand}: ${LOOKUP_ERROR_MESSAGES[opened.error]}` };
  }
  switch (opened.opened.kind) {
    case "directory":
      return { kind: "failed", message: `${operand} is a directory` };
    case "file":
      break;
  }
  const found = statPath(context.world, context.session, operand);
  if (found.ok && found.node.kind === "character-device") {
    const message = `${operand} is not a regular file (use -f to see it)`;
    return { kind: "failed", message };
  }
  return { kind: "file", file: { name: operand, text: opened.opened.content } };
}

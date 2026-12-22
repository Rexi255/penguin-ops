// Where the shell finds a command name, for `type`, `command -v` and `which`: keywords and
// builtins of bash, and programs in the directories of `PATH` (`programs.ts`).

import { type CommandContext, SHELL_ONLY_BUILTINS } from "../interpreter";
import { programAt, type ProgramSearch, searchPath } from "../programs";

const KEYWORDS: ReadonlySet<string> = new Set([
  "if",
  "then",
  "else",
  "elif",
  "fi",
  "case",
  "esac",
  "for",
  "select",
  "while",
  "until",
  "do",
  "done",
  "in",
  "function",
  "time",
  "{",
  "}",
  "!",
  "[[",
  "]]",
  "coproc",
]);

/** Builtins that are programs of Debian too. */
const SHARED_BUILTINS: ReadonlySet<string> = new Set([
  "[",
  "echo",
  "false",
  "kill",
  "printf",
  "pwd",
  "test",
  "true",
]);

export function isKeyword(name: string): boolean {
  return KEYWORDS.has(name);
}

export function isBuiltin(context: CommandContext, name: string): boolean {
  return (SHELL_ONLY_BUILTINS.has(name) || SHARED_BUILTINS.has(name)) && context.isCommand(name);
}

/** The search for programs in the shell of `context`. */
function searchOf({ world, session, isCommand }: CommandContext): ProgramSearch {
  const isProgram = (name: string): boolean => !SHELL_ONLY_BUILTINS.has(name) && isCommand(name);
  return { world, session, isProgram };
}

/**
 * The paths of the program `name`: one for every directory of `PATH` that has it, in order. A
 * name with a slash is a path itself.
 */
export function programPaths(context: CommandContext, name: string): readonly string[] {
  const search = searchOf(context);
  if (name.includes("/")) {
    return programAt(search, name).kind === "error" ? [] : [name];
  }
  return searchPath(search, name);
}

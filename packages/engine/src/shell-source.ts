// Where the commands that a shell runs come from (ADR 0187): the player's input or a script. It
// decides how the shell starts its messages. An interactive bash writes `bash: `, a script its name
// and the line, `./backup.sh: line 3: `, and Debian's `sh`, which is dash, `./backup.sh: 3: `.

import type { ParseError } from "./parser";

/** The text a shell runs, and how it reports errors in it. */
export interface ShellSource {
  readonly style: "interactive" | "bash" | "dash";
  /** The name before the messages: the script as the player wrote it, or the shell's name. */
  readonly name: string;
  readonly text: string;
  /** The number of the text's first line. */
  readonly firstLine: number;
}

/** The input of an interactive shell. */
export const INTERACTIVE_SOURCE: ShellSource = {
  style: "interactive",
  name: "bash",
  text: "",
  firstLine: 1,
};

/** The number of the line with the offset `offset`. */
export function lineAt(source: ShellSource, offset: number): number {
  return source.firstLine + source.text.slice(0, offset).split("\n").length - 1;
}

/** What the shell writes before a message about the command at `offset`. */
export function messagePrefix(source: ShellSource, offset: number): string {
  switch (source.style) {
    case "interactive":
      return `${source.name}: `;
    case "bash":
      return `${source.name}: line ${String(lineAt(source, offset))}: `;
    case "dash":
      return `${source.name}: ${String(lineAt(source, offset))}: `;
  }
}

/** An error of the parser that a shell reports itself, unlike an unsupported feature. */
export type ShellSyntaxError = Exclude<ParseError, { readonly kind: "unsupported" }>;

/** The closing character that bash looks for after an incomplete input. */
const CLOSING_CHARACTERS: Partial<Record<string, string>> = {
  "single-quote": "'",
  "double-quote": '"',
  "closing-brace": "}",
  "closing-parenthesis": ")",
  backquote: "`",
};

/** The message for a syntax error in `source`, as the shell writes it. */
export function syntaxErrorMessage(error: ShellSyntaxError, source: ShellSource): string {
  const isIncomplete = error.kind === "incomplete";
  const closing = isIncomplete ? CLOSING_CHARACTERS[error.missing] : undefined;
  // Bash finds a missing end only at the end of the text, but reports a quote at its own line.
  const offset = isIncomplete && closing === undefined ? source.text.length : error.start;
  const prefix = messagePrefix(source, offset);
  if (error.kind === "identifier") {
    return `${prefix}\`${error.name}': not a valid identifier\n`;
  }
  if (source.style === "dash") {
    const problem =
      error.kind === "syntax"
        ? `${error.near === "newline" ? "newline" : `"${error.near}"`} unexpected`
        : closing === undefined
          ? "end of file unexpected"
          : closing === "'" || closing === '"'
            ? "Unterminated quoted string"
            : `Missing '${closing}'`;
    return `${prefix}Syntax error: ${problem}\n`;
  }
  if (error.kind === "incomplete") {
    return closing === undefined
      ? `${prefix}syntax error: unexpected end of file\n`
      : `${prefix}unexpected EOF while looking for matching \`${closing}'\n`;
  }
  const message = `${prefix}syntax error near unexpected token \`${error.near}'\n`;
  if (source.style === "interactive") {
    return message;
  }
  const line = source.text.split("\n")[lineAt(source, error.start) - source.firstLine] ?? "";
  return `${message}${prefix}\`${line}'\n`;
}

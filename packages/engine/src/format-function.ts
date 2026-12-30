// How bash shows a function (`type NAME`), following `print_cmd.c` of bash 5.2 (ADR 0187): it
// writes the commands anew from the syntax tree, with its own line breaks and four blanks per
// level, whatever the player typed.

import type { WordPart } from "./lexer";
import type {
  AndOrList,
  CaseClause,
  Command,
  CompoundCommand,
  FunctionDefinition,
  Pipeline,
  Redirection,
  Script,
} from "./parser";

/** The function `definition` as bash writes it, without a line break at the end. */
export function formatFunction({ name, body }: FunctionDefinition): string {
  const block =
    body.kind === "group" ? formatCompound(body) : `{ \n${indent(formatCompound(body))}\n}`;
  return `${name} () \n${block}`.replaceAll(LINE_START, "");
}

/** Marks a line of a here-document, which is not indented. */
const LINE_START = "\0";

function indent(text: string): string {
  return text
    .split("\n")
    .map((line) => (line === "" || line.startsWith(LINE_START) ? line : `    ${line}`))
    .join("\n");
}

function formatScript(script: Script): string {
  return script.lists.map(formatList).join(";\n");
}

/** The commands inside a compound command, one level deeper. */
function block(script: Script): string {
  return `${indent(formatScript(script))};\n`;
}

function formatList({ first, rest }: AndOrList): string {
  return [
    formatPipeline(first),
    ...rest.map(({ operator, pipeline }) => `${operator} ${formatPipeline(pipeline)}`),
  ].join(" ");
}

function formatPipeline({ commands, negated }: Pipeline): string {
  return (negated === true ? "! " : "") + commands.map(formatCommand).join(" | ");
}

function formatCommand(command: Command): string {
  switch (command.kind) {
    case "simple":
      return [
        ...command.assignments.map(({ raw }) => raw),
        ...command.words.map(({ raw }) => raw),
        ...command.redirections.map(formatRedirection),
      ].join(" ");
    case "function":
      return `function ${formatFunction(command)}`;
    case "if":
    case "while":
    case "until":
    case "for":
    case "arithmetic-for":
    case "case":
    case "group":
    case "subshell":
    case "arithmetic":
      return [formatCompound(command), ...command.redirections.map(formatRedirection)].join(" ");
  }
}

function formatRedirection({ operator, fd = "", target }: Redirection): string {
  if (operator === "<<") {
    const document = target.parts.map(partText).join("") + target.raw.replace(/["'\\]/gu, "");
    const lines = document.split("\n").map((line) => LINE_START + line);
    return `${fd}<<${target.raw}\n${lines.join("\n")}\n`;
  }
  const isClose = operator === ">&" || operator === "<&";
  return `${fd}${operator}${isClose ? "" : " "}${target.raw}`;
}

/** A part of a here-document as the player wrote it. */
function partText(part: WordPart): string {
  switch (part.kind) {
    case "text":
      return part.text;
    case "parameter":
      return part.operation?.source ?? `\${${part.name}}`;
    case "command":
      return `$(${part.source})`;
    case "arithmetic":
      return `$((${part.expression.map(partText).join("")}))`;
    case "tilde":
      return `~${part.user}`;
  }
}

function formatCompound(command: CompoundCommand): string {
  switch (command.kind) {
    case "if": {
      // Bash keeps `elif` as an `if` inside `else`.
      const [first, ...more] = command.branches;
      if (first === undefined) {
        return "";
      }
      const start = `if ${formatScript(first.condition)}; then\n${block(first.body)}`;
      if (more.length > 0) {
        return `${start}else\n${indent(formatCompound({ ...command, branches: more }))};\nfi`;
      }
      return `${start}${command.otherwise === undefined ? "" : `else\n${block(command.otherwise)}`}fi`;
    }
    case "while":
    case "until":
      return `${command.kind} ${formatScript(command.condition)}; do\n${block(command.body)}done`;
    case "for": {
      const words = command.words?.map(({ raw }) => raw).join(" ") ?? '"$@"';
      return `for ${command.name} in ${words};\ndo\n${block(command.body)}done`;
    }
    case "arithmetic-for": {
      const [init, condition, update] = [command.init, command.condition, command.update].map(
        (expression) => expression?.raw.trim() ?? "1",
      );
      const head = `for ((${init ?? ""}; ${condition ?? ""}; ${update ?? ""}))`;
      return `${head}\ndo\n${block(command.body)}done`;
    }
    case "case":
      return `case ${command.word.raw} in \n${indent(command.clauses.map(formatClause).join("\n"))}\nesac`;
    case "group":
      return `{ \n${indent(formatScript(command.body))}\n}`;
    case "subshell":
      return `( ${formatScript(command.body)} )`;
    case "arithmetic":
      return `((${command.expression.raw}))`;
  }
}

function formatClause({ patterns, body, terminator }: CaseClause): string {
  const lines = body.lists.length === 0 ? "" : `\n${indent(formatScript(body))}`;
  return `${patterns.map(({ raw }) => raw).join(" | ")})${lines}\n${terminator}`;
}

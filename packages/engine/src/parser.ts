// Parser of the shell (ADR 0007, ADR 0045): turns the tokens of the lexer into a syntax tree of
// lists, pipelines and simple commands like bash. It finds assignments and the tildes in them,
// reports bash's syntax errors as values and rejects bash syntax that the game does not simulate
// yet with an "unsupported" error, so that nothing pretends to work. Compound commands, functions
// and aliases came with ADR 0187.

import {
  type ArithmeticToken,
  lex,
  lexExpression,
  type MissingInput,
  type RedirectionOperator,
  type RedirectionToken,
  type Token,
  type UnsupportedFeature,
  type WordPart,
  type WordToken,
} from "./lexer";
import { operandsOf } from "./parameter-syntax";

/** A word of a command with its parts and where it was found in the input (`end` exclusive). */
export interface Word {
  readonly parts: readonly WordPart[];
  readonly start: number;
  readonly end: number;
  readonly raw: string;
}

/**
 * A variable assignment before the command name: `name=value`, or `name+=value` (`append`).
 * `value` holds the parts after the `=`; tildes after the `=` and after each unquoted `:` are
 * tilde parts. An empty `value` is the empty string.
 */
export interface Assignment {
  readonly name: string;
  readonly append: boolean;
  readonly value: readonly WordPart[];
  readonly start: number;
  readonly end: number;
  readonly raw: string;
}

/** The redirection operators the game simulates. `<<-` becomes `<<`, whose lines are ready. */
export type SupportedRedirectionOperator =
  "<" | ">" | ">>" | "<<" | "<<<" | "<&" | ">&" | "&>" | "&>>";

/**
 * A redirection such as `> out.txt` or `2>> errors.log`. `fd` holds the digits before the
 * operator as written, or `undefined` for the default (0 for `<`, 1 for `>` and `>>`); the
 * interpreter checks the range. `start` is the start of the operator, `end` the end of the target.
 * The parts of `target` are the lines of the here-document after `<<`.
 */
export interface Redirection {
  readonly operator: SupportedRedirectionOperator;
  readonly fd: string | undefined;
  readonly target: Word;
  readonly start: number;
  readonly end: number;
}

/**
 * A simple command: assignments, then words (the command name and its arguments), and
 * redirections in the order they were written. Each list may be empty, but not all three.
 * Arguments and redirection targets that look like assignments (`a=~/x`) get tilde parts like
 * assignments.
 */
export interface SimpleCommand {
  readonly kind: "simple";
  readonly assignments: readonly Assignment[];
  readonly words: readonly Word[];
  readonly redirections: readonly Redirection[];
  readonly start: number;
  readonly end: number;
}

/** What every compound command has: the redirections after it, which hold for all of it. */
interface CompoundBase {
  readonly redirections: readonly Redirection[];
  readonly start: number;
  readonly end: number;
}

/** `if …; then …; elif …; then …; else …; fi`. */
export interface IfCommand extends CompoundBase {
  readonly kind: "if";
  /** The conditions of `if` and `elif` with their commands, in order. */
  readonly branches: readonly { readonly condition: Script; readonly body: Script }[];
  readonly otherwise: Script | undefined;
}

/** `while …; do …; done` or `until …; do …; done`. */
export interface WhileCommand extends CompoundBase {
  readonly kind: "while" | "until";
  readonly condition: Script;
  readonly body: Script;
}

/** `for NAME in …; do …; done`; without `in`, `words` is missing and stands for `"$@"`. */
export interface ForCommand extends CompoundBase {
  readonly kind: "for";
  readonly name: string;
  readonly words: readonly Word[] | undefined;
  readonly body: Script;
}

/** `for ((…; …; …)); do …; done`. An empty expression is `undefined`. */
export interface ArithmeticForCommand extends CompoundBase {
  readonly kind: "arithmetic-for";
  readonly init: Expression | undefined;
  readonly condition: Expression | undefined;
  readonly update: Expression | undefined;
  readonly body: Script;
}

/** One clause of `case`: its patterns, its commands, and how it ends. */
export interface CaseClause {
  readonly patterns: readonly Word[];
  readonly body: Script;
  /** `;;` leaves the command, `;&` runs the next clause, `;;&` tests the next patterns. */
  readonly terminator: ";;" | ";&" | ";;&";
}

/** `case WORD in PATTERN) …;; esac`. */
export interface CaseCommand extends CompoundBase {
  readonly kind: "case";
  readonly word: Word;
  readonly clauses: readonly CaseClause[];
}

/** `{ …; }`, which runs in the shell itself, or `( … )`, which runs in a subshell. */
export interface GroupCommand extends CompoundBase {
  readonly kind: "group" | "subshell";
  readonly body: Script;
}

/** An arithmetic expression as text and as parts to expand. */
export interface Expression {
  readonly raw: string;
  readonly parts: readonly WordPart[];
}

/** `((…))`. */
export interface ArithmeticCommand extends CompoundBase {
  readonly kind: "arithmetic";
  readonly expression: Expression;
}

/** A compound command: it holds other commands or an expression. */
export type CompoundCommand =
  | IfCommand
  | WhileCommand
  | ForCommand
  | ArithmeticForCommand
  | CaseCommand
  | GroupCommand
  | ArithmeticCommand;

/** `NAME () COMMAND` or `function NAME COMMAND`: defines a function. */
export interface FunctionDefinition {
  readonly kind: "function";
  readonly name: string;
  readonly body: CompoundCommand;
  readonly start: number;
  readonly end: number;
}

/** A command of a pipeline. */
export type Command = SimpleCommand | CompoundCommand | FunctionDefinition;

/** Commands connected with `|`; one command is a pipeline of length one. */
export interface Pipeline {
  readonly commands: readonly Command[];
  /** Whether a `!` before it turns its exit status around; missing means no. */
  readonly negated?: true;
  readonly start: number;
  readonly end: number;
}

/** The operators that connect pipelines by the exit code of the previous one. */
export type AndOrOperator = "&&" | "||";

/** A pipeline that runs after `&&` or `||`. */
export interface AndOrPart {
  readonly operator: AndOrOperator;
  readonly pipeline: Pipeline;
}

/** Pipelines connected with `&&` and `||`, which bash evaluates from left to right. */
export interface AndOrList {
  readonly first: Pipeline;
  readonly rest: readonly AndOrPart[];
  readonly start: number;
  readonly end: number;
}

/**
 * And-or lists separated by `;` or line breaks, in order: a whole input, which may be empty, or
 * the commands inside a compound command.
 */
export interface Script {
  readonly lists: readonly AndOrList[];
}

/**
 * What the input still needs: what the lexer reports, a `command` after `|`, `&&` or `||` at the
 * end of the input, or the `rest` of a compound command, such as `fi`. An interactive shell asks
 * for the next line; at the end of a script bash reports "syntax error: unexpected end of file".
 */
export type ParseMissingInput = MissingInput | "command" | "rest";

/** Bash syntax that the game does not simulate yet. The UI explains it with a game notice. */
export type UnsupportedSyntax =
  | "background-job"
  | "read-write-redirection"
  | "clobber-redirection"
  | "time-keyword"
  | "select-loop"
  | "conditional-command"
  | "coprocess"
  | "array";

/**
 * Why the input could not be parsed. `start` is the offset where the problem begins.
 *
 * - `incomplete`: the input ends too early; see `ParseMissingInput`.
 * - `unsupported`: a feature of the lexer or bash syntax that the game does not simulate yet.
 * - `syntax`: bash's "syntax error near unexpected token `near'"; `near` is the token as bash
 *   names it (`newline` for a line break or the end of the input).
 */
export type ParseError =
  | {
      readonly kind: "incomplete";
      readonly missing: ParseMissingInput;
      readonly start: number;
      /** The missing last line of a here-document and the offset of the line break before its first. */
      readonly hereDocument?: { readonly delimiter: string; readonly lineBreak: number };
    }
  | {
      readonly kind: "unsupported";
      readonly feature: UnsupportedFeature | UnsupportedSyntax;
      readonly start: number;
    }
  | { readonly kind: "syntax"; readonly near: string; readonly start: number };

/** The result of `parse`: the syntax tree of the input, or the first error. */
export type ParseResult =
  | { readonly ok: true; readonly script: Script }
  | {
      readonly ok: false;
      readonly error: ParseError;
      /**
       * The lists on the lines before the one with the error. Bash reads a script line by line, so
       * it runs them before it finds the error; missing means none.
       */
      readonly before?: Script;
    };

/** How `parse` reads its input. */
export interface ParseOptions {
  /** Whether `!` starts a history expansion, as in an interactive shell; true by default. */
  readonly historyExpansion?: boolean;
  /** The aliases of the shell by name; none by default, as in a script. */
  readonly aliases?: ReadonlyMap<string, string>;
}

/** Reserved words that start bash syntax the game does not simulate yet. */
const UNSUPPORTED_RESERVED_WORDS: ReadonlyMap<string, UnsupportedSyntax> = new Map([
  ["select", "select-loop"],
  ["[[", "conditional-command"],
  ["coproc", "coprocess"],
]);

/** Reserved words that bash never accepts at the start of a command outside compound commands. */
const MISPLACED_RESERVED_WORDS = new Set([
  "then",
  "else",
  "elif",
  "fi",
  "do",
  "done",
  "esac",
  "in",
  "}",
  "]]",
]);

/** Reserved words that start a compound command or a function definition. */
const COMPOUND_STARTERS: ReadonlySet<string> = new Set([
  "if",
  "while",
  "until",
  "for",
  "case",
  "function",
  "{",
]);

/** The name of a shell variable. */
export const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const ASSIGNMENT_START = /^([A-Za-z_][A-Za-z0-9_]*)(\+?)=/;
/** The start of an array assignment as an argument, such as `a=` in `declare a=(1 2)`. */
const EMPTY_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*\+?=$/;
/** The builtins after which bash reads `name=(…)` as an assignment. */
const DECLARATION_BUILTINS = new Set("declare export local readonly typeset".split(" "));
const ARRAY_ELEMENT_START = /^[A-Za-z_][A-Za-z0-9_]*\[/;

/** Carries a parse error from deep inside the parser to `parse`, which returns it as a value. */
class ParseFailure extends Error {
  /** The lists before the line with the error, once the parser knows them. */
  before: Script | undefined;

  constructor(readonly error: ParseError) {
    super(`parse error: ${error.kind}`);
  }
}

/**
 * Parses `input` like bash into lists of and-or lists of pipelines of simple commands:
 *
 * - `;` and line breaks separate lists; empty lines and a trailing `;` are allowed;
 * - `&&` and `||` connect pipelines, `|` connects commands; line breaks may follow all three;
 * - words of the form `name=value` or `name+=value` before the command name are assignments;
 * - redirections (with an optional file descriptor such as `2>`) need a word as target; `|&` is
 *   `2>&1 |`;
 * - `if`, `while`, `until`, `for`, `case`, `{ … }`, `( … )`, `((…))` and functions hold lists of
 *   their own, and `!` before a pipeline negates it;
 * - the first word of a command is replaced by its alias, and the word after it too if the alias
 *   ends with a blank.
 *
 * Lexer errors are returned unchanged. An input that ends inside a compound command or after `|`,
 * `&&` or `||` gives an "incomplete" error. Misplaced operators and reserved words give bash's
 * syntax error. Background jobs, `<>`, `>|`, `time`, `select`, `[[ … ]]`, coprocesses and arrays
 * give an "unsupported" error. The commands inside `$(…)` are checked too.
 */
export function parse(input: string, options: ParseOptions = {}): ParseResult {
  const lexed = lex(input, options);
  if (!lexed.ok) {
    const before = linesBefore(input, lexed.error.start, options);
    return { ok: false, error: lexed.error, ...before };
  }
  try {
    return { ok: true, script: new Parser(lexed.tokens, input, options).run() };
  } catch (failure) {
    if (failure instanceof ParseFailure) {
      const { error, before } = failure;
      return { ok: false, error, ...(before === undefined ? {} : { before }) };
    }
    throw failure;
  }
}

/** The commands on the lines before the one at `offset`, as far as they are complete. */
function linesBefore(
  input: string,
  offset: number,
  options: ParseOptions,
): { readonly before?: Script } {
  const lineStart = input.lastIndexOf("\n", offset - 1);
  if (lineStart <= 0) {
    return {};
  }
  const parsed = parse(input.slice(0, lineStart), options);
  const before = parsed.ok ? parsed.script : parsed.before;
  return before === undefined ? {} : { before };
}

/** How bash names a token in "syntax error near unexpected token". */
function nearText(token: Token): string {
  switch (token.kind) {
    case "word":
      return token.raw;
    case "control":
      return token.operator;
    case "redirection":
      return token.fd ?? token.operator;
    case "arithmetic":
      return "(";
    case "newline":
      return "newline";
  }
}

/** Whether the game simulates a redirection operator, and which feature it is if not. */
type RedirectionSupport =
  | { readonly supported: true; readonly operator: SupportedRedirectionOperator }
  | { readonly supported: false; readonly feature: UnsupportedSyntax };

function redirectionSupport(operator: RedirectionOperator): RedirectionSupport {
  const unsupported = (feature: UnsupportedSyntax): RedirectionSupport => ({
    supported: false,
    feature,
  });
  switch (operator) {
    case "<":
    case ">":
    case ">>":
    case "<<":
    case "<<<":
    case "<&":
    case ">&":
    case "&>":
    case "&>>":
      return { supported: true, operator };
    case "<<-":
      return { supported: true, operator: "<<" };
    case "<>":
      return unsupported("read-write-redirection");
    case ">|":
      return unsupported("clobber-redirection");
  }
}

/** The parts of a word of the form `name=value` or `name+=value`, if it has that form. */
interface AssignmentShape {
  readonly name: string;
  readonly append: boolean;
  /** `name=` or `name+=`. */
  readonly lead: string;
  readonly value: readonly WordPart[];
}

/** Bash takes a word as an assignment if it starts with an unquoted `name=` or `name+=`. */
function assignmentShape(word: WordToken): AssignmentShape | undefined {
  const [first, ...rest] = word.parts;
  if (first?.kind !== "text" || first.quoted) {
    return undefined;
  }
  const match = ASSIGNMENT_START.exec(first.text);
  if (match === null) {
    return undefined;
  }
  const [lead, name = "", plus = ""] = match;
  const remainder = first.text.slice(lead.length);
  const value: WordPart[] =
    remainder === "" ? rest : [{ kind: "text", text: remainder, quoted: false }, ...rest];
  return { name, append: plus === "+", lead, value };
}

/**
 * Finds the tilde prefixes of an assignment value like bash: a `~` at the start of the value or
 * after an unquoted `:` starts a prefix that ends before the next `/` or `:`. It is a tilde part
 * only if it is unquoted text without `!`, so `~"/x"` and `~$USER` stay literal. `lead` is
 * unquoted text that comes before the value in the result (`name=` for argument words).
 */
function withTildePrefixes(lead: string, value: readonly WordPart[]): WordPart[] {
  const result: WordPart[] = [];
  let pending = lead;
  let atPrefixStart = true;
  const flush = (): void => {
    if (pending !== "") {
      result.push({ kind: "text", text: pending, quoted: false });
      pending = "";
    }
  };
  value.forEach((part, index) => {
    if (part.kind !== "text" || part.quoted) {
      flush();
      result.push(part);
      atPrefixStart = false;
      return;
    }
    const text = part.text;
    const isLastPart = index === value.length - 1;
    let position = 0;
    while (position < text.length) {
      const c = text.charAt(position);
      if (atPrefixStart && c === "~") {
        const end = prefixEnd(text, position + 1);
        const user = text.slice(position + 1, end);
        if ((end < text.length || isLastPart) && !user.includes("!")) {
          flush();
          result.push({ kind: "tilde", user });
          position = end;
          atPrefixStart = false;
          continue;
        }
      }
      pending += c;
      atPrefixStart = c === ":";
      position += 1;
    }
  });
  flush();
  return result;
}

/** The offset of the first `/` or `:` at or after `from`, or the length of `text`. */
function prefixEnd(text: string, from: number): number {
  for (let index = from; index < text.length; index += 1) {
    const c = text.charAt(index);
    if (c === "/" || c === ":") {
      return index;
    }
  }
  return text.length;
}

function toWord(token: WordToken, parts: readonly WordPart[] = token.parts): Word {
  return { parts, start: token.start, end: token.end, raw: token.raw };
}

/**
 * An argument or redirection target. Bash finds tildes in words that look like assignments
 * (`a=~/x`) there as well, although they are not assignments.
 */
function toArgumentWord(token: WordToken): Word {
  const shape = assignmentShape(token);
  return toWord(
    token,
    shape === undefined ? token.parts : withTildePrefixes(shape.lead, shape.value),
  );
}

/** The parts of a simple command while it is being read. */
interface OpenCommand {
  readonly start: number;
  readonly assignments: Assignment[];
  readonly words: Word[];
  readonly redirections: Redirection[];
}

class Parser {
  private position = 0;
  private readonly tokens: Token[];
  private readonly aliases: ReadonlyMap<string, string>;
  /** The aliases whose text a token comes from; bash does not expand them again in it. */
  private readonly expandedAliases = new Map<Token, ReadonlySet<string>>();
  /** Words after an alias that ends with a blank, which bash checks for aliases too. */
  private readonly aliasCandidates = new Set<Token>();

  constructor(
    tokens: readonly Token[],
    private readonly input: string,
    private readonly options: ParseOptions,
  ) {
    this.tokens = [...tokens];
    this.aliases = options.aliases ?? new Map<string, string>();
  }

  run(): Script {
    const lists: AndOrList[] = [];
    let start = 0;
    try {
      this.skipNewlines();
      let next = this.peek();
      while (next !== undefined) {
        start = next.start;
        lists.push(this.parseAndOrList(next));
        const token = this.peek();
        if (token === undefined) {
          break;
        }
        this.expectSeparator(token);
        next = this.peek();
      }
    } catch (failure) {
      if (failure instanceof ParseFailure) {
        const lineStart = this.input.lastIndexOf("\n", start - 1);
        const before = lists.filter((list) => list.start < lineStart);
        failure.before = before.length === 0 ? undefined : { lists: before };
      }
      throw failure;
    }
    return { lists };
  }

  /** Skips the `;` or line break after a list, and the line breaks after it. */
  private expectSeparator(token: Token): void {
    if (token.kind === "newline" || (token.kind === "control" && token.operator === ";")) {
      this.position += 1;
      this.skipNewlines();
    } else if (token.kind === "control" && token.operator === "&") {
      this.fail({ kind: "unsupported", feature: "background-job", start: token.start });
    } else {
      this.failNear(token);
    }
  }

  private peek(offset = 0): Token | undefined {
    return this.tokens[this.position + offset];
  }

  private fail(error: ParseError): never {
    throw new ParseFailure(error);
  }

  private failNear(token: Token): never {
    this.fail({ kind: "syntax", near: nearText(token), start: token.start });
  }

  private skipNewlines(): void {
    while (this.peek()?.kind === "newline") {
      this.position += 1;
    }
  }

  /** Skips line breaks after `|`, `&&` or `||` and returns the token that starts the command. */
  private expectCommandAfter(operatorStart: number): Token {
    this.skipNewlines();
    const token = this.peek();
    if (token === undefined) {
      this.fail({ kind: "incomplete", missing: "command", start: operatorStart });
    }
    return token;
  }

  private parseAndOrList(startToken: Token): AndOrList {
    const first = this.parsePipeline(startToken);
    const rest: AndOrPart[] = [];
    for (;;) {
      const token = this.peek();
      if (token?.kind !== "control" || (token.operator !== "&&" && token.operator !== "||")) {
        break;
      }
      this.position += 1;
      const next = this.expectCommandAfter(token.start);
      rest.push({ operator: token.operator, pipeline: this.parsePipeline(next) });
    }
    const last = rest.at(-1)?.pipeline ?? first;
    return { first, rest, start: first.start, end: last.end };
  }

  private parsePipeline(startToken: Token): Pipeline {
    let negated = false;
    let commandToken = startToken;
    while (commandToken.kind === "word" && commandToken.raw === "!") {
      negated = !negated;
      this.position += 1;
      const next = this.peek();
      if (next === undefined || next.kind === "newline" || this.isToken(next, ";")) {
        // `!` alone is a pipeline without a command, whose exit status is the negated 0.
        const { start, end } = startToken;
        const empty = { ...EMPTY_COMMAND, start, end };
        return { commands: [empty], start, end, ...(negated ? { negated } : {}) };
      }
      commandToken = next;
    }
    const first = this.parseCommand(commandToken, true);
    const commands: Command[] = [first];
    let last = first;
    for (;;) {
      const token = this.peek();
      if (token?.kind !== "control" || (token.operator !== "|" && token.operator !== "|&")) {
        break;
      }
      if (token.operator === "|&") {
        commands[commands.length - 1] = withStandardErrorPiped(last, token.start, token.end);
      }
      this.position += 1;
      last = this.parseCommand(this.expectCommandAfter(token.start), false);
      commands.push(last);
    }
    const { start } = startToken;
    return { commands, start, end: last.end, ...(negated ? { negated } : {}) };
  }

  /** Reads the command that starts with `startToken`, the current token. */
  private parseCommand(startToken: Token, atPipelineStart: boolean): Command {
    this.expandAliases();
    const token = this.peek();
    if (token === undefined || (token !== startToken && token.kind === "newline")) {
      // An alias without any words: an empty command.
      return { ...EMPTY_COMMAND, start: startToken.start, end: startToken.end };
    }
    if (token.kind === "arithmetic") {
      return this.parseArithmeticCommand(token);
    }
    if (token.kind === "control" && token.operator === "(") {
      return this.parseGroup(token, "subshell", ")");
    }
    if (token.kind === "control" || token.kind === "newline") {
      this.failNear(token);
    }
    if (token.kind === "word") {
      if (COMPOUND_STARTERS.has(token.raw)) {
        return this.parseReservedWord(token);
      }
      this.checkReservedWord(token, atPipelineStart);
    }
    return this.parseSimpleCommand(token.start);
  }

  /**
   * Replaces the current word by its alias, and the first word of the result again, but never by
   * an alias whose text it comes from.
   */
  private expandAliases(): void {
    for (;;) {
      const token = this.peek();
      if (token?.kind !== "word") {
        return;
      }
      const value = this.aliases.get(token.raw);
      const used = this.expandedAliases.get(token) ?? new Set<string>();
      if (value === undefined || used.has(token.raw)) {
        return;
      }
      const lexed = lex(value, this.options);
      if (!lexed.ok) {
        this.fail({ ...lexed.error, start: token.start });
      }
      const names = new Set([...used, token.raw]);
      const { start, end } = token;
      const replacement = lexed.tokens.map((part): Token => ({ ...part, start, end }));
      this.tokens.splice(this.position, 1, ...replacement);
      for (const part of replacement) {
        this.expandedAliases.set(part, names);
      }
      const after = this.peek(replacement.length);
      if (after !== undefined && /[ \t]$/u.test(value)) {
        this.aliasCandidates.add(after);
      }
    }
  }

  /** Rejects reserved words at the start of a command, as far as the game does not simulate them. */
  private checkReservedWord(token: WordToken, atPipelineStart: boolean): void {
    const unsupported = UNSUPPORTED_RESERVED_WORDS.get(token.raw);
    if (unsupported !== undefined) {
      this.fail({ kind: "unsupported", feature: unsupported, start: token.start });
    }
    if (MISPLACED_RESERVED_WORDS.has(token.raw) || token.raw === "!") {
      this.failNear(token);
    }
    if (token.raw === "time" && atPipelineStart) {
      this.fail({ kind: "unsupported", feature: "time-keyword", start: token.start });
    }
  }

  private parseReservedWord(token: WordToken): CompoundCommand | FunctionDefinition {
    switch (token.raw) {
      case "if":
        return this.parseIf(token);
      case "while":
      case "until":
        return this.parseWhile(token, token.raw);
      case "for":
        return this.parseFor(token);
      case "case":
        return this.parseCase(token);
      case "function":
        return this.parseFunctionKeyword(token);
      default:
        return this.parseGroup(token, "group", "}");
    }
  }

  /** The error for an input that ends inside the compound command that starts at `start`. */
  private failUnfinished(start: number): never {
    this.fail({ kind: "incomplete", missing: "rest", start });
  }

  /** Whether `token` is the reserved word or the operator `text`. */
  private isToken(token: Token | undefined, text: string): boolean {
    return (
      (token?.kind === "word" && token.raw === text) ||
      (token?.kind === "control" && token.operator === text)
    );
  }

  /** Reads the current token, which must be `text`. */
  private expect(text: string, start: number): Token {
    const token = this.peek();
    if (token === undefined) {
      this.failUnfinished(start);
    }
    if (!this.isToken(token, text)) {
      this.failNear(token);
    }
    this.position += 1;
    return token;
  }

  /**
   * Reads the lists of the compound command that starts at `start` up to one of `ends`, which
   * stays the current token. Only the clauses of `case` may be empty.
   */
  private parseBody(ends: readonly string[], start: number, mayBeEmpty = false): Script {
    const lists: AndOrList[] = [];
    for (;;) {
      this.skipNewlines();
      const token = this.peek();
      if (token === undefined) {
        this.failUnfinished(start);
      }
      if (ends.some((end) => this.isToken(token, end))) {
        if (lists.length === 0 && !mayBeEmpty) {
          this.failNear(token);
        }
        return { lists };
      }
      lists.push(this.parseAndOrList(token));
      const next = this.peek();
      if (next === undefined) {
        this.failUnfinished(start);
      }
      if (next.kind !== "control" || !ends.includes(next.operator)) {
        this.expectSeparator(next);
      }
    }
  }

  /** The redirections after a compound command; nothing else may follow it. */
  private parseTail(start: number, end: number): CompoundBase {
    const redirections: Redirection[] = [];
    let last = end;
    for (;;) {
      const token = this.peek();
      if (token?.kind === "word" || token?.kind === "arithmetic" || this.isToken(token, "(")) {
        if (token?.kind === "word" && MISPLACED_RESERVED_WORDS.has(token.raw)) {
          // `{ …; } }`: bash still sees the reserved word here, so the outer command ends.
          break;
        }
        if (token !== undefined) {
          this.failNear(token);
        }
      }
      if (token?.kind !== "redirection") {
        break;
      }
      const redirection = this.parseRedirection(token);
      redirections.push(redirection);
      last = redirection.end;
    }
    return { redirections, start, end: last };
  }

  private parseIf(token: WordToken): IfCommand {
    const { start } = token;
    const branches: { condition: Script; body: Script }[] = [];
    let otherwise: Script | undefined;
    let ending: Token = token;
    while (this.isToken(ending, "if") || this.isToken(ending, "elif")) {
      this.position += 1;
      const condition = this.parseBody(["then"], start);
      this.position += 1;
      branches.push({ condition, body: this.parseBody(["elif", "else", "fi"], start) });
      ending = this.peek() ?? ending;
    }
    if (this.isToken(ending, "else")) {
      this.position += 1;
      otherwise = this.parseBody(["fi"], start);
    }
    const { end } = this.expect("fi", start);
    return { kind: "if", branches, otherwise, ...this.parseTail(start, end) };
  }

  private parseWhile(token: WordToken, kind: "while" | "until"): WhileCommand {
    this.position += 1;
    const condition = this.parseBody(["do"], token.start);
    const { body, end } = this.parseDoGroup(token.start);
    return { kind, condition, body, ...this.parseTail(token.start, end) };
  }

  /** Reads `do …; done`. */
  private parseDoGroup(start: number): { readonly body: Script; readonly end: number } {
    this.expect("do", start);
    const body = this.parseBody(["done"], start);
    return { body, end: this.expect("done", start).end };
  }

  private parseFor(token: WordToken): ForCommand | ArithmeticForCommand {
    const { start } = token;
    this.position += 1;
    const variable = this.peek();
    if (variable === undefined) {
      this.fail({ kind: "syntax", near: "newline", start: this.input.length });
    }
    this.position += 1;
    if (variable.kind === "arithmetic") {
      return this.parseArithmeticFor(variable, start);
    }
    if (variable.kind !== "word") {
      this.failNear(variable);
    }
    const beforeNewlines = this.position;
    this.skipNewlines();
    let words: Word[] | undefined;
    if (this.isToken(this.peek(), "in")) {
      this.position += 1;
      words = [];
      for (let next = this.peek(); next?.kind === "word"; next = this.peek()) {
        words.push(toWord(next));
        this.position += 1;
      }
      const separator = this.peek();
      if (separator === undefined) {
        this.failUnfinished(start);
      }
      this.expectSeparator(separator);
    } else if (beforeNewlines === this.position && this.isToken(this.peek(), ";")) {
      this.position += 1;
      this.skipNewlines();
    }
    const { body, end } = this.parseDoGroup(start);
    return { kind: "for", name: variable.raw, words, body, ...this.parseTail(start, end) };
  }

  private parseArithmeticFor(token: ArithmeticToken, start: number): ArithmeticForCommand {
    const expressions = token.source.split(";");
    if (expressions.length !== 3) {
      this.fail({ kind: "syntax", near: "newline", start: token.start });
    }
    const [init, condition, update] = expressions.map((text) =>
      text.trim() === "" ? undefined : this.toExpression(text, token.sourceStart),
    );
    if (this.isToken(this.peek(), ";")) {
      this.position += 1;
    }
    this.skipNewlines();
    const { body, end } = this.parseDoGroup(start);
    const tail = this.parseTail(start, end);
    return { kind: "arithmetic-for", init, condition, update, body, ...tail };
  }

  private parseCase(token: WordToken): CaseCommand {
    const { start } = token;
    this.position += 1;
    const word = this.peek();
    if (word === undefined) {
      this.fail({ kind: "syntax", near: "newline", start: this.input.length });
    }
    if (word.kind !== "word") {
      this.failNear(word);
    }
    this.position += 1;
    this.skipNewlines();
    this.expect("in", start);
    const clauses: CaseClause[] = [];
    this.skipNewlines();
    while (!this.isToken(this.peek(), "esac")) {
      clauses.push(this.parseCaseClause(start));
      this.skipNewlines();
    }
    const { end } = this.expect("esac", start);
    return { kind: "case", word: toWord(word), clauses, ...this.parseTail(start, end) };
  }

  private parseCaseClause(start: number): CaseClause {
    if (this.isToken(this.peek(), "(")) {
      this.position += 1;
    }
    const patterns: Word[] = [];
    do {
      if (patterns.length > 0) {
        this.position += 1;
      }
      const pattern = this.peek();
      if (pattern === undefined) {
        this.failUnfinished(start);
      }
      if (pattern.kind !== "word") {
        this.failNear(pattern);
      }
      patterns.push(toWord(pattern));
      this.position += 1;
    } while (this.isToken(this.peek(), "|"));
    this.expect(")", start);
    const body = this.parseBody([";;", ";&", ";;&", "esac"], start, true);
    const token = this.peek();
    if (token?.kind !== "control") {
      return { patterns, body, terminator: ";;" };
    }
    this.position += 1;
    const { operator } = token;
    return {
      patterns,
      body,
      terminator: operator === ";&" || operator === ";;&" ? operator : ";;",
    };
  }

  private parseGroup(token: Token, kind: "group" | "subshell", closing: string): GroupCommand {
    this.position += 1;
    const body = this.parseBody([closing], token.start);
    const { end } = this.expect(closing, token.start);
    return { kind, body, ...this.parseTail(token.start, end) };
  }

  private parseArithmeticCommand(token: ArithmeticToken): ArithmeticCommand {
    this.position += 1;
    const expression = this.toExpression(token.source, token.sourceStart);
    return { kind: "arithmetic", expression, ...this.parseTail(token.start, token.end) };
  }

  private toExpression(raw: string, start: number): Expression {
    const lexed = lexExpression(raw);
    if (!lexed.ok) {
      this.fail({ ...lexed.error, start: start + lexed.error.start });
    }
    this.checkSubstitutions(lexed.parts);
    return { raw, parts: lexed.parts };
  }

  /** `function NAME [()] COMMAND`. */
  private parseFunctionKeyword(token: WordToken): FunctionDefinition {
    this.position += 1;
    const name = this.peek();
    if (name === undefined) {
      this.fail({ kind: "syntax", near: "newline", start: this.input.length });
    }
    if (name.kind !== "word") {
      this.failNear(name);
    }
    this.position += 1;
    if (this.isToken(this.peek(), "(")) {
      this.position += 1;
      this.expect(")", token.start);
    }
    return this.parseFunctionBody(name.raw, token.start);
  }

  private parseFunctionBody(name: string, start: number): FunctionDefinition {
    this.skipNewlines();
    const token = this.peek();
    if (token === undefined) {
      this.failUnfinished(start);
    }
    const isCompound =
      token.kind === "arithmetic" ||
      this.isToken(token, "(") ||
      (token.kind === "word" && COMPOUND_STARTERS.has(token.raw));
    const body = isCompound ? this.parseCommand(token, false) : undefined;
    if (body === undefined || body.kind === "simple" || body.kind === "function") {
      this.failNear(token);
    }
    return { kind: "function", name, body, start, end: body.end };
  }

  private parseSimpleCommand(start: number): SimpleCommand | FunctionDefinition {
    const command: OpenCommand = { start, assignments: [], words: [], redirections: [] };
    let end = start;
    for (;;) {
      let token = this.peek();
      if (token?.kind === "word" && this.mayBeAlias(token, command)) {
        this.expandAliases();
        token = this.peek();
      }
      if (token === undefined || token.kind === "newline") {
        break;
      }
      if (token.kind === "arithmetic") {
        this.failNear(token);
      }
      if (token.kind === "control") {
        if (token.operator === "(") {
          return this.parseFunctionParentheses(command, token);
        }
        break;
      }
      if (token.kind === "redirection") {
        const redirection = this.parseRedirection(token);
        command.redirections.push(redirection);
        end = redirection.end;
      } else {
        this.position += 1;
        this.addWord(command, token);
        end = token.end;
      }
    }
    return {
      kind: "simple",
      assignments: command.assignments,
      words: command.words,
      redirections: command.redirections,
      start,
      end,
    };
  }

  /** Whether bash looks for an alias of `token`: a command name, or a word after certain aliases. */
  private mayBeAlias(token: WordToken, command: OpenCommand): boolean {
    return (
      this.aliasCandidates.delete(token) ||
      (command.words.length === 0 && assignmentShape(token) === undefined)
    );
  }

  /** Adds a word as an assignment while no command name was read, otherwise as an argument. */
  private addWord(command: OpenCommand, token: WordToken): void {
    this.checkSubstitutions(token.parts);
    if (command.words.length > 0) {
      command.words.push(toArgumentWord(token));
      return;
    }
    const shape = assignmentShape(token);
    if (shape === undefined) {
      this.checkArrayElementAssignment(token);
      command.words.push(toWord(token));
      return;
    }
    const next = this.peek();
    if (
      shape.value.length === 0 &&
      next?.kind === "control" &&
      next.operator === "(" &&
      next.start === token.end
    ) {
      this.fail({ kind: "unsupported", feature: "array", start: token.start });
    }
    command.assignments.push({
      name: shape.name,
      append: shape.append,
      value: withTildePrefixes("", shape.value),
      start: token.start,
      end: token.end,
      raw: token.raw,
    });
  }

  /** Reports the first error in the commands of the substitutions in `parts`. */
  private checkSubstitutions(parts: readonly WordPart[]): void {
    for (const part of parts) {
      if (part.kind === "arithmetic") {
        this.checkSubstitutions(part.expression);
      } else if (part.kind === "parameter" && part.operation !== undefined) {
        this.checkSubstitutions(operandsOf(part.operation));
      } else if (part.kind === "command") {
        const parsed = parse(part.source, this.options);
        if (!parsed.ok) {
          this.failInSubstitution(parsed.error, part.start);
        }
      }
    }
  }

  /** In a finished `$(…)` nothing can follow any more, so bash finds the `)` instead. */
  private failInSubstitution(error: ParseError, start: number): never {
    this.fail(
      error.kind === "incomplete"
        ? { kind: "syntax", near: ")", start: start + error.start }
        : { ...error, start: start + error.start },
    );
  }

  /** Bash assigns `name[subscript]=value` (or `+=`) to an array element before the command name. */
  private checkArrayElementAssignment(token: WordToken): void {
    const [first] = token.parts;
    if (
      first?.kind === "text" &&
      !first.quoted &&
      ARRAY_ELEMENT_START.test(first.text) &&
      (token.raw.includes("]=") || token.raw.includes("]+="))
    ) {
      this.fail({ kind: "unsupported", feature: "array", start: token.start });
    }
  }

  /** `(` inside a command: `name ()` defines a function, anything else is an error. */
  private parseFunctionParentheses(command: OpenCommand, token: Token): FunctionDefinition {
    const [name, ...more] = command.words;
    const last = more.at(-1);
    if (
      name !== undefined &&
      DECLARATION_BUILTINS.has(name.raw) &&
      last?.end === token.start &&
      EMPTY_ASSIGNMENT.test(last.raw)
    ) {
      this.fail({ kind: "unsupported", feature: "array", start: last.start });
    }
    if (
      name === undefined ||
      more.length > 0 ||
      command.assignments.length > 0 ||
      command.redirections.length > 0
    ) {
      this.failNear(token);
    }
    this.position += 1;
    this.expect(")", command.start);
    return this.parseFunctionBody(name.raw, command.start);
  }

  private parseRedirection(token: RedirectionToken): Redirection {
    const support = redirectionSupport(token.operator);
    if (!support.supported) {
      this.fail({ kind: "unsupported", feature: support.feature, start: token.start });
    }
    this.position += 1;
    const target = this.peek();
    if (target === undefined) {
      this.fail({ kind: "syntax", near: "newline", start: this.input.length });
    }
    if (target.kind !== "word") {
      this.failNear(target);
    }
    this.position += 1;
    const parts = target.hereDocument;
    this.checkSubstitutions(parts ?? target.parts);
    return {
      operator: support.operator,
      fd: token.fd,
      target: parts === undefined ? toArgumentWord(target) : toWord(target, parts),
      start: token.start,
      end: target.end,
    };
  }
}

/** A command without words, assignments and redirections, which an empty alias leaves. */
const EMPTY_COMMAND = { kind: "simple", assignments: [], words: [], redirections: [] } as const;

/** `command |&` is `command 2>&1 |`: the redirection comes after the others of the command. */
function withStandardErrorPiped(command: Command, start: number, end: number): Command {
  if (command.kind === "function") {
    return command;
  }
  const raw = "1";
  const target: Word = { parts: [{ kind: "text", text: raw, quoted: false }], start, end, raw };
  const redirection: Redirection = { operator: ">&", fd: "2", target, start, end };
  return { ...command, redirections: [...command.redirections, redirection] };
}

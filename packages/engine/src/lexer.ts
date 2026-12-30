// Lexer of the shell (ADR 0007, ADR 0044): turns one input text into tokens like bash. Words
// keep their parts with the information whether each part was quoted, because the interpreter
// may only expand tildes and globs and split words where the input was not quoted. The lexer
// knows every bash operator, so that words end exactly where bash ends them; the parser decides
// which of them the game supports. Features the game does not simulate yet stop the lexer with
// an "unsupported" error instead of being read wrongly.

import { decodeAnsiC } from "./ansi-c";
import { type OperandStyle, parameterAt, readOperation } from "./parameter-syntax";

/** Operators that end or connect commands, and the parentheses of subshells. */
export type ControlOperator =
  "&&" | "||" | ";;&" | ";;" | ";&" | "|&" | "&" | ";" | "|" | "(" | ")";

/** Operators that redirect input or output. */
export type RedirectionOperator =
  "<<<" | "<<-" | "<<" | "<>" | "<&" | "<" | "&>>" | "&>" | ">>" | ">&" | ">|" | ">";

/** Text of a word. `quoted` is true for text from single or double quotes or after a backslash. */
export interface TextPart {
  readonly kind: "text";
  readonly text: string;
  readonly quoted: boolean;
}

/**
 * A parameter: `$name`, `${name}`, a positional parameter (`$1`, `${10}`) or a special parameter
 * (`$?`, `$$`, `$!`, `$#`, `$@`, `$*`, `$-`, `$0`). `quoted` is true inside double quotes.
 */
export interface ParameterPart {
  readonly kind: "parameter";
  readonly name: string;
  readonly quoted: boolean;
  /** What `${name…}` does with the value; without it, the value stays as it is. */
  readonly operation?: ParameterOperation;
}

/** The operators of `${…}` with their operands (ADR 0191). `source` is the whole `${…}`. */
export type ParameterOperation = { readonly source: string } &
  /** `${#name}`: the number of characters. */
  (
    | { readonly kind: "length" }
    /** `${!name}`: the value of the parameter that `name` names. */
    | { readonly kind: "indirect" }
    /**
     * `${name:-word}`, `:=`, `:?` and `:+`: what happens if the parameter is unset or, with the colon,
     * empty; `alternative` (`+`) applies if it is not.
     */
    | {
        readonly kind: "default" | "assign" | "error" | "alternative";
        readonly checksEmpty: boolean;
        readonly word: readonly WordPart[];
      }
    /** `${name#pattern}`, `##`, `%` and `%%`. */
    | {
        readonly kind: "remove";
        readonly side: "start" | "end";
        readonly longest: boolean;
        readonly pattern: readonly WordPart[];
      }
    /** `${name/pattern/replacement}`, `//`, `/#` and `/%`. */
    | {
        readonly kind: "replace";
        readonly scope: "first" | "all" | "start" | "end";
        readonly pattern: readonly WordPart[];
        readonly replacement: readonly WordPart[];
      }
    /** `${name:offset:length}`, both arithmetic expressions. */
    | {
        readonly kind: "substring";
        readonly offset: readonly WordPart[];
        readonly length: readonly WordPart[] | undefined;
        /** The length as written, for bash's error message. */
        readonly lengthSource: string;
      }
    /** `${name^pattern}`, `^^`, `,` and `,,`. */
    | {
        readonly kind: "case";
        readonly to: "upper" | "lower";
        readonly all: boolean;
        readonly pattern: readonly WordPart[];
      }
    /** Anything else, a "bad substitution". */
    | { readonly kind: "bad" }
  );

/**
 * A tilde prefix at the start of a word: `~` (empty `user`), `~name`, `~+` or `~-`. It ends before
 * the first slash. The interpreter expands it; an unknown user name stays literal text.
 */
export interface TildePart {
  readonly kind: "tilde";
  readonly user: string;
}

/**
 * A command substitution, `$(…)` or `` `…` `` (ADR 0187). `source` is the text of the commands,
 * which the parser checks and the interpreter runs; `start` is its offset in the input.
 */
export interface CommandPart {
  readonly kind: "command";
  readonly source: string;
  readonly start: number;
  readonly quoted: boolean;
}

/** An arithmetic expansion `$((…))` with the parts of its expression (ADR 0187). */
export interface ArithmeticPart {
  readonly kind: "arithmetic";
  readonly expression: readonly WordPart[];
  readonly quoted: boolean;
}

/** One part of a word. Adjacent text parts with the same `quoted` value are merged. */
export type WordPart = TextPart | ParameterPart | TildePart | CommandPart | ArithmeticPart;

/** Where a token was found: offsets into the input, `end` exclusive, and the source text. */
interface TokenSource {
  readonly start: number;
  readonly end: number;
  readonly raw: string;
}

/** A word with its parts. Quotes, backslashes and line continuations are removed from the parts. */
export interface WordToken extends TokenSource {
  readonly kind: "word";
  readonly parts: readonly WordPart[];
  /** The lines of the here-document whose delimiter this word is, after `<<` or `<<-`. */
  readonly hereDocument?: readonly WordPart[];
}

/** A control operator such as `|`, `&&` or `;`. */
export interface ControlToken extends TokenSource {
  readonly kind: "control";
  readonly operator: ControlOperator;
}

/**
 * A redirection operator. `fd` holds the digits directly before a `<` or `>` operator (`2>`), as
 * written; the interpreter checks the range of the file descriptor.
 */
export interface RedirectionToken extends TokenSource {
  readonly kind: "redirection";
  readonly operator: RedirectionOperator;
  readonly fd: string | undefined;
}

/**
 * `((…))` at the start of a command or after `for`: `source` is the text between the parentheses,
 * whose start is at the offset `sourceStart`.
 */
export interface ArithmeticToken extends TokenSource {
  readonly kind: "arithmetic";
  readonly source: string;
  readonly sourceStart: number;
}

/** An unquoted line break; it ends a command like `;`. */
export interface NewlineToken extends TokenSource {
  readonly kind: "newline";
}

/** One token of the input. */
export type Token = WordToken | ControlToken | RedirectionToken | ArithmeticToken | NewlineToken;

/**
 * What the input still needs: a closing quote, the `}` of `${`, the `)` of `$(`, the second
 * backquote, the last line of a here-document, or another line after a backslash at the very end.
 * An interactive shell asks for the next line; at the end of a script bash reports "unexpected EOF
 * while looking for matching …".
 */
export type MissingInput =
  | "single-quote"
  | "double-quote"
  | "closing-brace"
  | "closing-parenthesis"
  | "backquote"
  | "here-document"
  | "next-line";

/** Bash features that the game does not simulate yet. The UI explains them with a game notice. */
export type UnsupportedFeature =
  | "arithmetic-expansion"
  | "parameter-expansion"
  | "process-substitution"
  | "ansi-c-quoting"
  | "history-expansion";

/** Why the input could not be split into tokens. `start` is the offset where the problem begins. */
export type LexError =
  | {
      readonly kind: "incomplete";
      readonly missing: MissingInput;
      readonly start: number;
      /** The missing last line of a here-document and the offset of the line break before its first. */
      readonly hereDocument?: { readonly delimiter: string; readonly lineBreak: number };
    }
  | { readonly kind: "unsupported"; readonly feature: UnsupportedFeature; readonly start: number };

/** The result of `lex`: all tokens of the input, or the first error. */
export type LexResult =
  | { readonly ok: true; readonly tokens: readonly Token[] }
  | { readonly ok: false; readonly error: LexError };

type Operator =
  | { readonly kind: "control"; readonly operator: ControlOperator }
  | { readonly kind: "redirection"; readonly operator: RedirectionOperator };

/** Every operator of bash, longest first, so that the first match is the longest. */
const OPERATORS: readonly Operator[] = [
  { kind: "control", operator: ";;&" },
  { kind: "redirection", operator: "<<<" },
  { kind: "redirection", operator: "<<-" },
  { kind: "redirection", operator: "&>>" },
  { kind: "control", operator: "&&" },
  { kind: "control", operator: "||" },
  { kind: "control", operator: ";;" },
  { kind: "control", operator: ";&" },
  { kind: "control", operator: "|&" },
  { kind: "redirection", operator: "<<" },
  { kind: "redirection", operator: "<>" },
  { kind: "redirection", operator: "<&" },
  { kind: "redirection", operator: "&>" },
  { kind: "redirection", operator: ">>" },
  { kind: "redirection", operator: ">&" },
  { kind: "redirection", operator: ">|" },
  { kind: "control", operator: "&" },
  { kind: "control", operator: ";" },
  { kind: "control", operator: "|" },
  { kind: "control", operator: "(" },
  { kind: "control", operator: ")" },
  { kind: "redirection", operator: "<" },
  { kind: "redirection", operator: ">" },
];

/** Characters that start an operator and end a word. */
const OPERATOR_START = new Set(["|", "&", ";", "(", ")", "<", ">"]);

/** Special parameters that consist of one character after `$`. */
const SPECIAL_PARAMETERS = new Set(["?", "$", "!", "#", "@", "*", "-"]);

/** Characters after `!` that keep bash from starting a history expansion. */
const HISTORY_SAFE_FOLLOWERS = new Set(["", " ", "\t", "\n", "=", "("]);

/** Characters that cannot be part of a tilde prefix that bash expands. */
const TILDE_PREFIX_STOPPERS = new Set(["'", '"', "\\", "$", "`", "!"]);

/** Characters after a parameter that start an operator in `${…}` the game does not simulate. */
const UNSUPPORTED_OPERATORS = new Set(["[", "@"]);

const NAME_START = /^[A-Za-z_]$/;
const NAME_CHARACTER = /^[A-Za-z0-9_]$/;
const DIGITS = /^[0-9]+$/;

/** Reserved words after which a command starts, so that `((` begins an arithmetic command. */
const COMMAND_STARTERS = new Set("if then elif else while until do { ! time for".split(" "));

/** How the lexer reads its input. */
export interface LexOptions {
  /** Whether `!` starts a history expansion, as in an interactive shell; true by default. */
  readonly historyExpansion?: boolean;
}

/** Carries a lex error from deep inside the lexer to `lex`, which returns it as a value. */
class LexFailure extends Error {
  constructor(readonly error: LexError) {
    super(`lex error: ${error.kind}`);
  }
}

/** The word that is being read: where it started and its parts so far. */
interface OpenWord {
  readonly start: number;
  readonly parts: WordPart[];
}

/**
 * Splits `input` into tokens like bash:
 *
 * - blanks (space, tab) separate words; an unquoted line break becomes a `newline` token;
 * - `#` at the start of a word starts a comment up to the end of the line;
 * - single quotes keep everything literally; double quotes keep everything except `$` and the
 *   backslash before `$`, `` ` ``, `"`, `\` and a line break;
 * - an unquoted backslash quotes the next character; a backslash before a line break removes
 *   both (line continuation);
 * - `$name`, `${name}`, positional and special parameters become parameter parts, also with an
 *   operator such as `${name:-word}`; `$'…'` with its escapes becomes text, and `$"…"` is `"…"`;
 * - an unquoted `~` at the start of a word becomes a tilde part (up to the first slash) if the
 *   prefix contains no quotes or expansions;
 * - the longest bash operator wins (`>>` before `>`); digits directly before `<` or `>` become
 *   the file descriptor of the redirection.
 *
 * - `$(…)` and `` `…` `` become command parts with their text, `$((…))` arithmetic parts, and `((…))`
 *   where a command may start becomes one token (ADR 0187);
 * - the word after `<<` or `<<-` gets the lines of its here-document, which start after the next
 *   line break.
 *
 * Unterminated quotes, substitutions and here-documents, an unterminated `${` and a backslash at
 * the end of the input give an "incomplete" error. Arrays and transformations (`${a[0]}`, `${x@Q}`),
 * `$[…]`, process substitution, history expansion (`!!`) and bytes in `$'…'` that are no UTF-8 text
 * give an "unsupported" error. Tildes after `=` in assignments are found by the parser.
 */
export function lex(input: string, options: LexOptions = {}): LexResult {
  return attempt(() => new Lexer(input, options).run());
}

/** The result of `lexExpression`: the parts, or the first error. */
export type ExpressionResult =
  | { readonly ok: true; readonly parts: readonly WordPart[] }
  | { readonly ok: false; readonly error: LexError };

/**
 * Reads the text of an arithmetic expression, whose parameters and substitutions expand as inside
 * double quotes while quotes stay ordinary characters.
 */
export function lexExpression(text: string): ExpressionResult {
  const result = attempt(() => new Lexer(text, { historyExpansion: false }).readText());
  return result.ok ? { ok: true, parts: result.tokens } : result;
}

function attempt<T>(
  read: () => T,
): { readonly ok: true; readonly tokens: T } | { readonly ok: false; readonly error: LexError } {
  try {
    return { ok: true, tokens: read() };
  } catch (failure) {
    if (failure instanceof LexFailure) {
      return { ok: false, error: failure.error };
    }
    throw failure;
  }
}

/** A here-document whose lines follow after the next line break. */
interface PendingHereDocument {
  /** The index of its delimiter's word in the tokens. */
  readonly token: number;
  readonly delimiter: string;
  /** Whether part of the delimiter was quoted, so that nothing in the lines expands. */
  readonly literal: boolean;
  /** `<<-`: tabs at the start of the lines and of the delimiter are removed. */
  readonly stripsTabs: boolean;
  readonly start: number;
}

class Lexer {
  private readonly tokens: Token[] = [];
  private position = 0;
  private readonly historyExpansion: boolean;
  /** The here-documents of the current line, in order. */
  private hereDocuments: PendingHereDocument[] = [];
  /** Open `(` and `case` commands; in a substitution they tell which `)` ends it. */
  private openParentheses = 0;
  private openCases = 0;
  private word: OpenWord | undefined;
  /** How many non-empty parts were appended so far; tells whether `""` had any content. */
  private contentCount = 0;

  constructor(
    private readonly input: string,
    private readonly options: LexOptions,
    start = 0,
  ) {
    this.position = start;
    this.historyExpansion = options.historyExpansion ?? true;
  }

  run(): readonly Token[] {
    while (this.position < this.input.length) {
      this.step();
    }
    this.finishWord();
    this.requireHereDocuments();
    return this.tokens;
  }

  /** Reads up to the `)` that ends a substitution and returns its offset, if there is one. */
  findSubstitutionEnd(): number | undefined {
    while (this.position < this.input.length) {
      if (this.char() === ")") {
        this.finishWord();
        if (this.openParentheses === 0 && this.openCases === 0) {
          return this.position;
        }
      }
      this.step();
    }
    this.finishWord();
    return undefined;
  }

  /** Reads the whole input as text in which parameters and substitutions expand. */
  readText(): readonly WordPart[] {
    this.openWord();
    while (this.position < this.input.length) {
      const c = this.char();
      if (c === "\\") {
        this.readBackslashInText();
      } else if (c === "$") {
        this.readDollar(true);
      } else if (c === "`") {
        this.readBackquoted(true);
      } else {
        this.appendText(c, true);
        this.position += 1;
      }
    }
    return this.openWord().parts.map((part) => withBadSource(part, true, this.input));
  }

  /** A backslash in a here-document or an expression quotes only `$`, `` ` `` and itself. */
  private readBackslashInText(): void {
    const next = this.char(1);
    if (next === "$" || next === "`" || next === "\\") {
      this.appendText(next, true);
    } else if (next !== "\n") {
      this.appendText(`\\${next}`, true);
    }
    this.position += 2;
  }

  private requireHereDocuments(): void {
    const [first] = this.hereDocuments;
    if (first !== undefined) {
      this.failHereDocument(first);
    }
  }

  private failHereDocument(
    { start, delimiter }: PendingHereDocument,
    lineBreak = this.input.length,
  ): never {
    const hereDocument = { delimiter, lineBreak };
    this.fail({ kind: "incomplete", missing: "here-document", start, hereDocument });
  }

  private char(offset = 0): string {
    return this.input.charAt(this.position + offset);
  }

  private step(): void {
    const c = this.char();
    if (c === " " || c === "\t") {
      this.finishWord();
      this.position += 1;
    } else if (c === "\n") {
      this.finishWord();
      this.pushNewline();
      this.readHereDocuments();
    } else if (c === "#" && this.word === undefined) {
      this.skipComment();
    } else if (OPERATOR_START.has(c)) {
      this.readOperator();
    } else if (c === "\\") {
      this.readBackslash();
    } else if (c === "'") {
      this.readSingleQuoted();
    } else if (c === '"') {
      this.readDoubleQuoted();
    } else if (c === "$") {
      this.readDollar(false);
    } else if (c === "`") {
      this.readBackquoted(false);
    } else if (c === "!") {
      this.readExclamationMark(false);
    } else if (c === "~" && this.word === undefined) {
      this.readTilde();
    } else {
      this.appendText(c, false);
      this.position += 1;
    }
  }

  private fail(error: LexError): never {
    throw new LexFailure(error);
  }

  private openWord(): OpenWord {
    this.word ??= { start: this.position, parts: [] };
    return this.word;
  }

  private appendText(text: string, quoted: boolean): void {
    if (text !== "") {
      this.contentCount += 1;
    }
    const parts = this.openWord().parts;
    const last = parts.at(-1);
    if (last?.kind === "text" && last.quoted === quoted) {
      parts[parts.length - 1] = { kind: "text", text: last.text + text, quoted };
    } else {
      parts.push({ kind: "text", text, quoted });
    }
  }

  private finishWord(): void {
    const word = this.word;
    if (word === undefined) {
      return;
    }
    this.word = undefined;
    const raw = this.input.slice(word.start, this.position);
    this.countCase(raw);
    const before = this.tokens.at(-1);
    if (before?.kind === "redirection" && (before.operator === "<<" || before.operator === "<<-")) {
      this.hereDocuments.push({
        token: this.tokens.length,
        delimiter: word.parts.map(delimiterText).join(""),
        literal: /["'\\]/u.test(raw),
        stripsTabs: before.operator === "<<-",
        start: before.start,
      });
    }
    this.tokens.push({
      kind: "word",
      parts: word.parts.map((part) => withBadSource(part, false, raw)),
      start: word.start,
      end: this.position,
      raw,
    });
  }

  /** Whether a command starts after the last token. */
  private atCommandStart(): boolean {
    const last = this.tokens.at(-1);
    switch (last?.kind) {
      case undefined:
      case "newline":
        return true;
      case "control":
        return true;
      case "word":
        return COMMAND_STARTERS.has(last.raw);
      case "redirection":
      case "arithmetic":
        return false;
    }
  }

  /** Counts the `case` commands, whose patterns end with a `)` that nothing opened. */
  private countCase(raw: string): void {
    if (raw === "case" && this.atCommandStart()) {
      this.openCases += 1;
    } else if (raw === "esac" && this.openCases > 0 && this.atCommandStart()) {
      this.openCases -= 1;
    }
  }

  /** Reads the lines of the here-documents that the line before this one announced. */
  private readHereDocuments(): void {
    const pending = this.hereDocuments;
    this.hereDocuments = [];
    for (const [index, document] of pending.entries()) {
      if (index > 0 && this.char() === "\n") {
        // The line break after the delimiter of the here-document before this one.
        this.position += 1;
      }
      const lineBreak = this.position - 1;
      const lines: string[] = [];
      for (;;) {
        if (this.position >= this.input.length) {
          this.failHereDocument(document, lineBreak);
        }
        const lineEnd = this.input.indexOf("\n", this.position);
        const end = lineEnd === -1 ? this.input.length : lineEnd;
        const line = this.input.slice(this.position, end);
        const text = document.stripsTabs ? line.replace(/^\t+/u, "") : line;
        if (text === document.delimiter) {
          // The line break after the delimiter is left for the next token.
          this.position = end;
          break;
        }
        this.position = lineEnd === -1 ? end : end + 1;
        lines.push(`${text}\n`);
      }
      const word = this.tokens[document.token];
      if (word?.kind === "word") {
        const hereDocument = this.hereDocumentParts(lines.join(""), document.literal);
        this.tokens[document.token] = { ...word, hereDocument };
      }
    }
  }

  private hereDocumentParts(text: string, literal: boolean): readonly WordPart[] {
    return literal
      ? [{ kind: "text", text, quoted: true }]
      : new Lexer(text, { historyExpansion: false }).readText();
  }

  private pushNewline(): void {
    const start = this.position;
    this.position += 1;
    this.tokens.push({ kind: "newline", start, end: this.position, raw: "\n" });
  }

  private skipComment(): void {
    const lineEnd = this.input.indexOf("\n", this.position);
    this.position = lineEnd === -1 ? this.input.length : lineEnd;
  }

  private readOperator(): void {
    const start = this.position;
    const match = OPERATORS.find(({ operator }) => this.input.startsWith(operator, start));
    if (match === undefined) {
      throw new Error(`no operator starts at offset ${String(start)}`);
    }
    const end = start + match.operator.length;
    if (match.operator === "(") {
      this.finishWord();
      if (this.readArithmeticCommand()) {
        return;
      }
      this.openParentheses += 1;
    } else if (match.operator === ")" && this.openParentheses > 0) {
      this.openParentheses -= 1;
    }
    if ((match.operator === "<" || match.operator === ">") && this.input.charAt(end) === "(") {
      this.fail({ kind: "unsupported", feature: "process-substitution", start });
    }
    if (match.kind === "control") {
      this.finishWord();
      this.position = end;
      this.tokens.push({
        kind: "control",
        operator: match.operator,
        start,
        end,
        raw: match.operator,
      });
      return;
    }
    const fd = this.takeFileDescriptor(match.operator);
    const tokenStart = fd === undefined ? start : start - fd.length;
    this.finishWord();
    this.position = end;
    this.tokens.push({
      kind: "redirection",
      operator: match.operator,
      fd,
      start: tokenStart,
      end,
      raw: this.input.slice(tokenStart, end),
    });
  }

  /** Takes the open word as the file descriptor of `operator` if it is only unquoted digits. */
  private takeFileDescriptor(operator: RedirectionOperator): string | undefined {
    const word = this.word;
    if (word === undefined || operator.startsWith("&")) {
      return undefined;
    }
    const raw = this.input.slice(word.start, this.position);
    if (!DIGITS.test(raw)) {
      return undefined;
    }
    this.word = undefined;
    return raw;
  }

  private readBackslash(): void {
    const next = this.char(1);
    if (next === "") {
      this.fail({ kind: "incomplete", missing: "next-line", start: this.position });
    }
    if (next !== "\n") {
      this.appendText(next, true);
    }
    this.position += 2;
  }

  private readSingleQuoted(): void {
    const start = this.position;
    const close = this.input.indexOf("'", start + 1);
    if (close === -1) {
      this.fail({ kind: "incomplete", missing: "single-quote", start });
    }
    this.appendText(this.input.slice(start + 1, close), true);
    this.position = close + 1;
  }

  private readDoubleQuoted(): void {
    const start = this.position;
    const contentBefore = this.contentCount;
    const { parts } = this.openWord();
    const partsBefore = parts.length;
    this.position += 1;
    for (;;) {
      const c = this.char();
      if (c === "") {
        this.fail({ kind: "incomplete", missing: "double-quote", start });
      } else if (c === '"') {
        if (this.contentCount === contentBefore) {
          // `""` is an empty argument, so the word needs a part even without content.
          this.appendText("", true);
        }
        const content = this.input.slice(start + 1, this.position);
        parts.push(...parts.splice(partsBefore).map((part) => withBadSource(part, true, content)));
        this.position += 1;
        return;
      } else if (c === "\\") {
        this.readBackslashInDoubleQuotes(start);
      } else if (c === "$") {
        this.readDollar(true);
      } else if (c === "`") {
        this.readBackquoted(true);
      } else if (c === "!") {
        this.readExclamationMark(true);
      } else {
        this.appendText(c, true);
        this.position += 1;
      }
    }
  }

  private readBackslashInDoubleQuotes(quoteStart: number): void {
    const next = this.char(1);
    if (next === "") {
      this.fail({ kind: "incomplete", missing: "double-quote", start: quoteStart });
    }
    if (next === "$" || next === "`" || next === '"' || next === "\\") {
      this.appendText(next, true);
    } else if (next !== "\n") {
      // Bash keeps the backslash before other characters, also before "!", where it stops the
      // history expansion.
      this.appendText(`\\${next}`, true);
    }
    this.position += 2;
  }

  private readDollar(quoted: boolean): void {
    const start = this.position;
    const next = this.char(1);
    if (next === "(") {
      if (this.char(2) !== "(" || !this.readArithmeticExpansion(quoted)) {
        this.readCommandSubstitution(quoted);
      }
    } else if (next === "[") {
      this.fail({ kind: "unsupported", feature: "arithmetic-expansion", start });
    } else if (next === "{") {
      this.readBracedParameter(quoted);
    } else if (NAME_START.test(next)) {
      let end = start + 2;
      while (NAME_CHARACTER.test(this.input.charAt(end))) {
        end += 1;
      }
      this.appendParameter(this.input.slice(start + 1, end), quoted, end);
    } else if (DIGITS.test(next) || SPECIAL_PARAMETERS.has(next)) {
      this.appendParameter(next, quoted, start + 2);
    } else if (!quoted && next === "'") {
      this.readAnsiC();
    } else if (!quoted && next === '"') {
      // `$"…"` is translated text, which is the text itself in the default locale.
      this.position += 1;
      this.readDoubleQuoted();
    } else {
      this.appendText("$", quoted);
      this.position += 1;
    }
  }

  /** Reads `$(…)`: the commands up to the `)` that ends them, whatever is quoted in between. */
  private readCommandSubstitution(quoted: boolean): void {
    const start = this.position;
    const inner = new Lexer(this.input, this.options, start + 2);
    const end = inner.findSubstitutionEnd();
    if (end === undefined) {
      this.fail({ kind: "incomplete", missing: "closing-parenthesis", start });
    }
    const source = this.input.slice(start + 2, end);
    this.appendPart({ kind: "command", source, start: start + 2, quoted }, end + 1);
  }

  /** Reads `` `…` ``, in which a backslash quotes `$`, `` ` `` and `\`, and `"` in double quotes. */
  private readBackquoted(quoted: boolean): void {
    const start = this.position;
    let source = "";
    let end = start + 1;
    for (;;) {
      const c = this.input.charAt(end);
      if (c === "") {
        this.fail({ kind: "incomplete", missing: "backquote", start });
      }
      if (c === "`") {
        break;
      }
      const next = this.input.charAt(end + 1);
      if (c === "\\" && (/[$`\\]/u.test(next) || (quoted && next === '"'))) {
        source += next;
        end += 2;
      } else {
        source += c;
        end += 1;
      }
    }
    this.appendPart({ kind: "command", source, start: start + 1, quoted }, end + 1);
  }

  /** Reads `$((…))`. Returns false if it is a substitution that starts with a subshell. */
  private readArithmeticExpansion(quoted: boolean): boolean {
    const start = this.position;
    const end = this.arithmeticEnd(start + 3);
    if (end === undefined) {
      return false;
    }
    if (end === "missing") {
      this.fail({ kind: "incomplete", missing: "closing-parenthesis", start });
    }
    const text = this.input.slice(start + 3, end);
    const expression = new Lexer(text, { historyExpansion: false }).readText();
    this.appendPart({ kind: "arithmetic", expression, quoted }, end + 2);
    return true;
  }

  /** Reads `((…))` where a command may start. Returns false if it is two subshells. */
  private readArithmeticCommand(): boolean {
    const start = this.position;
    if (this.char(1) !== "(" || !this.atCommandStart()) {
      return false;
    }
    const end = this.arithmeticEnd(start + 2);
    if (end === undefined) {
      return false;
    }
    if (end === "missing") {
      this.fail({ kind: "incomplete", missing: "closing-parenthesis", start });
    }
    this.position = end + 2;
    this.tokens.push({
      kind: "arithmetic",
      source: this.input.slice(start + 2, end),
      sourceStart: start + 2,
      start,
      end: this.position,
      raw: this.input.slice(start, this.position),
    });
    return true;
  }

  /**
   * The offset of the `))` that ends the expression starting at `from`; `undefined` if its last
   * parentheses do not close together, and "missing" if they do not close at all.
   */
  private arithmeticEnd(from: number): number | "missing" | undefined {
    let depth = 0;
    for (let index = from; index < this.input.length; index += 1) {
      const c = this.input.charAt(index);
      if (c === "(") {
        depth += 1;
      } else if (c === ")") {
        if (depth === 0) {
          return this.input.charAt(index + 1) === ")" ? index : undefined;
        }
        depth -= 1;
      }
    }
    return "missing";
  }

  /** Reads `${…}`: a parameter, alone or with an operator and its operands. */
  private readBracedParameter(quoted: boolean): void {
    const start = this.position;
    if (this.readPrefixOperator(quoted)) {
      return;
    }
    const name = parameterAt(this.input, start + 2) ?? "";
    const operatorStart = start + 2 + name.length;
    const operator = this.input.charAt(operatorStart);
    if (name !== "" && operator === "}") {
      this.appendParameter(name, quoted, operatorStart + 1);
      return;
    }
    if (name !== "" && UNSUPPORTED_OPERATORS.has(operator)) {
      this.fail({ kind: "unsupported", feature: "parameter-expansion", start });
    }
    const { operation, end } =
      name === ""
        ? { operation: { kind: "bad" } as const, end: this.operand(start + 2, "}", "word").end + 1 }
        : readOperation(this.input, operatorStart, quoted, (from, stops, style) =>
            this.operand(from, stops, style),
          );
    const source = this.input.slice(start, end);
    this.appendPart({ kind: "parameter", name, quoted, operation: { ...operation, source } }, end);
  }

  /** Reads `${#name}` or `${!name}`; false if the `${…}` is something else, such as `${#}`. */
  private readPrefixOperator(quoted: boolean): boolean {
    const start = this.position;
    const prefix = this.input.charAt(start + 2);
    if (prefix !== "#" && prefix !== "!") {
      return false;
    }
    const name = parameterAt(this.input, start + 3);
    if (name === undefined) {
      return false;
    }
    const end = start + 3 + name.length;
    if (this.input.charAt(end) !== "}") {
      if (prefix === "!") {
        // `${!prefix*}` and `${!name:-word}`.
        this.fail({ kind: "unsupported", feature: "parameter-expansion", start });
      }
      return false;
    }
    const kind = prefix === "#" ? "length" : "indirect";
    const source = this.input.slice(start, end + 1);
    this.appendPart({ kind: "parameter", name, quoted, operation: { kind, source } }, end + 1);
    return true;
  }

  /** Reads an operand of the `${…}` at the current position. */
  private operand(
    from: number,
    stops: string,
    style: OperandStyle,
  ): { readonly parts: readonly WordPart[]; readonly end: number } {
    const inner = new Lexer(this.input, { historyExpansion: false }, from);
    if (!inner.readOperand(stops, style)) {
      this.fail({ kind: "incomplete", missing: "closing-brace", start: this.position });
    }
    return { parts: inner.word?.parts ?? [], end: inner.position };
  }

  /** Reads up to an unquoted character of `stops`; false if none comes. */
  private readOperand(stops: string, style: OperandStyle): boolean {
    /** Open parentheses and `?` without their `:` in an arithmetic expression. */
    let open = 0;
    /** Where the open double quotes inside of the outer ones start. */
    let quoteStart: number | undefined;
    while (this.position < this.input.length) {
      const c = this.char();
      if (style !== "word" && c === '"') {
        // These quotes change nothing in the text, but a `}` in them is an ordinary character.
        quoteStart = quoteStart === undefined ? this.position : undefined;
        this.openWord();
        this.position += 1;
        continue;
      }
      if (quoteStart !== undefined) {
        this.readQuotedOperand(c, style);
        continue;
      }
      if (style === "arithmetic" && (c === "(" || c === "?")) {
        open += 1;
      } else if (open > 0 && (c === ")" || c === ":")) {
        open -= 1;
      } else if (stops.includes(c)) {
        return true;
      }
      if (style === "word") {
        this.readOperandWord(c);
      } else {
        this.readQuotedOperand(c, style);
      }
    }
    if (quoteStart !== undefined) {
      this.fail({ kind: "incomplete", missing: "double-quote", start: quoteStart });
    }
    return false;
  }

  /** One step in an operand with quotes; blanks and operators are ordinary characters in it. */
  private readOperandWord(c: string): void {
    if (c === "\\") {
      this.readBackslash();
    } else if (c === "'") {
      this.readSingleQuoted();
    } else if (c === '"') {
      this.readDoubleQuoted();
    } else if (c === "$") {
      this.readDollar(false);
    } else if (c === "`") {
      this.readBackquoted(false);
    } else if (c === "~" && this.word === undefined) {
      this.readTilde("}");
    } else {
      this.appendText(c, false);
      this.position += 1;
    }
  }

  /** One step in the word of `"${name:-word}"` or in an arithmetic expression. */
  private readQuotedOperand(c: string, style: OperandStyle): void {
    if (c === "\\" && this.char(1) === "}") {
      this.appendText("}", true);
      this.position += 2;
    } else if (c === "\\" && style === "quoted") {
      this.readBackslashInDoubleQuotes(this.position);
    } else if (c === "\\") {
      this.readBackslashInText();
    } else if (c === "$" && this.char(1) === "'" && style === "quoted") {
      this.readAnsiC();
    } else if (c === "$") {
      this.readDollar(true);
    } else if (c === "`") {
      this.readBackquoted(true);
    } else {
      this.appendText(c, true);
      this.position += 1;
    }
  }

  /** Reads `$'…'`, in which a backslash starts an escape. */
  private readAnsiC(): void {
    const start = this.position;
    let end = start + 2;
    while (end < this.input.length && this.input.charAt(end) !== "'") {
      end += this.input.charAt(end) === "\\" ? 2 : 1;
    }
    if (end >= this.input.length) {
      this.fail({ kind: "incomplete", missing: "single-quote", start });
    }
    const text = decodeAnsiC(this.input.slice(start + 2, end));
    if (text === undefined) {
      this.fail({ kind: "unsupported", feature: "ansi-c-quoting", start });
    }
    this.appendText(text, true);
    this.position = end + 1;
  }

  private appendParameter(name: string, quoted: boolean, end: number): void {
    this.appendPart({ kind: "parameter", name, quoted }, end);
  }

  private appendPart(part: WordPart, end: number): void {
    this.contentCount += 1;
    this.openWord().parts.push(part);
    this.position = end;
  }

  /**
   * Interactive bash starts a history expansion at "!" unless a blank, a line break, "=", "(" or
   * the end of the input follows, or, inside double quotes, the closing quote.
   */
  private readExclamationMark(quoted: boolean): void {
    const next = this.char(1);
    const isSafe = HISTORY_SAFE_FOLLOWERS.has(next) || (quoted && next === '"');
    if (this.historyExpansion && !isSafe) {
      this.fail({ kind: "unsupported", feature: "history-expansion", start: this.position });
    }
    this.appendText("!", quoted);
    this.position += 1;
  }

  /** Reads `~` at the start of a word: a tilde part if the prefix is plain text, else text. */
  private readTilde(stop = ""): void {
    let end = this.position + 1;
    for (;;) {
      const c = this.input.charAt(end);
      if (c === "" || c === stop || "/ \t\n".includes(c) || OPERATOR_START.has(c)) {
        break;
      }
      if (TILDE_PREFIX_STOPPERS.has(c)) {
        this.appendText("~", false);
        this.position += 1;
        return;
      }
      end += 1;
    }
    this.openWord().parts.push({ kind: "tilde", user: this.input.slice(this.position + 1, end) });
    this.position = end;
  }
}

/** A bad substitution names the whole word or the whole text in double quotes around it. */
function withBadSource(part: WordPart, quoted: boolean, source: string): WordPart {
  return part.kind === "parameter" && part.operation?.kind === "bad" && part.quoted === quoted
    ? { ...part, operation: { kind: "bad", source } }
    : part;
}

/** The text of a part of a here-document's delimiter, in which nothing expands. */
function delimiterText(part: WordPart): string {
  switch (part.kind) {
    case "text":
      return part.text;
    case "parameter":
      return part.operation?.source ?? `$${part.name}`;
    case "tilde":
      return `~${part.user}`;
    case "command":
      return `$(${part.source})`;
    case "arithmetic":
      return `$((${part.expression.map(delimiterText).join("")}))`;
  }
}

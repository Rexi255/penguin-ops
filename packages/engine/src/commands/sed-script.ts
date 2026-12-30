// The script parser of GNU `sed` 4.9, following `sed/compile.c`. It turns the scripts of `-e`,
// `-f` or the first operand into a flat list of commands: `{` knows the index of its `}`, and
// `b`, `t` and `T` know the index of their label. The messages are sed's, with the number of the
// expression and of the byte (`-e expression #1, char 5: ...`) or the line of the script file.
// Regular expressions are translated for the game's matcher (`regex.ts`), which never takes
// exponential time.

import { type PatternSyntax, translatePattern } from "../grep-pattern";
import { compilePosixRegex, type PosixMatcher } from "../regex";
import { encodeUtf8 } from "../utf8";

/** A regular expression of the script; `matcher` is missing for `//`, the last one used. */
export interface SedRegex {
  readonly matcher: PosixMatcher | undefined;
}

export type SedAddress =
  | { readonly kind: "line"; readonly line: number }
  /** `first~step`. */
  | { readonly kind: "step"; readonly first: number; readonly step: number }
  | { readonly kind: "last" }
  | { readonly kind: "regex"; readonly regex: SedRegex }
  /** `addr1,+N` (only as the second address). */
  | { readonly kind: "offset"; readonly lines: number }
  /** `addr1,~N` (only as the second address). */
  | { readonly kind: "multiple"; readonly of: number };

/** `\U`, `\L` and `\E` change the case until the next of them, `\u` and `\l` of one character. */
export type CaseChange = "U" | "L" | "E" | "u" | "l";

export type ReplacementPart =
  | { readonly kind: "text"; readonly text: string }
  /** `\1` to `\9`, or the whole match for 0 (`&`). */
  | { readonly kind: "group"; readonly number: number }
  | { readonly kind: "case"; readonly change: CaseChange };

/** The commands without arguments. */
export type SimpleName =
  "=" | "d" | "D" | "F" | "g" | "G" | "h" | "H" | "n" | "N" | "p" | "P" | "x" | "z";

export type SedAction =
  | { readonly kind: "block"; end: number }
  /** `}`, a label or `v`: does nothing. */
  | { readonly kind: "nothing" }
  | { readonly kind: "simple"; readonly name: SimpleName }
  | { readonly kind: "text"; readonly name: "a" | "i" | "c"; text: string }
  | { readonly kind: "jump"; readonly name: "b" | "t" | "T"; readonly label: string; to: number }
  | { readonly kind: "list"; readonly width: number | undefined }
  | { readonly kind: "quit"; readonly prints: boolean; readonly status: number }
  | { readonly kind: "read"; readonly file: string; readonly line: boolean }
  | { readonly kind: "write"; readonly file: string; readonly firstLine: boolean }
  | { readonly kind: "translate"; readonly map: ReadonlyMap<string, string> }
  /** `e`, which runs a command of the shell: the game does not simulate it. */
  | { readonly kind: "execute" }
  | {
      readonly kind: "substitute";
      readonly regex: SedRegex;
      readonly replacement: readonly ReplacementPart[];
      readonly global: boolean;
      /** Which match to replace first, counted from 1. */
      readonly number: number;
      readonly print: boolean;
      readonly file: string | undefined;
      readonly execute: boolean;
    };

export interface SedCommand {
  readonly first: SedAddress | undefined;
  readonly second: SedAddress | undefined;
  /** Whether the first address is 0, so the range is active from the start (`0,/re/`). */
  readonly fromStart: boolean;
  readonly negated: boolean;
  readonly action: SedAction;
}

export interface SedProgram {
  readonly commands: readonly SedCommand[];
  /** Whether the script starts with the line `#n`, which works like `-n`. */
  readonly quiet: boolean;
}

/** An error in the script or a panic; `message` has no command name. */
export class SedError extends Error {
  constructor(
    message: string,
    readonly exitStatus: number,
  ) {
    super(message);
  }
}

/** A regular expression is too large for the game's matcher. */
export class SedTooComplex extends Error {
  constructor() {
    super("the expression is too complex for the game");
  }
}

/** sed's `EXIT_BAD_USAGE`, the status after an error in the script. */
export const BAD_USAGE = 1;
/** sed's `EXIT_BAD_INPUT`, the status if an input file could not be read. */
export const BAD_INPUT = 2;
/** sed's `EXIT_PANIC`, the status after an error that ends sed at once. */
export const PANIC = 4;

/** Where a script comes from, for messages. */
export type ScriptSource =
  | { readonly kind: "expression"; readonly number: number }
  | { readonly kind: "file"; readonly name: string };

const SIMPLE_NAMES: ReadonlySet<string> = new Set([
  "=",
  "d",
  "D",
  "F",
  "g",
  "G",
  "h",
  "H",
  "n",
  "N",
  "p",
  "P",
  "x",
  "z",
]);

const NAMED_ESCAPES: ReadonlyMap<string, string> = new Map([
  ["a", "\x07"],
  ["f", "\f"],
  ["n", "\n"],
  ["r", "\r"],
  ["t", "\t"],
  ["v", "\v"],
]);

/** The numbers that `\dNNN`, `\oNNN` and `\xHH` stand for. */
const NUMBER_ESCAPES: ReadonlyMap<string, { readonly base: number; readonly digits: RegExp }> =
  new Map([
    ["d", { base: 10, digits: /^[0-9]{1,3}/u }],
    ["o", { base: 8, digits: /^[0-7]{1,3}/u }],
    ["x", { base: 16, digits: /^[0-9a-fA-F]{1,2}/u }],
  ]);

/** A text that a script chunk left open: `a\` at the end of an `-e`. */
type TextAction = Extract<SedAction, { kind: "text" }>;

/** Parses the scripts of one run; every `-e` and `-f` calls `parse` once, then `finish`. */
export class SedScriptParser {
  private readonly commands: SedCommand[] = [];
  private readonly labels = new Map<string, number>();
  /** The open blocks with the place of their `{` for the message "unmatched `{'". */
  private readonly blocks: { readonly block: { end: number }; readonly place: string }[] = [];
  private pendingText: TextAction | undefined;
  private quiet = false;
  private firstChunk = true;
  private characters: readonly string[] = [];
  private index = 0;
  private source: ScriptSource = { kind: "expression", number: 1 };

  /** Whether the regular expressions are extended (`-E`); a later `-E` changes only later scripts. */
  extended = false;

  parse(script: string, source: ScriptSource): void {
    this.characters = Array.from(script);
    this.index = 0;
    this.source = source;
    if (this.firstChunk && /^#n(?:\n|$)/u.test(script)) {
      this.quiet = true;
    }
    this.firstChunk = false;
    if (this.pendingText !== undefined) {
      const action = this.pendingText;
      this.pendingText = undefined;
      this.readText(action);
    }
    while (this.skipToCommand()) {
      this.command();
    }
  }

  /** Checks the blocks and resolves the labels at the end of all scripts. */
  finish(): SedProgram {
    const open = this.blocks.at(-1);
    if (open !== undefined) {
      throw new SedError(`${open.place}: unmatched \`{'`, BAD_USAGE);
    }
    for (const { action } of this.commands) {
      if (action.kind !== "jump") {
        continue;
      }
      const target = action.label === "" ? this.commands.length : this.labels.get(action.label);
      if (target === undefined) {
        throw new SedError(`can't find label for jump to \`${action.label}'`, PANIC);
      }
      action.to = target;
    }
    return { commands: this.commands, quiet: this.quiet };
  }

  private peek(): string | undefined {
    return this.characters[this.index];
  }

  private next(): string | undefined {
    const character = this.characters[this.index];
    if (character !== undefined) {
      this.index++;
    }
    return character;
  }

  /** The place for messages; `char` is the number of the byte in an expression. */
  private place(char?: number): string {
    const read = this.characters.slice(0, this.index).join("");
    if (this.source.kind === "expression") {
      return `-e expression #${String(this.source.number)}, char ${String(char ?? encodeUtf8(read).length)}`;
    }
    const line = read.replace(/\n$/u, "").split("\n").length;
    return `file ${this.source.name} line ${String(line)}`;
  }

  private bad(message: string): SedError {
    return new SedError(`${this.place()}: ${message}`, BAD_USAGE);
  }

  /** Skips spaces and tabs. */
  private skipBlanks(): void {
    while (isSpace(this.peek()) && this.peek() !== "\n") {
      this.index++;
    }
  }

  /** Skips white space and `;` before a command; false at the end of the script. */
  private skipToCommand(): boolean {
    while (isSpace(this.peek()) || this.peek() === ";") {
      this.index++;
    }
    return this.peek() !== undefined;
  }

  private command(): void {
    const address = this.addresses();
    this.skipBlanks();
    let negated = false;
    if (this.peek() === "!") {
      negated = true;
      this.index++;
      this.skipBlanks();
      if (this.peek() === "!") {
        this.index++;
        throw this.bad("multiple `!'s");
      }
    }
    const name = this.next();
    if (name === undefined || name === "\n") {
      throw this.bad("missing command");
    }
    const hasAddress = address.first !== undefined || address.fromStart;
    if (name === "#") {
      if (hasAddress) {
        throw this.bad("comments don't accept any addresses");
      }
      while (this.peek() !== undefined && this.next() !== "\n") {
        // The comment goes up to the end of the line.
      }
      return;
    }
    if (name === ":" && hasAddress) {
      throw this.bad(": doesn't want any addresses");
    }
    if (name === "}") {
      const open = this.blocks.pop();
      if (open === undefined) {
        throw this.bad("unexpected `}'");
      }
      if (hasAddress) {
        throw this.bad("`}' doesn't want any addresses");
      }
      open.block.end = this.commands.length;
      this.endOfCommand();
      return;
    }
    if ((name === "q" || name === "Q") && address.second !== undefined) {
      throw this.bad("command only uses one address");
    }
    const action = this.action(name);
    // A text may still grow with the next `-e`, so the command keeps the action itself.
    this.commands.push({ ...address, negated, action });
  }

  private action(name: string): SedAction {
    if (SIMPLE_NAMES.has(name)) {
      this.endOfCommand();
      return { kind: "simple", name: name as SimpleName };
    }
    switch (name) {
      case "{": {
        const block: SedAction = { kind: "block", end: 0 };
        this.blocks.push({ block, place: this.place(0) });
        return block;
      }
      case ":": {
        this.skipBlanks();
        const label = this.word();
        if (label === "") {
          throw this.bad('":" lacks a label');
        }
        this.labels.set(label, this.commands.length);
        return { kind: "nothing" };
      }
      case "a":
      case "i":
      case "c":
        return this.text(name);
      case "b":
      case "t":
      case "T": {
        this.skipBlanks();
        return { kind: "jump", name, label: this.word(), to: 0 };
      }
      case "e":
        this.restOfLine();
        return { kind: "execute" };
      case "l":
      case "L":
      case "q":
      case "Q": {
        if (name === "L") {
          throw this.bad("unknown command: `L'");
        }
        this.skipBlanks();
        const number = this.number();
        this.endOfCommand();
        return name === "l"
          ? { kind: "list", width: number }
          : { kind: "quit", prints: name === "q", status: (number ?? 0) & 0xff };
      }
      case "r":
      case "R":
        return { kind: "read", file: this.fileName(), line: name === "R" };
      case "w":
      case "W":
        return { kind: "write", file: this.fileName(), firstLine: name === "W" };
      case "s":
        return this.substitute();
      case "y":
        return this.translate();
      case "v": {
        this.skipBlanks();
        const version = this.word();
        const [major = 0, minor = 0] = version.split(".").map(Number);
        if (major > 4 || (major === 4 && minor > 9)) {
          throw this.bad("expected newer version of sed");
        }
        this.endOfCommand();
        return { kind: "nothing" };
      }
      default:
        throw this.bad(`unknown command: \`${name}'`);
    }
  }

  /** compile.c's `read_end_of_cmd`: the rest of the line up to `;`, `}` or `#` must be empty. */
  private endOfCommand(): void {
    this.skipBlanks();
    const character = this.peek();
    if (character === "}" || character === "#" || character === undefined) {
      return;
    }
    this.index++;
    if (character !== "\n" && character !== ";") {
      throw this.bad("extra characters after command");
    }
  }

  /** A label or version: up to white space, `;` or `}`. */
  private word(): string {
    let word = "";
    for (let character = this.peek(); character !== undefined; character = this.peek()) {
      if (isSpace(character) || character === ";" || character === "}") {
        break;
      }
      word += character;
      this.index++;
    }
    return word;
  }

  private restOfLine(): string {
    let line = "";
    for (let character = this.next(); character !== undefined; character = this.next()) {
      if (character === "\n") {
        break;
      }
      line += character;
    }
    return line;
  }

  private fileName(): string {
    this.skipBlanks();
    const name = this.restOfLine();
    if (name === "") {
      throw this.bad("missing filename in r/R/w/W commands");
    }
    return name;
  }

  private number(): number | undefined {
    let digits = "";
    while (/^[0-9]$/u.test(this.peek() ?? "")) {
      digits += this.next() ?? "";
    }
    return digits === "" ? undefined : Number(digits);
  }

  private addresses(): Pick<SedCommand, "first" | "second" | "fromStart"> {
    const first = this.address();
    if (first === undefined) {
      return { first: undefined, second: undefined, fromStart: false };
    }
    if (first.kind === "offset" || first.kind === "multiple") {
      throw this.bad("invalid usage of +N or ~N as first address");
    }
    this.skipBlanks();
    let second: SedAddress | undefined;
    if (this.peek() === ",") {
      this.index++;
      this.skipBlanks();
      second = this.address();
      if (second === undefined) {
        this.next();
        throw this.bad("unexpected `,'");
      }
    }
    if (first.kind === "line" && first.line === 0) {
      if (second?.kind !== "regex") {
        this.next();
        throw this.bad("invalid usage of line address 0");
      }
      return { first: undefined, second, fromStart: true };
    }
    return { first, second, fromStart: false };
  }

  private address(): SedAddress | undefined {
    const character = this.peek();
    if (character === "/" || character === "\\") {
      this.index++;
      const delimiter = character === "/" ? "/" : this.next();
      const pattern = delimiter === undefined ? undefined : this.delimited(delimiter, true);
      if (pattern === undefined) {
        throw this.bad("unterminated address regex");
      }
      let ignoreCase = false;
      let multiline = false;
      for (; this.peek() === "I" || this.peek() === "M"; this.index++) {
        if (this.peek() === "I") {
          ignoreCase = true;
        } else {
          multiline = true;
        }
      }
      return { kind: "regex", regex: this.regex(pattern, ignoreCase, multiline).regex };
    }
    if (character === "$") {
      this.index++;
      return { kind: "last" };
    }
    if (character === "+" || character === "~") {
      this.index++;
      const number = this.number();
      if (number === undefined) {
        this.skipBlanks();
      }
      return character === "+"
        ? { kind: "offset", lines: number ?? 0 }
        : { kind: "multiple", of: number ?? 0 };
    }
    const line = this.number();
    if (line === undefined) {
      return undefined;
    }
    if (this.peek() === "~") {
      this.index++;
      return { kind: "step", first: line, step: this.number() ?? 0 };
    }
    return { kind: "line", line };
  }

  /**
   * compile.c's `match_slash`: the text up to the next `delimiter`, which is consumed too, or
   * `undefined` if there is none. A backslash before the delimiter goes, and in a regular
   * expression `\n` becomes a newline; a delimiter inside `[...]` belongs to the expression.
   */
  private delimited(delimiter: string, regex: boolean): string | undefined {
    let text = "";
    for (;;) {
      const character = this.next();
      if (character === undefined) {
        return undefined;
      }
      if (character === "\n" && regex) {
        this.index--;
        return undefined;
      }
      if (character === delimiter) {
        return text;
      }
      if (regex && character === "[") {
        const bracket = this.bracket();
        if (bracket === undefined) {
          return undefined;
        }
        text += bracket;
        continue;
      }
      if (character !== "\\") {
        text += character;
        continue;
      }
      const escaped = this.next();
      if (escaped === undefined) {
        return undefined;
      }
      if (escaped === delimiter && !(escaped === "&" && !regex)) {
        text += escaped;
      } else if (escaped === "n" && regex) {
        text += "\n";
      } else {
        text += `\\${escaped}`;
      }
    }
  }

  /** The rest of a bracket expression after `[`, with `\n` as a newline, or `undefined`. */
  private bracket(): string | undefined {
    let text = "[";
    if (this.peek() === "^") {
      text += "^";
      this.index++;
    }
    let first = true;
    for (;;) {
      const character = this.next();
      if (character === undefined || character === "\n") {
        return undefined;
      }
      if (character === "]" && !first) {
        return `${text}]`;
      }
      first = false;
      const kind = this.peek() ?? "";
      if (character === "[" && [":", ".", "="].includes(kind)) {
        const end = this.characters.findIndex(
          (other, at) => at > this.index && other === kind && this.characters[at + 1] === "]",
        );
        if (end >= 0) {
          text += this.characters.slice(this.index - 1, end + 2).join("");
          this.index = end + 2;
          continue;
        }
      }
      if (character === "\\" && kind === "n") {
        this.index++;
        text += "\n";
        continue;
      }
      text += character;
    }
  }

  /** Compiles a regular expression; the empty one stands for the last one used. */
  private regex(
    pattern: string,
    ignoreCase: boolean,
    multiline: boolean,
  ): { readonly regex: SedRegex; readonly groups: number } {
    if (pattern === "") {
      return { regex: { matcher: undefined }, groups: Infinity };
    }
    const syntax: PatternSyntax = this.extended ? "extended" : "basic";
    const translated = translatePattern(replaceEscapes(pattern), syntax, {
      strict: true,
      matchNewline: true,
      unmatchedClose: "error",
      multiline,
    });
    if (!translated.ok) {
      throw translated.stage === "dfa"
        ? new SedError(translated.error, PANIC)
        : this.bad(translated.error);
    }
    const matcher = compilePosixRegex(translated.regex, ignoreCase);
    if (matcher === "too-complex") {
      throw new SedTooComplex();
    }
    return { regex: { matcher }, groups: countGroups(pattern, this.extended) };
  }

  private substitute(): SedAction {
    const delimiter = this.next();
    const pattern = delimiter === undefined ? undefined : this.delimited(delimiter, true);
    const replacement =
      delimiter === undefined || pattern === undefined
        ? undefined
        : this.delimited(delimiter, false);
    if (pattern === undefined || replacement === undefined) {
      throw this.bad("unterminated `s' command");
    }
    let global = false;
    let print = false;
    let execute = false;
    let ignoreCase = false;
    let multiline = false;
    let number: number | undefined;
    let file: string | undefined;
    flags: for (;;) {
      const flag = this.peek();
      if (flag === undefined || flag === "}" || flag === "#") {
        break;
      }
      const digits = this.number();
      if (digits !== undefined) {
        if (number !== undefined) {
          throw this.bad("multiple number options to `s' command");
        }
        if (digits === 0) {
          throw this.bad("number option to `s' command may not be zero");
        }
        number = digits;
        continue;
      }
      this.index++;
      switch (flag) {
        case "i":
        case "I":
          ignoreCase = true;
          break;
        case "m":
        case "M":
          multiline = true;
          break;
        case "e":
          execute = true;
          break;
        case "p":
          if (print) {
            throw this.bad("multiple `p' options to `s' command");
          }
          print = true;
          break;
        case "g":
          if (global) {
            throw this.bad("multiple `g' options to `s' command");
          }
          global = true;
          break;
        case "w":
          file = this.fileName();
          break flags;
        case "\n":
        case ";":
          break flags;
        case " ":
        case "\t":
        case "\r":
          break;
        default:
          throw this.bad("unknown option to `s'");
      }
    }
    const { regex, groups } = this.regex(pattern, ignoreCase, multiline);
    const parts = replacementParts(replacement);
    const highest = Math.max(0, ...parts.map((part) => (part.kind === "group" ? part.number : 0)));
    if (highest > groups) {
      throw this.bad(`invalid reference \\${String(highest)} on \`s' command's RHS`);
    }
    return {
      kind: "substitute",
      regex,
      replacement: parts,
      global,
      number: number ?? 1,
      print,
      file,
      execute,
    };
  }

  private translate(): SedAction {
    const delimiter = this.next();
    const from = delimiter === undefined ? undefined : this.delimited(delimiter, false);
    const to =
      delimiter === undefined || from === undefined ? undefined : this.delimited(delimiter, false);
    if (from === undefined || to === undefined) {
      throw this.bad("unterminated `y' command");
    }
    const source = Array.from(unescapeText(from));
    const target = Array.from(unescapeText(to));
    if (source.length !== target.length) {
      throw this.bad("strings for `y' command are different lengths");
    }
    this.endOfCommand();
    const map = new Map<string, string>();
    source.forEach((character, at) => {
      if (!map.has(character)) {
        map.set(character, target[at] ?? "");
      }
    });
    return { kind: "translate", map };
  }

  /**
   * The text of `a`, `i` or `c`: after a backslash and a newline, or in GNU's short form on the
   * same line, where a backslash keeps the white space at the start (`a\  text`).
   */
  private text(name: "a" | "i" | "c"): SedAction {
    const action: TextAction = { kind: "text", name, text: "" };
    this.skipBlanks();
    if (this.peek() === undefined) {
      throw this.bad("expected \\ after `a', `c' or `i'");
    }
    if (this.peek() === "\\") {
      this.index++;
      if (this.peek() === undefined) {
        this.pendingText = action;
        return action;
      }
      const blanks = this.index;
      this.skipBlanks();
      if (this.peek() === "\n") {
        this.index++;
      } else {
        this.index = blanks;
      }
    }
    this.readText(action);
    return action;
  }

  /** Reads text up to a newline without a backslash; at the end of an `-e` the next one goes on. */
  private readText(action: TextAction): void {
    for (;;) {
      const character = this.next();
      if (character === undefined || character === "\n") {
        action.text += "\n";
        return;
      }
      if (character !== "\\") {
        action.text += character;
        continue;
      }
      const escaped = this.next();
      if (escaped === undefined) {
        action.text += "\n";
        this.pendingText = action;
        return;
      }
      const number = numberEscape(this.characters, this.index - 1);
      if (number !== undefined) {
        action.text += number.character;
        this.index = number.next;
      } else {
        action.text += NAMED_ESCAPES.get(escaped) ?? escaped;
      }
    }
  }
}

function isSpace(character: string | undefined): boolean {
  return character !== undefined && /^[\t-\r ]$/u.test(character);
}

/** The character of `\dNNN`, `\oNNN`, `\xHH` or `\cX` whose letter is at `at`, if it is one. */
function numberEscape(
  characters: readonly string[],
  at: number,
): { readonly character: string; readonly next: number } | undefined {
  const letter = characters[at] ?? "";
  const control = characters[at + 1];
  if (letter === "c" && control !== undefined && /^[@-_a-z]$/u.test(control)) {
    const code = (control.toUpperCase().codePointAt(0) ?? 0) ^ 0x40;
    return { character: String.fromCodePoint(code), next: at + 2 };
  }
  const escape = NUMBER_ESCAPES.get(letter);
  const digits = escape?.digits.exec(characters.slice(at + 1, at + 4).join(""))?.[0];
  if (escape === undefined || digits === undefined) {
    return undefined;
  }
  // Bytes from 128 on are no text of their own; the game takes them as code points.
  const code = Number.parseInt(digits, escape.base) & 0xff;
  return { character: String.fromCodePoint(code), next: at + 1 + digits.length };
}

/** Replaces the escapes for single characters in a regular expression (`\t`, `\x41`). */
function replaceEscapes(pattern: string): string {
  const characters = Array.from(pattern);
  let text = "";
  for (let index = 0; index < characters.length; index++) {
    const character = characters[index] ?? "";
    if (character !== "\\" || index + 1 >= characters.length) {
      text += character;
      continue;
    }
    index++;
    const number = numberEscape(characters, index);
    if (number !== undefined) {
      text += number.character;
      index = number.next - 1;
      continue;
    }
    const escaped = characters[index] ?? "";
    text += NAMED_ESCAPES.get(escaped) ?? `\\${escaped}`;
  }
  return text;
}

/** The characters of one side of `y`: `\\`, `\n` and the other escapes. */
function unescapeText(text: string): string {
  return replaceEscapes(text).replace(/\\([^])/gu, "$1");
}

/** The number of groups in a pattern that is known to be valid. */
function countGroups(pattern: string, extended: boolean): number {
  const withoutBrackets = pattern.replace(
    /\\[^]|\[\^?\]?(?:\[[:.=][^]*?[:.=]\]|[^\]])*\]/gu,
    (part) => (part.startsWith("\\") ? part : ""),
  );
  let groups = 0;
  for (const part of withoutBrackets.match(/\\[^]|\(/gu) ?? []) {
    groups += part === (extended ? "(" : "\\(") ? 1 : 0;
  }
  return groups;
}

/** Splits a replacement into its texts, groups and changes of case. */
function replacementParts(replacement: string): ReplacementPart[] {
  const parts: ReplacementPart[] = [];
  const characters = Array.from(replacement);
  let text = "";
  const add = (part: ReplacementPart): void => {
    if (text !== "") {
      parts.push({ kind: "text", text });
      text = "";
    }
    parts.push(part);
  };
  for (let index = 0; index < characters.length; index++) {
    const character = characters[index] ?? "";
    if (character === "&") {
      add({ kind: "group", number: 0 });
      continue;
    }
    if (character !== "\\") {
      text += character;
      continue;
    }
    index++;
    const escaped = characters[index] ?? "";
    const number = numberEscape(characters, index);
    if (number !== undefined) {
      text += number.character;
      index = number.next - 1;
    } else if (/^[0-9]$/u.test(escaped)) {
      add({ kind: "group", number: Number(escaped) });
    } else if (isCaseChange(escaped)) {
      add({ kind: "case", change: escaped });
    } else {
      text += NAMED_ESCAPES.get(escaped) ?? escaped;
    }
  }
  if (text !== "") {
    parts.push({ kind: "text", text });
  }
  return parts;
}

function isCaseChange(character: string): character is CaseChange {
  return ["U", "L", "E", "u", "l"].includes(character);
}

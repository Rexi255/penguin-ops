// Word expansion of the shell (ADR 0007, ADR 0046): turns the words of the parser into the
// arguments of a command like bash. The steps run in bash's order: tilde expansion and
// parameter expansion, then field splitting of the unquoted expansion results, then pathname
// expansion of unquoted pattern characters, and quote removal last. Brace expansion (`{a,b}`)
// makes several words of one before all of them (ADR 0191). Expanded text longer than
// `MAX_TEXT_LENGTH` stops the input (ADR 0172).

import { evaluateArithmetic } from "./arithmetic";
import { expandBraces } from "./braces";
import { expandPathname, type PatternChar, PatternBudgetExceeded } from "./glob";
import type { ParameterOperation, ParameterPart, WordPart } from "./lexer";
import { MAX_TEXT_LENGTH } from "./limits";
import {
  changeCase,
  type MatchSteps,
  removeMatch,
  replaceMatches,
  slice,
} from "./parameter-operations";
import { parameterAt } from "./parameter-syntax";
import type { Assignment, Word } from "./parser";
import { assignVariable, DEFAULT_IFS, readonlyMessage, type Session } from "./session";
import { hostOf } from "./fs-tree";
import { findUser, findUserByUid, type World } from "./world";

/** Special parameters that need parts of bash the game does not simulate yet. */
export type UnsupportedParameter =
  /** `$$`: needs process IDs (chapter "Processes and resources"). */
  | "process-id"
  /** `$-`: needs the shell options of `set`. */
  | "shell-options";

/**
 * What stops an expansion: a special parameter the game does not simulate, `array-element` in an
 * arithmetic expression, `large-text`, a text longer than `MAX_TEXT_LENGTH` (ADR 0172), or
 * `complex-pattern`, a pattern in `${…}` that takes more than `MAX_MATCH_STEPS` (ADR 0191).
 */
export type ExpansionFeature =
  UnsupportedParameter | "large-text" | "array-element" | "complex-pattern";

/**
 * Why a word could not be expanded: a feature the game does not simulate, or an error of bash,
 * such as a division by zero in `$((…))`, whose `message` comes after `bash: `. `start` is the
 * offset of the word or assignment.
 */
export type ExpansionError =
  | { readonly kind: "unsupported"; readonly feature: ExpansionFeature; readonly start: number }
  | {
      readonly kind: "failed";
      readonly message: string;
      readonly start: number;
      /** Whether the message is about a readonly variable and not about the expression. */
      readonly isReadonly?: true;
      /** The exit status if it is not 1. */
      readonly exitStatus?: number;
    };

/**
 * What an expansion may change (ADR 0187): the commands of `$(…)` change files, and assignments in
 * `$((…))` set shell variables.
 */
export interface ExpansionState {
  readonly world: World;
  readonly session: Session;
}

/** The result of `expandWords`: the fields (the arguments), or the first error. */
export type WordsExpansion =
  | ({ readonly ok: true; readonly fields: readonly string[] } & ExpansionState)
  | { readonly ok: false; readonly error: ExpansionError };

/** The result of `expandAssignment` and `expandText`: one text, or the first error. */
export type AssignmentExpansion =
  | ({ readonly ok: true; readonly value: string } & ExpansionState)
  | { readonly ok: false; readonly error: ExpansionError };

/** Runs the commands `source` of `$(…)` in a subshell and returns what they wrote. */
export type Substitution = (
  state: ExpansionState,
  source: string,
) => { readonly world: World; readonly output: string };

/** How many steps the patterns in the `${…}` of one command may take, well under a second. */
const MAX_MATCH_STEPS = 5_000_000;

/** What `$0` expands to in an interactive shell: the name of a login shell. */
const SHELL_NAME = "-bash";

/** The characters that bash treats as IFS whitespace. */
const IFS_WHITESPACE = new Set([" ", "\t", "\n"]);

/**
 * A piece of a word after tilde and parameter expansion. `quoted` text is neither split nor used
 * as a pattern; `split` text came from an unquoted expansion and is split at `IFS` characters.
 * A piece that is not `split` starts a field even if it is empty (`""` is an empty argument).
 */
interface Piece {
  readonly text: string;
  readonly quoted: boolean;
  readonly split: boolean;
  /** The end of a field, between two parameters of `$@`; the text is empty then. */
  readonly endsField?: true;
}

/** The piece between two positional parameters of `$@`. */
const FIELD_END: Piece = { text: "", quoted: false, split: true, endsField: true };

/** Carries an expansion error from deep inside the expansion to the caller. */
class ExpansionFailure extends Error {
  constructor(readonly feature: ExpansionFeature) {
    super(`expansion error: ${feature}`);
  }

  at(start: number): ExpansionError {
    return { kind: "unsupported", feature: this.feature, start };
  }
}

/** Carries an error of bash's own from deep inside the expansion to the caller. */
class ExpansionMessage extends Error {
  at(start: number): ExpansionError {
    return { kind: "failed", message: this.message, start };
  }
}

/** The assignment to a readonly variable. */
class ReadonlyMessage extends ExpansionMessage {
  constructor(
    name: string,
    private readonly exitStatus: number,
  ) {
    super(readonlyMessage(name));
  }

  override at(start: number): ExpansionError {
    const { message, exitStatus } = this;
    return { kind: "failed", message, start, isReadonly: true, exitStatus };
  }
}

/** What the expansion of one session needs, and the state as the parts so far left it. */
interface Context {
  world: World;
  session: Session;
  readonly substitute: Substitution | undefined;
  /** The characters the words of this expansion may still take (`MAX_TEXT_LENGTH`). */
  remaining: number;
  readonly matchSteps: MatchSteps;
}

function newContext(
  { world, session }: ExpansionState,
  substitute: Substitution | undefined,
): Context {
  return {
    world,
    session,
    substitute,
    remaining: MAX_TEXT_LENGTH,
    matchSteps: { remaining: MAX_MATCH_STEPS },
  };
}

/**
 * Expands `words`, a command name and its arguments, into fields like bash, for the shell
 * `session` in `world`:
 *
 * - A word with a brace expression such as `{a,b}` or `{1..5}` becomes several words first (see
 *   `expandBraces`).
 * - `~` expands to `HOME` (or the home of the session's user if `HOME` is unset), `~name` to
 *   the home of the user `name`, `~+` to `PWD` and `~-` to `OLDPWD`; an unknown user or an
 *   unset variable keeps the tilde prefix as text. The result is neither split nor globbed.
 * - `$name` and `${name}` expand to the shell variable, or to nothing if it is unset. `$?` is
 *   the last exit status, `$0` is `-bash` or the name of the script. `$1`, `${10}`, `$#`, `$*` and
 *   `$@` are the positional parameters of a script or function (`Session.positional`), of which
 *   an interactive shell has none; `"$@"` gives each its own field, and `"$*"` joins them with
 *   the first character of `IFS`. `$!` is empty without background jobs.
 * - `${name…}` with an operator gives another word for an unset parameter, its length, a part of it
 *   or its value with a change (ADR 0191).
 * - `$(…)` runs its commands with `substitute` and gives their output without the line breaks at
 *   the end; `$((…))` gives the value of the arithmetic expression (ADR 0187).
 * - Unquoted expansion results are split at the characters of `IFS` (bash's default if unset,
 *   no splitting if empty); a word whose unquoted expansions are all empty disappears, but `""`
 *   and `"$x"` stay as an empty field, and `"$@"` gives no field.
 * - Each field with an unquoted `*`, `?` or bracket expression becomes the sorted list of
 *   matching paths, or stays as it is if nothing matches (see `expandPathname`).
 * - The arguments of the form `name=value` of a declaration builtin such as `export` expand like
 *   assignments: they are neither split nor globbed, so `export x=$y` keeps the blanks of `$y`.
 *
 * `$$` and `$-` give an "unsupported" error, and so does `large-text`: fields that together are
 * longer than `MAX_TEXT_LENGTH`, found before the text is put together. Throws an Error if the
 * session's host is not part of `world`.
 */
export function expandWords(
  world: World,
  session: Session,
  words: readonly Word[],
  substitute?: Substitution,
): WordsExpansion {
  const context = newContext({ world, session }, substitute);
  const fields: string[] = [];
  const declares = isDeclaration(words);
  for (const word of words) {
    try {
      const expandedWords = expandBraces(word.parts, context.remaining);
      if (expandedWords === "too-long") {
        throw new ExpansionFailure("large-text");
      }
      // The words that braces made are ordinary ones: `export a={1,$x}` splits `$x`.
      const isAssignment = declares && isAssignmentWord(word) && expandedWords[0] === word.parts;
      for (const parts of expandedWords) {
        fields.push(
          ...(isAssignment ? [expandWithoutSplitting(context, parts)] : expandWord(context, parts)),
        );
      }
    } catch (failure) {
      return failed(failure, word.start);
    }
  }
  return { ok: true, fields, world: context.world, session: context.session };
}

/** The error result for a failure of the expansion; throws any other error again. */
function failed(
  failure: unknown,
  start: number,
): { readonly ok: false; readonly error: ExpansionError } {
  if (failure instanceof ExpansionFailure || failure instanceof ExpansionMessage) {
    return { ok: false, error: failure.at(start) };
  }
  if (failure instanceof PatternBudgetExceeded) {
    return { ok: false, error: { kind: "unsupported", feature: "complex-pattern", start } };
  }
  throw failure;
}

/**
 * Expands the value of `assignment` like bash: tildes and parameters are expanded, but the
 * result is neither split nor used as a pattern (`x=*` stores `*`). `+=` is up to the caller.
 * Gives the same errors as `expandWords`.
 */
export function expandAssignment(
  world: World,
  session: Session,
  assignment: Assignment,
  substitute?: Substitution,
): AssignmentExpansion {
  return expandText({ world, session }, assignment.value, assignment.start, substitute);
}

/**
 * Expands `parts` to one text that is neither split nor used as a pattern, as bash does for
 * assignments, here-documents and the word after `case`. `start` is the offset for an error.
 */
export function expandText(
  state: ExpansionState,
  parts: readonly WordPart[],
  start: number,
  substitute?: Substitution,
): AssignmentExpansion {
  const context = newContext(state, substitute);
  try {
    const value = expandWithoutSplitting(context, parts);
    return { ok: true, value, world: context.world, session: context.session };
  } catch (failure) {
    return failed(failure, start);
  }
}

/** The result of `expandPattern`: the characters of the pattern, or the first error. */
export type PatternExpansion =
  | ({ readonly ok: true; readonly pattern: readonly PatternChar[] } & ExpansionState)
  | { readonly ok: false; readonly error: ExpansionError };

/** Expands `parts` to a pattern of `case`, in which quoted characters stand for themselves. */
export function expandPattern(
  state: ExpansionState,
  parts: readonly WordPart[],
  start: number,
  substitute?: Substitution,
): PatternExpansion {
  const context = newContext(state, substitute);
  try {
    const pattern = patternChars(context, parts);
    return { ok: true, pattern, world: context.world, session: context.session };
  } catch (failure) {
    return failed(failure, start);
  }
}

/** The arithmetic value of `parts` as `$((…))` and `((…))` work it out, or the first error. */
export type ArithmeticExpansion =
  | ({ readonly ok: true; readonly value: bigint } & ExpansionState)
  | { readonly ok: false; readonly error: ExpansionError };

/** Expands `parts` and evaluates them as an arithmetic expression. */
export function expandArithmetic(
  state: ExpansionState,
  parts: readonly WordPart[],
  start: number,
  substitute?: Substitution,
): ArithmeticExpansion {
  const context = newContext(state, substitute);
  try {
    const value = arithmeticValue(context, parts);
    return { ok: true, value, world: context.world, session: context.session };
  } catch (failure) {
    return failed(failure, start);
  }
}

/** The builtins whose `name=value` arguments bash expands like assignments. */
const DECLARATION_BUILTINS: ReadonlySet<string> = new Set([
  "alias",
  "declare",
  "export",
  "local",
  "readonly",
  "typeset",
]);

/** The text of `word` if it is one piece of unquoted text. */
function plainText(word: Word | undefined): string | undefined {
  const [first, ...more] = word?.parts ?? [];
  return first?.kind === "text" && !first.quoted && more.length === 0 ? first.text : undefined;
}

/**
 * Whether the command name in `words`, as written, is a declaration builtin, also after the word
 * `command`, like bash's `fix_assignment_words`.
 */
function isDeclaration(words: readonly Word[]): boolean {
  const name = words.map(plainText).find((text) => text !== "command");
  return name !== undefined && DECLARATION_BUILTINS.has(name);
}

/** Whether `word` starts with an unquoted `name=` or `name+=`. */
function isAssignmentWord(word: Word): boolean {
  const [first] = word.parts;
  return first?.kind === "text" && !first.quoted && /^[A-Za-z_][A-Za-z0-9_]*\+?=/u.test(first.text);
}

/** Expands `parts` to one text that is neither split nor used as a pattern. */
function expandWithoutSplitting(context: Context, parts: readonly WordPart[]): string {
  // Bash separates the parameters of `$@` with a blank here.
  return expandParts(context, parts)
    .map((piece) => (piece.endsField === true ? " " : piece.text))
    .join("");
}

/** Expands `parts` to the characters of a pattern, in which quoted ones stand for themselves. */
function patternChars(context: Context, parts: readonly WordPart[]): readonly PatternChar[] {
  return expandParts(context, parts).flatMap(({ text, quoted }) =>
    Array.from(text, (c) => ({ c, quoted })),
  );
}

/** Expands `parts` one after the other and checks their length before they are put together. */
function expandParts(context: Context, parts: readonly WordPart[]): readonly Piece[] {
  const pieces = parts.flatMap((part) => expandPart(context, part));
  take(context, textLength(pieces));
  return pieces;
}

function expandWord(context: Context, parts: readonly WordPart[]): readonly string[] {
  const pieces = expandParts(context, parts);
  const { world, session } = context;
  const ifs = session.variables.get("IFS") ?? DEFAULT_IFS;
  const { root } = hostOf(world, session);
  const fields = splitFields(pieces, ifs).flatMap((field) => {
    const matches = expandPathname(field, root, session.credentials, session.cwd);
    return matches.length > 0 ? matches : [field.map((char) => char.c).join("")];
  });
  // A pattern's matches may be longer than the pattern.
  const matched = fields.reduce((sum, field) => sum + field.length, 0) - textLength(pieces);
  if (matched > 0) {
    take(context, matched);
  }
  return fields;
}

function textLength(pieces: readonly Piece[]): number {
  return pieces.reduce((sum, piece) => sum + piece.text.length, 0);
}

/** Takes `length` characters from what the expansion may still use, or stops it. */
function take(context: Context, length: number): void {
  context.remaining -= length;
  if (context.remaining < 0) {
    throw new ExpansionFailure("large-text");
  }
}

function expandPart(context: Context, part: WordPart): readonly Piece[] {
  switch (part.kind) {
    case "text":
      return [{ text: part.text, quoted: part.quoted, split: false }];
    case "tilde":
      return [expandTilde(context, part.user)];
    case "parameter":
      return part.operation === undefined
        ? parameterPieces(context.session, part.name, part.quoted)
        : expandOperation(context, part, part.operation);
    case "command":
      return [expanded(substitutedText(context, part.source), part.quoted)];
    case "arithmetic":
      return [expanded(arithmeticValue(context, part.expression).toString(), part.quoted)];
  }
}

/** The result of an expansion, which is split unless it is quoted. */
function expanded(text: string, quoted: boolean): Piece {
  return { text, quoted, split: !quoted };
}

/** The value of the parameter `name`; `$@` and an unquoted `$*` give a field per parameter. */
function parameterPieces(session: Session, name: string, quoted: boolean): readonly Piece[] {
  return isList(name)
    ? listPieces(session, name, session.positional ?? [], quoted)
    : [expanded(parameterValue(session, name) ?? "", quoted)];
}

function isList(name: string): name is "@" | "*" {
  return name === "@" || name === "*";
}

/** `items` as `$@` or `$*` gives them: `"$*"` joins them, the others give fields of their own. */
function listPieces(
  session: Session,
  name: "@" | "*",
  items: readonly string[],
  quoted: boolean,
): readonly Piece[] {
  if (name === "*" && quoted) {
    return [expanded(joined(session, items), true)];
  }
  return items.flatMap((text, index) =>
    index === 0 ? [expanded(text, quoted)] : [FIELD_END, expanded(text, quoted)],
  );
}

/** `items` with the first character of `IFS` between them. */
function joined(session: Session, items: readonly string[]): string {
  return items.join(Array.from(session.variables.get("IFS") ?? " ")[0] ?? "");
}

/** Expands `${name…}` with an operator (ADR 0191). */
function expandOperation(
  context: Context,
  { name, quoted }: ParameterPart,
  operation: ParameterOperation,
): readonly Piece[] {
  const value = operation.kind === "bad" ? undefined : parameterValue(context.session, name);
  switch (operation.kind) {
    case "bad":
      throw new ExpansionMessage(`${operation.source}: bad substitution`);
    case "length": {
      const length = isList(name)
        ? (context.session.positional ?? []).length
        : Array.from(value ?? "").length;
      return [expanded(String(length), quoted)];
    }
    case "indirect":
      return parameterPieces(context.session, indirectName(name, value), quoted);
    case "default":
    case "assign":
    case "error":
    case "alternative": {
      const isMissing = value === undefined || (operation.checksEmpty && value === "");
      if (operation.kind === "alternative") {
        return isMissing ? [expanded("", quoted)] : operandPieces(context, operation.word, quoted);
      }
      if (!isMissing) {
        return parameterPieces(context.session, name, quoted);
      }
      if (operation.kind === "default") {
        return operandPieces(context, operation.word, quoted);
      }
      if (operation.kind === "error") {
        const reason = operation.checksEmpty ? "parameter null or not set" : "parameter not set";
        const message =
          operation.word.length === 0 ? reason : expandWithoutSplitting(context, operation.word);
        throw new ExpansionMessage(`${name}: ${message}`);
      }
      return [expanded(assignDefault(context, name, operation.word), quoted)];
    }
    case "substring":
      if (isList(name)) {
        const { session } = context;
        // `$0` comes before the first parameter.
        const items = [session.shellName ?? SHELL_NAME, ...(session.positional ?? [])];
        return listPieces(session, name, substring(context, items, operation, true), quoted);
      }
      return [
        expanded(
          value === undefined
            ? ""
            : substring(context, Array.from(value), operation, false).join(""),
          quoted,
        ),
      ];
    case "remove":
    case "replace":
    case "case": {
      const change = textChange(context, operation);
      return isList(name)
        ? listPieces(context.session, name, (context.session.positional ?? []).map(change), quoted)
        : [expanded(change(value ?? ""), quoted)];
    }
  }
}

/** The word after `:-` or `:+`; its unquoted text is split like the result of an expansion. */
function operandPieces(
  context: Context,
  word: readonly WordPart[],
  quoted: boolean,
): readonly Piece[] {
  const pieces = word.flatMap((part) =>
    expandPart(context, part).map((piece) =>
      part.kind === "text" && !part.quoted ? { ...piece, split: true } : piece,
    ),
  );
  return pieces.length === 0 ? [expanded("", quoted)] : pieces;
}

/** The parameter that `${!name}` stands for, whose name is the `value` of `name`. */
function indirectName(name: string, value: string | undefined): string {
  if (value === undefined) {
    throw new ExpansionMessage(`${name}: invalid indirect expansion`);
  }
  if (/^[A-Za-z_][A-Za-z0-9_]*\[.*\]$/su.test(value)) {
    throw new ExpansionFailure("array-element");
  }
  if (value === "" || parameterAt(value, 0) !== value) {
    throw new ExpansionMessage(`${value}: invalid variable name`);
  }
  return value;
}

/** `${name:=word}`: sets the variable `name` to `word` and returns its value. */
function assignDefault(context: Context, name: string, word: readonly WordPart[]): string {
  if (!/^[A-Za-z_]/u.test(name)) {
    throw new ExpansionMessage(`$${name}: cannot assign in this way`);
  }
  const value = expandWithoutSplitting(context, word);
  const changed = assignVariable(context.session, name, value);
  if (changed === undefined) {
    // Bash's `EX_BADUSAGE`, unlike in arithmetic.
    throw new ReadonlyMessage(name, 2);
  }
  context.session = changed;
  return value;
}

function substring(
  context: Context,
  items: readonly string[],
  operation: Extract<ParameterOperation, { kind: "substring" }>,
  isParameterList: boolean,
): readonly string[] {
  const offset = arithmeticValue(context, operation.offset);
  const length =
    operation.length === undefined ? undefined : arithmeticValue(context, operation.length);
  const result =
    isParameterList && length !== undefined && length < 0n
      ? "negative"
      : slice(items, offset, length);
  if (result === "negative") {
    throw new ExpansionMessage(`${operation.lengthSource}: substring expression < 0`);
  }
  return result;
}

/** The change that an operator with a pattern makes to a value. */
function textChange(
  context: Context,
  operation: Extract<ParameterOperation, { kind: "remove" | "replace" | "case" }>,
): (value: string) => string {
  const { matchSteps } = context;
  const pattern = patternChars(context, operation.pattern);
  switch (operation.kind) {
    case "remove":
      return (value) => removeMatch(value, pattern, operation.side, operation.longest, matchSteps);
    case "case":
      return (value) => changeCase(value, pattern, operation.to, operation.all, matchSteps);
    case "replace": {
      const replacement = patternChars(context, operation.replacement);
      return (value) => {
        const result = replaceMatches(
          value,
          pattern,
          replacement,
          operation.scope,
          matchSteps,
          context.remaining,
        );
        if (result === undefined) {
          throw new ExpansionFailure("large-text");
        }
        return result;
      };
    }
  }
}

/** The output of the commands `source` without the line breaks at its end. */
function substitutedText(context: Context, source: string): string {
  const { world, session, substitute } = context;
  if (substitute === undefined) {
    throw new Error("a command substitution needs a shell that runs it");
  }
  const result = substitute({ world, session }, source);
  context.world = result.world;
  return result.output.replace(/\n+$/u, "");
}

function arithmeticValue(context: Context, parts: readonly WordPart[]): bigint {
  const expression = expandWithoutSplitting(context, parts);
  const result = evaluateArithmetic(expression, {
    get: (name) => context.session.variables.get(name),
    set: (name, value) => {
      const changed = assignVariable(context.session, name, value);
      context.session = changed ?? context.session;
      return changed !== undefined;
    },
  });
  switch (result.kind) {
    case "value":
      return result.value;
    case "error":
      throw new ExpansionMessage(result.message);
    case "readonly":
      throw new ReadonlyMessage(result.name, 1);
    case "array":
      throw new ExpansionFailure("array-element");
  }
}

function expandTilde(context: Context, user: string): Piece {
  const { world, session } = context;
  const host = hostOf(world, session);
  let home: string | undefined;
  if (user === "") {
    home = session.variables.get("HOME") ?? findUserByUid(host, session.credentials.uid)?.home;
  } else if (user === "+") {
    home = session.variables.get("PWD");
  } else if (user === "-") {
    home = session.variables.get("OLDPWD");
  } else {
    home = findUser(host, user)?.home;
  }
  if (home === undefined) {
    return { text: `~${user}`, quoted: false, split: false };
  }
  return { text: home, quoted: true, split: false };
}

/** The value of the parameter `name`, or `undefined` if it is unset. */
function parameterValue(session: Session, name: string): string | undefined {
  switch (name) {
    case "?":
      return String(session.exitStatus);
    case "$":
      throw new ExpansionFailure("process-id");
    case "-":
      throw new ExpansionFailure("shell-options");
    case "#":
      return String(session.positional?.length ?? 0);
    case "0":
      return session.shellName ?? SHELL_NAME;
    case "!":
      return undefined;
    case "@":
    case "*": {
      const { positional = [] } = session;
      return positional.length === 0 ? undefined : joined(session, positional);
    }
    default:
      return /^[0-9]+$/.test(name)
        ? session.positional?.[Number(name) - 1]
        : session.variables.get(name);
  }
}

/**
 * Splits `pieces` into fields at the `IFS` characters of `split` pieces, following POSIX:
 * IFS whitespace at the start and end is skipped and a run of it separates fields; every other
 * IFS character separates fields together with the IFS whitespace around it, so `a::b` with
 * `IFS=:` gives an empty field between `a` and `b`, but a separator at the end gives none.
 */
function splitFields(pieces: readonly Piece[], ifs: string): readonly (readonly PatternChar[])[] {
  const fields: PatternChar[][] = [];
  let current: PatternChar[] | undefined;
  let endedByWhitespace = false;
  for (const piece of pieces) {
    if (piece.endsField === true) {
      if (current !== undefined) {
        fields.push(current);
        current = undefined;
      }
      endedByWhitespace = true;
      continue;
    }
    if (!piece.split) {
      current ??= [];
      for (const c of Array.from(piece.text)) {
        current.push({ c, quoted: piece.quoted });
      }
      continue;
    }
    for (const c of Array.from(piece.text)) {
      if (!ifs.includes(c)) {
        current ??= [];
        current.push({ c, quoted: false });
      } else if (IFS_WHITESPACE.has(c)) {
        if (current !== undefined) {
          fields.push(current);
          current = undefined;
          endedByWhitespace = true;
        }
      } else {
        if (current !== undefined) {
          fields.push(current);
          current = undefined;
        } else if (!endedByWhitespace) {
          fields.push([]);
        }
        endedByWhitespace = false;
      }
    }
  }
  if (current !== undefined) {
    fields.push(current);
  }
  return fields;
}

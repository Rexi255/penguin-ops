// Word expansion of the shell (ADR 0007, ADR 0046): turns the words of the parser into the
// arguments of a command like bash. The steps run in bash's order: tilde expansion and
// parameter expansion, then field splitting of the unquoted expansion results, then pathname
// expansion of unquoted pattern characters, and quote removal last. Brace expansion (`{a,b}`)
// is not simulated: a word that bash would brace-expand stops the input (ADR 0174), and braces
// that bash keeps stay ordinary characters. Expanded text longer than `MAX_TEXT_LENGTH` stops
// the input (ADR 0172).

import { wouldBraceExpand } from "./braces";

import { expandPathname, type PatternChar } from "./glob";
import type { WordPart } from "./lexer";
import { MAX_TEXT_LENGTH } from "./limits";
import type { Assignment, Word } from "./parser";
import { DEFAULT_IFS, type Session } from "./session";
import { hostOf } from "./fs-tree";
import { findUser, findUserByUid, type Host, type World } from "./world";

/** Special parameters that need parts of bash the game does not simulate yet. */
export type UnsupportedParameter =
  /** `$$`: needs process IDs (chapter "Processes and resources"). */
  | "process-id"
  /** `$-`: needs the shell options of `set`. */
  | "shell-options";

/**
 * What stops an expansion: a special parameter the game does not simulate, `brace-expansion`
 * (ADR 0174), or `large-text`, a text longer than `MAX_TEXT_LENGTH` (ADR 0172).
 */
export type ExpansionFeature = UnsupportedParameter | "brace-expansion" | "large-text";

/** Why a word could not be expanded. `start` is the offset of the word or assignment. */
export interface ExpansionError {
  readonly kind: "unsupported";
  readonly feature: ExpansionFeature;
  readonly start: number;
}

/** The result of `expandWords`: the fields (the arguments), or the first error. */
export type WordsExpansion =
  | { readonly ok: true; readonly fields: readonly string[] }
  | { readonly ok: false; readonly error: ExpansionError };

/** The result of `expandAssignment`: the value, or the first error. */
export type AssignmentExpansion =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly error: ExpansionError };

/** What `$0` expands to: the name of a login shell. */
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
}

/** Carries an expansion error from deep inside the expansion to the caller. */
class ExpansionFailure extends Error {
  constructor(readonly feature: ExpansionFeature) {
    super(`expansion error: ${feature}`);
  }
}

/** What the expansion of one session needs. */
interface Context {
  readonly host: Host;
  readonly session: Session;
  /** The characters the words of this expansion may still take (`MAX_TEXT_LENGTH`). */
  remaining: number;
}

/**
 * Expands `words`, a command name and its arguments, into fields like bash, for the shell
 * `session` in `world`:
 *
 * - `~` expands to `HOME` (or the home of the session's user if `HOME` is unset), `~name` to
 *   the home of the user `name`, `~+` to `PWD` and `~-` to `OLDPWD`; an unknown user or an
 *   unset variable keeps the tilde prefix as text. The result is neither split nor globbed.
 * - `$name` and `${name}` expand to the shell variable, or to nothing if it is unset. `$?` is
 *   the last exit status, `$0` is `-bash`; an interactive shell has no positional parameters,
 *   so `$1`, `$@` and `$*` are empty and `$#` is `0`; `$!` is empty without background jobs.
 * - Unquoted expansion results are split at the characters of `IFS` (bash's default if unset,
 *   no splitting if empty); a word whose unquoted expansions are all empty disappears, but `""`
 *   and `"$x"` stay as an empty field, and `"$@"` gives no field.
 * - Each field with an unquoted `*`, `?` or bracket expression becomes the sorted list of
 *   matching paths, or stays as it is if nothing matches (see `expandPathname`).
 * - The arguments of the form `name=value` of a declaration builtin such as `export` expand like
 *   assignments: they are neither split nor globbed, so `export x=$y` keeps the blanks of `$y`.
 *
 * `$$` and `$-` give an "unsupported" error, and so does a word that bash would brace-expand
 * (`brace-expansion`, see `wouldBraceExpand`), and `large-text`: fields that together are
 * longer than `MAX_TEXT_LENGTH`, found before the text is put together. Throws an Error if the
 * session's host is not part of `world`.
 */
export function expandWords(
  world: World,
  session: Session,
  words: readonly Word[],
): WordsExpansion {
  const context: Context = { host: hostOf(world, session), session, remaining: MAX_TEXT_LENGTH };
  const fields: string[] = [];
  const declares = isDeclaration(words);
  for (const word of words) {
    try {
      if (wouldBraceExpand(word.parts)) {
        throw new ExpansionFailure("brace-expansion");
      }
      fields.push(
        ...(declares && isAssignmentWord(word)
          ? [expandWithoutSplitting(context, word.parts)]
          : expandWord(context, word.parts)),
      );
    } catch (failure) {
      if (failure instanceof ExpansionFailure) {
        return {
          ok: false,
          error: { kind: "unsupported", feature: failure.feature, start: word.start },
        };
      }
      throw failure;
    }
  }
  return { ok: true, fields };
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
): AssignmentExpansion {
  const context: Context = { host: hostOf(world, session), session, remaining: MAX_TEXT_LENGTH };
  try {
    return { ok: true, value: expandWithoutSplitting(context, assignment.value) };
  } catch (failure) {
    if (failure instanceof ExpansionFailure) {
      return {
        ok: false,
        error: { kind: "unsupported", feature: failure.feature, start: assignment.start },
      };
    }
    throw failure;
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
  const pieces = parts.flatMap((part) => expandPart(context, part));
  take(context, textLength(pieces));
  return pieces.map((piece) => piece.text).join("");
}

function expandWord(context: Context, parts: readonly WordPart[]): readonly string[] {
  const pieces = parts.flatMap((part) => expandPart(context, part));
  // Checked before the pieces are put together, so that no text beyond the limit is built.
  take(context, textLength(pieces));
  const ifs = context.session.variables.get("IFS") ?? DEFAULT_IFS;
  const { host, session } = context;
  const fields = splitFields(pieces, ifs).flatMap((field) => {
    const matches = expandPathname(field, host.root, session.credentials, session.cwd);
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
      if (part.quoted && part.name === "@") {
        // "$@" gives one field per positional parameter, and an interactive shell has none.
        return [];
      }
      return [
        {
          text: parameterValue(context.session, part.name),
          quoted: part.quoted,
          split: !part.quoted,
        },
      ];
  }
}

function expandTilde(context: Context, user: string): Piece {
  const { host, session } = context;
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

function parameterValue(session: Session, name: string): string {
  switch (name) {
    case "?":
      return String(session.exitStatus);
    case "$":
      throw new ExpansionFailure("process-id");
    case "-":
      throw new ExpansionFailure("shell-options");
    case "#":
      return "0";
    case "0":
      return SHELL_NAME;
    case "!":
    case "@":
    case "*":
      return "";
    default:
      // Positional parameters (`$1`, `${10}`) are never set in an interactive shell.
      return /^[0-9]+$/.test(name) ? "" : (session.variables.get(name) ?? "");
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

// Declarative check rules (ADR 0011, ADR 0067): whether a ticket is solved, whether a tip fires
// or an extra goal is reached. A rule looks at the world, the player's session and the output of
// the last input, never at the typed command line, the player's user name or translated text.
// Levels write rules in YAML (`{ cwd_is: "~/reports" }`); the content package turns them into
// these values.

import type { FsNode } from "./fs-node";
import { toGid, toUid } from "./ids";
import type { GameOutput, ShellEvent } from "./interpreter";
import { lookup, workingDirectoryPath } from "./lookup";
import type { Session } from "./session";
import { hostOf } from "./fs-tree";
import { findUserByUid, type World } from "./world";

/** A check rule. Paths are absolute or start with `~` (the player's home directory). */
export type Rule =
  /** The current working directory is the directory at the path. */
  | { readonly kind: "cwd_is"; readonly path: string }
  /** A file or directory exists at the path. */
  | { readonly kind: "exists"; readonly path: string }
  /** A regular file exists at the path. */
  | { readonly kind: "file_exists"; readonly path: string }
  /** A directory exists at the path. */
  | { readonly kind: "dir_exists"; readonly path: string }
  /** A regular file exists at the path and contains the text. */
  | { readonly kind: "file_contains"; readonly path: string; readonly text: string }
  /** Regular files exist at both paths and have the same content. */
  | { readonly kind: "same_content"; readonly paths: readonly [string, string] }
  /** The output of the last input contains the text. */
  | { readonly kind: "output_contains"; readonly text: string }
  /** The output of the last input matches the regular expression (see `checkRule`). */
  | { readonly kind: "output_matches"; readonly pattern: string }
  /** The last input showed the text of a game command of this kind (`help`, `hint`, ADR 0161). */
  | { readonly kind: "game_output"; readonly output: GameOutputKind }
  /** All rules are true. */
  | { readonly kind: "all"; readonly rules: readonly Rule[] }
  /** At least one rule is true. */
  | { readonly kind: "any"; readonly rules: readonly Rule[] }
  /** The rule is false. */
  | { readonly kind: "not"; readonly rule: Rule };

/** The kind of a game command's text: `help`, `help-topic`, `help-unknown` or `hint`. */
export type GameOutputKind = GameOutput["kind"];

/** Every kind of a game command's text, as `game_output` rules may name them. */
export const GAME_OUTPUT_KINDS: readonly GameOutputKind[] = [
  "help",
  "help-topic",
  "help-unknown",
  "hint",
];

/** What rules are checked against. */
export interface RuleContext {
  readonly world: World;
  /**
   * The player's session: its host is where paths are looked up, its user's home is `~`, and
   * its working directory is what `cwd_is` checks.
   */
  readonly session: Session;
  /** The output of the last input, as `terminalOutput` collects it; "" before the first one. */
  readonly output: string;
  /**
   * The kinds of the game commands' texts that the last input showed, in order (`gameOutputKinds`);
   * none when left out. They are not output: the texts are the game's, in the player's language.
   */
  readonly gameOutput?: readonly GameOutputKind[];
}

/** Thrown by `checkRule` and `evaluateRule` for a rule that breaks the rules of the format. */
export class InvalidRuleError extends Error {
  override name = "InvalidRuleError";
}

/** The flags of `output_matches`: Unicode, and `^` and `$` also at line breaks. */
const OUTPUT_PATTERN_FLAGS = "mu";

/** Root's credentials: rules see the whole file system, whatever the player may read. */
const ROOT = { uid: toUid(0), gid: toGid(0), groups: [toGid(0)] };

/**
 * Checks a rule and all rules inside it, and throws an InvalidRuleError for the first problem:
 *
 * - a path that is empty, relative, or starts with `~` but not with `~/` (only the player's own
 *   home may be written with `~`, so that rules never name the player);
 * - an `output_matches` pattern that is not a valid JavaScript regular expression with the `u`
 *   flag;
 * - an `all` or `any` without rules;
 * - a `game_output` rule with a kind that is not one of `GAME_OUTPUT_KINDS`.
 */
export function checkRule(rule: Rule): void {
  switch (rule.kind) {
    case "cwd_is":
    case "exists":
    case "file_exists":
    case "dir_exists":
    case "file_contains":
      checkPath(rule.path);
      return;
    case "same_content":
      rule.paths.forEach(checkPath);
      return;
    case "output_contains":
      return;
    case "output_matches":
      outputPattern(rule.pattern);
      return;
    case "game_output":
      if (!GAME_OUTPUT_KINDS.includes(rule.output)) {
        throw new InvalidRuleError(
          `"${rule.output}" is not a kind of game output; the kinds are ${GAME_OUTPUT_KINDS.join(", ")}`,
        );
      }
      return;
    case "all":
    case "any":
      if (rule.rules.length === 0) {
        throw new InvalidRuleError(`"${rule.kind}" needs at least one rule`);
      }
      rule.rules.forEach(checkRule);
      return;
    case "not":
      checkRule(rule.rule);
  }
}

/**
 * Returns whether `rule` holds in `context`:
 *
 * - Paths start at the root of the session's host; `~` is the home directory of the session's
 *   user as the user list has it (not `HOME`, which the player can change). `.` and `..` are
 *   resolved, repeated and trailing slashes do not matter. Permissions do not count: a rule
 *   sees files that the player cannot read.
 * - `cwd_is` compares the session's working directory with the path, both without `.`, `..`
 *   and repeated slashes; the directory need not exist any more.
 * - `file_contains` and `same_content` need regular files; a directory never matches.
 * - `output_contains` and `output_matches` look at the output of the last input;
 *   `output_matches` finds the pattern anywhere, with `^` and `$` also at line breaks.
 * - `game_output` holds if the last input showed a game command's text of its kind.
 * - `all` holds if every rule holds, `any` if one does, `not` if its rule does not.
 *
 * Throws an InvalidRuleError if the rule is invalid (see `checkRule`) and an Error if the
 * session's host is not part of the world or the session's user has no entry in its user list.
 */
export function evaluateRule(rule: Rule, context: RuleContext): boolean {
  checkRule(rule);
  return holds(rule, context);
}

/**
 * The output of an input as rules see it: the text that commands wrote to the terminal, standard
 * output and standard error in the order written. Screen clears do not remove earlier output,
 * and game notices are not output.
 */
export function terminalOutput(events: readonly ShellEvent[]): string {
  return events.map((event) => (event.kind === "output" ? event.text : "")).join("");
}

/** The kinds of the game commands' texts among the events of an input, in order. */
export function gameOutputKinds(events: readonly ShellEvent[]): GameOutputKind[] {
  return events.flatMap((event) => (event.kind === "game-output" ? [event.output.kind] : []));
}

function holds(rule: Rule, context: RuleContext): boolean {
  switch (rule.kind) {
    case "cwd_is":
      return (
        physical(context, resolvePath(context, rule.path)) ===
        physical(context, context.session.cwd)
      );
    case "exists":
      return nodeAt(context, rule.path) !== undefined;
    case "file_exists":
      return nodeAt(context, rule.path)?.kind === "file";
    case "dir_exists":
      return nodeAt(context, rule.path)?.kind === "directory";
    case "file_contains":
      return contentOf(context, rule.path)?.includes(rule.text) ?? false;
    case "same_content": {
      const [first, second] = rule.paths.map((path) => contentOf(context, path));
      return first !== undefined && first === second;
    }
    case "output_contains":
      return context.output.includes(rule.text);
    case "output_matches":
      return outputPattern(rule.pattern).test(context.output);
    case "game_output":
      return (context.gameOutput ?? []).includes(rule.output);
    case "all":
      return rule.rules.every((inner) => holds(inner, context));
    case "any":
      return rule.rules.some((inner) => holds(inner, context));
    case "not":
      return !holds(rule.rule, context);
  }
}

function checkPath(path: string): void {
  if (!path.startsWith("/") && path !== "~" && !path.startsWith("~/")) {
    throw new InvalidRuleError(
      `the path "${path}" must be absolute or start with "~/" (the player's home)`,
    );
  }
}

function outputPattern(pattern: string): RegExp {
  try {
    return new RegExp(pattern, OUTPUT_PATTERN_FLAGS);
  } catch (error) {
    throw new InvalidRuleError(
      `the output_matches pattern "${pattern}" is not a valid JavaScript regular expression`,
      { cause: error },
    );
  }
}

/** The absolute path of a rule path: `~` replaced by the home of the session's user. */
function resolvePath(context: RuleContext, path: string): string {
  if (!path.startsWith("~")) {
    return path;
  }
  const { session } = context;
  const user = findUserByUid(hostOf(context.world, context.session), session.credentials.uid);
  if (user === undefined) {
    throw new Error(`the session's user ${String(session.credentials.uid)} has no home`);
  }
  return user.home + path.slice(1);
}

/** The node at a rule path, or `undefined` if there is none. */
function nodeAt(context: RuleContext, path: string): FsNode | undefined {
  const found = lookup(
    hostOf(context.world, context.session).root,
    ROOT,
    "/",
    resolvePath(context, path),
  );
  return found.ok ? found.node : undefined;
}

/** The content of the regular file at a rule path, or `undefined` if there is none. */
function contentOf(context: RuleContext, path: string): string | undefined {
  const node = nodeAt(context, path);
  return node?.kind === "file" ? node.content : undefined;
}

/** `path` without symbolic links; a path that leads to no directory stays as it is written. */
function physical(context: RuleContext, path: string): string {
  const { root } = hostOf(context.world, context.session);
  return workingDirectoryPath(root, path) ?? normalize(path);
}

/** An absolute path without `.`, `..`, repeated slashes and a trailing slash. */
function normalize(path: string): string {
  const components: string[] = [];
  for (const component of path.split("/")) {
    if (component === "..") {
      components.pop();
    } else if (component !== "" && component !== ".") {
      components.push(component);
    }
  }
  return `/${components.join("/")}`;
}

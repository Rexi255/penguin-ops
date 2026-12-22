// The coreutils command `expr` 9.7: evaluates an expression whose operands and operators are its
// arguments. Integers have no size limit. `STRING : PATTERN` matches a basic regular expression
// at the start of the string and gives the text of its first group or the length of the match.
// A first group inside a repetition or an alternation is not simulated.

import type { RegisteredCommand } from "../command-registry";
import { compareNames } from "../collation";
import { translatePattern } from "../grep-pattern";
import type { CommandNotice } from "../interpreter";
import { tryHelpMessage } from "../options";
import { localeQuote } from "../quote";
import {
  compileRegex,
  type MatchBudget,
  matchBudget,
  type Matcher,
  type RegexNode,
} from "../regex";

/** The exit status of an expression that is empty or 0. */
const NULL_RESULT = 1;

/** The exit status after an expression that is not valid, `EXPR_INVALID`. */
const INVALID = 2;

class ExprError extends Error {}

/** Ends the evaluation at something the game does not simulate. */
class ExprStop extends Error {
  constructor(readonly notice: CommandNotice) {
    super(notice.key);
  }
}

export const expr: RegisteredCommand = {
  name: "expr",
  run: ({ name, args, stdout, stderr }) => {
    const [only] = args;
    if (args.length === 1 && (only === "--help" || only === "--version")) {
      return { stop: { key: "option-not-simulated", option: only } };
    }
    const words = only === "--" ? args.slice(1) : args;
    if (words.length === 0) {
      stderr(`${name}: missing operand\n${tryHelpMessage(name)}`);
      return { exitStatus: INVALID };
    }
    try {
      const value = new Expression(words).run();
      stdout(`${value}\n`);
      return { exitStatus: isNull(value) ? NULL_RESULT : 0 };
    } catch (failure) {
      if (failure instanceof ExprError) {
        stderr(`${name}: ${failure.message}\n`);
        return { exitStatus: INVALID };
      }
      if (failure instanceof ExprStop) {
        return { stop: failure.notice };
      }
      throw failure;
    }
  },
};

function isNull(value: string): boolean {
  return value === "" || /^-?0+$/u.test(value);
}

function isInteger(value: string): boolean {
  return /^-?[0-9]+$/u.test(value);
}

function toInteger(value: string): bigint {
  if (!isInteger(value)) {
    throw new ExprError("non-integer argument");
  }
  return BigInt(value);
}

const COMPARISONS: ReadonlyMap<string, (order: number) => boolean> = new Map<
  string,
  (order: number) => boolean
>([
  ["<", (order) => order < 0],
  ["<=", (order) => order <= 0],
  ["=", (order) => order === 0],
  ["==", (order) => order === 0],
  ["!=", (order) => order !== 0],
  [">=", (order) => order >= 0],
  [">", (order) => order > 0],
]);

/** Numbers compare by value if both sides are integers, everything else as text. */
function compare(left: string, right: string): number {
  if (isInteger(left) && isInteger(right)) {
    const difference = BigInt(left) - BigInt(right);
    return difference < 0n ? -1 : difference > 0n ? 1 : 0;
  }
  return left === right ? 0 : compareNames(left, right);
}

/** The recursive evaluation of coreutils' expr.c; `active` is false in a branch only read. */
class Expression {
  private position = 0;

  constructor(private readonly words: readonly string[]) {}

  run(): string {
    const value = this.or(true);
    const extra = this.words[this.position];
    if (extra !== undefined) {
      throw new ExprError(`syntax error: unexpected argument ${localeQuote(extra)}`);
    }
    return value;
  }

  /** Goes on after the next word if it is one of `candidates`. */
  private take(...candidates: readonly string[]): string | undefined {
    const word = this.words[this.position];
    if (word === undefined || !candidates.includes(word)) {
      return undefined;
    }
    this.position++;
    return word;
  }

  private requireMore(): void {
    if (this.position >= this.words.length) {
      const last = this.words[this.position - 1] ?? "";
      throw new ExprError(`syntax error: missing argument after ${localeQuote(last)}`);
    }
  }

  private or(active: boolean): string {
    let left = this.and(active);
    while (this.take("|") !== undefined) {
      const right = this.and(active && isNull(left));
      if (isNull(left)) {
        left = isNull(right) ? "0" : right;
      }
    }
    return left;
  }

  private and(active: boolean): string {
    let left = this.comparison(active);
    while (this.take("&") !== undefined) {
      const right = this.comparison(active && !isNull(left));
      if (isNull(left) || isNull(right)) {
        left = "0";
      }
    }
    return left;
  }

  private comparison(active: boolean): string {
    let left = this.sum(active);
    for (;;) {
      const test = COMPARISONS.get(this.take(...COMPARISONS.keys()) ?? "");
      if (test === undefined) {
        return left;
      }
      const right = this.sum(active);
      left = active && test(compare(left, right)) ? "1" : "0";
    }
  }

  private sum(active: boolean): string {
    let left = this.product(active);
    for (;;) {
      const operator = this.take("+", "-");
      if (operator === undefined) {
        return left;
      }
      const right = this.product(active);
      if (active) {
        const [a, b] = [toInteger(left), toInteger(right)];
        left = String(operator === "+" ? a + b : a - b);
      }
    }
  }

  private product(active: boolean): string {
    let left = this.match(active);
    for (;;) {
      const operator = this.take("*", "/", "%");
      if (operator === undefined) {
        return left;
      }
      const right = this.match(active);
      if (active) {
        const [a, b] = [toInteger(left), toInteger(right)];
        if (operator !== "*" && b === 0n) {
          throw new ExprError("division by zero");
        }
        left = String(operator === "*" ? a * b : operator === "/" ? a / b : a % b);
      }
    }
  }

  private match(active: boolean): string {
    let left = this.keyword(active);
    while (this.take(":") !== undefined) {
      const right = this.keyword(active);
      left = active ? matchPattern(left, right) : left;
    }
    return left;
  }

  private keyword(active: boolean): string {
    this.requireMore();
    switch (this.take("+", "length", "match", "index", "substr")) {
      case "+":
        this.requireMore();
        this.position++;
        return this.words[this.position - 1] ?? "";
      case "length":
        return String(Array.from(this.keyword(active)).length);
      case "match": {
        const text = this.keyword(active);
        const pattern = this.keyword(active);
        return active ? matchPattern(text, pattern) : text;
      }
      case "index": {
        const characters = Array.from(this.keyword(active));
        const wanted = Array.from(this.keyword(active));
        return String(characters.findIndex((character) => wanted.includes(character)) + 1);
      }
      case "substr": {
        const characters = Array.from(this.keyword(active));
        const [start, length] = [this.keyword(active), this.keyword(active)];
        if (!isInteger(start) || !isInteger(length) || Number(start) < 1 || Number(length) < 1) {
          return "";
        }
        const first = Number(start) - 1;
        return characters.slice(first, first + Number(length)).join("");
      }
      case undefined:
      default:
        return this.primary(active);
    }
  }

  private primary(active: boolean): string {
    if (this.take("(") !== undefined) {
      this.requireMore();
      const value = this.or(active);
      const next = this.words[this.position];
      if (next !== ")") {
        const last = this.words[this.position - 1] ?? "";
        throw new ExprError(
          next === undefined
            ? `syntax error: expecting ')' after ${localeQuote(last)}`
            : `syntax error: expecting ')' instead of ${localeQuote(next)}`,
        );
      }
      this.position++;
      return value;
    }
    if (this.take(")") !== undefined) {
      throw new ExprError("syntax error: unexpected ')'");
    }
    this.position++;
    return this.words[this.position - 1] ?? "";
  }
}

const TOO_COMPLEX: CommandNotice = { key: "complex-pattern-not-simulated" };

function hasGroup(node: RegexNode): boolean {
  switch (node.kind) {
    case "group":
      return true;
    case "sequence":
      return node.items.some(hasGroup);
    case "alternation":
      return node.branches.some(hasGroup);
    case "repeat":
      return hasGroup(node.body);
    case "character":
    case "backreference":
    case "assertion":
      return false;
  }
}

/** `STRING : PATTERN`: the text of the first group, or the number of characters that match. */
function matchPattern(text: string, pattern: string): string {
  const translated = translatePattern(pattern, "basic");
  if (!translated.ok) {
    throw new ExprError(translated.error);
  }
  const { regex } = translated;
  const characters = Array.from(text);
  const budget = matchBudget();
  const start: RegexNode = { kind: "assertion", assertion: "line-start" };
  const end = longestMatch({ kind: "sequence", items: [start, regex] }, characters, budget);
  if (!hasGroup(regex)) {
    return String(end ?? 0);
  }
  if (end === undefined) {
    return "";
  }
  const items = regex.kind === "sequence" ? regex.items : [regex];
  const index = items.findIndex(hasGroup);
  const group = items[index];
  if (group?.kind !== "group") {
    throw new ExprStop(TOO_COMPLEX);
  }
  // The parts before the group take as much as they can, then the group itself does, like in a
  // POSIX match; the parts after it must match the rest.
  const before = wholeMatcher(items.slice(0, index));
  const inside = wholeMatcher([group.body]);
  const after = wholeMatcher(items.slice(index + 1));
  for (let from = end; from >= 0; from--) {
    if (matches(before, characters.slice(0, from), budget)) {
      for (let to = end; to >= from; to--) {
        const isMatch =
          matches(inside, characters.slice(from, to), budget) &&
          matches(after, characters.slice(to, end), budget);
        if (isMatch) {
          return characters.slice(from, to).join("");
        }
      }
    }
  }
  // Only a back-reference or an anchor that looks at more than its own part gets here.
  throw new ExprStop(TOO_COMPLEX);
}

function compiled(node: RegexNode): Matcher {
  const matcher = compileRegex(node, false);
  if (matcher === "too-complex") {
    throw new ExprStop(TOO_COMPLEX);
  }
  return matcher;
}

/** Where the match of `node` ends, or `undefined` if it does not match. */
function longestMatch(
  node: RegexNode,
  characters: readonly string[],
  budget: MatchBudget,
): number | undefined {
  const found = compiled(node).search(characters, 0, budget);
  if (found === "too-complex") {
    throw new ExprStop(TOO_COMPLEX);
  }
  return found === "none" ? undefined : found.end;
}

/** A matcher for texts that `items` match from their start to their end. */
function wholeMatcher(items: readonly RegexNode[]): Matcher {
  if (items.some((item) => usesBackreference(item))) {
    throw new ExprStop(TOO_COMPLEX);
  }
  return compiled({
    kind: "sequence",
    items: [
      { kind: "assertion", assertion: "line-start" },
      ...items,
      { kind: "assertion", assertion: "line-end" },
    ],
  });
}

function usesBackreference(node: RegexNode): boolean {
  switch (node.kind) {
    case "backreference":
      return true;
    case "sequence":
      return node.items.some(usesBackreference);
    case "alternation":
      return node.branches.some(usesBackreference);
    case "repeat":
    case "group":
      return usesBackreference(node.body);
    case "character":
    case "assertion":
      return false;
  }
}

function matches(matcher: Matcher, characters: readonly string[], budget: MatchBudget): boolean {
  const found = matcher.search(characters, 0, budget, true);
  if (found === "too-complex") {
    throw new ExprStop(TOO_COMPLEX);
  }
  return found !== "none";
}

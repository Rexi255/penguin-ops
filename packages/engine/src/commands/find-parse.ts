// The command line of `find` 4.10, following `find/parser.c` and `find/tree.c`: the starting points,
// then an expression of tests, actions and options with the operators `( )`, `!`, `-a`, `-o` and `,`.
// First every word is read with its argument, then the tree is built, so an unknown test is
// reported before a missing parenthesis.
//
// The game keeps only the time of the last change of a file, so `-atime`, `-ctime` and the like are
// not simulated; neither are the actions that write to files (`-fprint`).

import { utcCalendarTime } from "../calendar";
import { hostOf, isSameInode } from "../fs-tree";
import { MAX_ID } from "../ids";
import type { CommandContext, CommandStop } from "../interpreter";
import { type PatternSyntax, translatePattern } from "../grep-pattern";
import { inodeNumber } from "../inode";
import { hasPermission } from "../permissions";
import { localeQuote } from "../quote";
import { compileRegex, matchBudget } from "../regex";
import { findGroup, findGroupByGid, findUser, findUserByUid } from "../world";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { lstatPath, statPath } from "./file-details";
import { type FindFile, TYPE_LETTERS } from "./find-file";
import { compileFnmatch } from "./find-fnmatch";
import { type FindFormat, parseFindFormat } from "./find-printf";
import { adjustMode, parseMode } from "./mode-spec";

/** A test that only looks at the file. */
export type FindTest = (file: FindFile) => boolean;

export type FindExpression =
  | {
      readonly kind: "and" | "or" | "comma";
      readonly left: FindExpression;
      readonly right: FindExpression;
    }
  | { readonly kind: "not"; readonly operand: FindExpression }
  | FindPrimary;

export type FindPrimary =
  | { readonly kind: "test"; readonly test: FindTest }
  | { readonly kind: "empty" | "ls" | "delete" | "prune" | "quit" }
  | { readonly kind: "print"; readonly end: "\n" | "\0" }
  | { readonly kind: "printf"; readonly format: FindFormat }
  | FindExec;

/** `-exec` and its relatives; with `batch`, many files go to one command (`+`). */
export interface FindExec {
  readonly kind: "exec";
  readonly command: readonly string[];
  readonly batch: boolean;
  /** `-execdir`: run in the directory of the file. */
  readonly inDirectory: boolean;
  /** `-ok`: ask before each command. */
  readonly asks: boolean;
}

/** Which symbolic links `find` follows: none (`-P`), the starting points (`-H`) or all (`-L`). */
export type FollowedLinks = "none" | "starts" | "all";

export interface FindCommandLine {
  readonly follows: FollowedLinks;
  readonly starts: readonly string[];
  readonly expression: FindExpression;
  readonly minDepth: number;
  readonly maxDepth: number;
  /** Whether a directory comes after its contents (`-depth`, `-delete`). */
  readonly depthFirst: boolean;
  readonly warnings: readonly string[];
}

/** Why `find` does not start: messages with the exit status 1, or a stop. */
export class FindFailure extends Error {
  constructor(readonly messages: readonly string[]) {
    super(messages.join("\n"));
  }
}

export class FindStop extends Error {
  constructor(readonly stop: CommandStop) {
    super("find stops");
  }
}

function fail(...messages: string[]): never {
  throw new FindFailure(messages);
}

function notSimulated(option: string): never {
  throw new FindStop({ stop: { key: "option-not-simulated", option } });
}

/** Words of the real `find` that the game does not simulate. */
const NOT_SIMULATED: ReadonlySet<string> = new Set([
  "-amin",
  "-anewer",
  "-atime",
  "-cmin",
  "-cnewer",
  "-context",
  "-ctime",
  "-daystart",
  "-files0-from",
  "-fls",
  "-fprint",
  "-fprint0",
  "-fprintf",
  "-fstype",
  "-help",
  "--help",
  "-used",
  "-version",
  "--version",
]);

/** Options that change nothing in the game, which has one file system. */
const NO_EFFECT: ReadonlySet<string> = new Set([
  "-ignore_readdir_race",
  "-mount",
  "-noignore_readdir_race",
  "-noleaf",
  "-xdev",
]);

type Operator = "(" | ")" | "!" | "and" | "or" | ",";

const OPERATORS: Readonly<Record<string, Operator>> = {
  "(": "(",
  ")": ")",
  "!": "!",
  "-not": "!",
  "-a": "and",
  "-and": "and",
  "-o": "or",
  "-or": "or",
  ",": ",",
};

/** A word of the expression with its argument, as written in `word`. */
type Token =
  | { readonly kind: "operator"; readonly operator: Operator; readonly word: string }
  | { readonly kind: "primary"; readonly primary: FindPrimary; readonly word: string };

const TRUE: FindPrimary = { kind: "test", test: () => true };
const MINUTE = 60_000;
const DAY = 86_400_000;

/** Whether `arg` starts the expression (`looks_like_expression`). */
function startsExpression(arg: string): boolean {
  return (arg.startsWith("-") && arg.length > 1) || arg === "(" || arg === "!";
}

/** Reads the arguments of `find`. Throws a `FindFailure` or a `FindStop`. */
export function parseFind(context: CommandContext): FindCommandLine {
  const { args } = context;
  let index = 0;
  let follows: FollowedLinks = "none";
  while (/^-(?:[HLP]+|O\d*)$/u.test(args[index] ?? "")) {
    const last = (args[index] ?? "").at(-1);
    if (last === "H" || last === "L" || last === "P") {
      follows = last === "H" ? "starts" : last === "L" ? "all" : "none";
    }
    index++;
  }
  if (args[index] === "-D") {
    notSimulated("-D");
  }
  if (args[index] === "--") {
    index++;
  }
  const starts: string[] = [];
  for (; index < args.length && !startsExpression(args[index] ?? ""); index++) {
    starts.push(args[index] ?? "");
  }
  const reader = new ExpressionReader(context, args.slice(index), follows);
  return reader.read(starts.length > 0 ? starts : ["."]);
}

/** A count such as `+5`, `-5` or `5`, as a test for a number. */
function comparison(text: string): ((value: number) => boolean) | undefined {
  const match = /^([-+]?)(\d+(?:\.\d+)?)$/u.exec(text);
  if (match === null) {
    return undefined;
  }
  const count = Number(match[2]);
  if (match[1] === "+") {
    return (value) => value > count;
  }
  return match[1] === "-" ? (value) => value < count : (value) => value === count;
}

class ExpressionReader {
  private index = 0;
  private readonly tokens: Token[] = [];
  private readonly warnings: string[] = [];
  private minDepth = 0;
  private maxDepth = Infinity;
  private depthFirst = false;
  private depthGiven = false;
  private hasAction = false;
  private hasDelete = false;
  private hasPrune = false;
  private regexSyntax: PatternSyntax | "emacs" = "emacs";
  /** `find` warns if its standard input is a terminal. */
  private warns: boolean;
  private firstTest: string | undefined;

  constructor(
    private readonly context: CommandContext,
    private readonly args: readonly string[],
    private follows: FollowedLinks,
  ) {
    this.warns = context.stdin.kind === "terminal";
  }

  read(starts: readonly string[]): FindCommandLine {
    while (this.index < this.args.length) {
      const word = this.args[this.index] ?? "";
      this.index++;
      const operator = OPERATORS[word];
      if (operator !== undefined) {
        this.tokens.push({ kind: "operator", operator, word });
        continue;
      }
      if (!word.startsWith("-")) {
        this.failForPath(word);
      }
      this.tokens.push({ kind: "primary", primary: this.primary(word), word });
    }
    if (this.hasDelete && this.hasPrune && !this.depthGiven) {
      fail(
        "The -delete action automatically turns on -depth, but -prune does nothing when " +
          "-depth is in effect.  If you want to carry on anyway, just explicitly use the " +
          "-depth option.",
      );
    }
    let expression: FindExpression = TRUE;
    if (this.tokens.length > 0) {
      expression = new TreeBuilder(this.tokens).build();
    }
    if (!this.hasAction) {
      expression = { kind: "and", left: expression, right: { kind: "print", end: "\n" } };
    }
    const { follows, minDepth, maxDepth, warnings } = this;
    const depthFirst = this.depthFirst || this.hasDelete;
    return { follows, starts, expression, minDepth, maxDepth, depthFirst, warnings };
  }

  /** A word that is no test: often the shell expanded a pattern that needed quotes. */
  private failForPath(word: string): never {
    const messages = [`paths must precede expression: \`${word}'`];
    const pattern = this.args[this.index - 3] ?? "";
    const { world, session } = this.context;
    if (/^-i?(?:name|path|wholename)$/u.test(pattern) && statPath(world, session, word).ok) {
      messages.push(`possible unquoted pattern after predicate \`${pattern}'?`);
    }
    return fail(...messages);
  }

  private argument(word: string): string {
    const argument = this.args[this.index];
    if (argument === undefined) {
      return fail(`missing argument to \`${word}'`);
    }
    this.index++;
    return argument;
  }

  /** A test or an action, or a global option, which is true for every file. */
  private primary(word: string): FindPrimary {
    const { firstTest } = this;
    switch (word) {
      case "-maxdepth":
      case "-mindepth": {
        const text = this.argument(word);
        if (!/^\d+$/u.test(text)) {
          fail(
            `Expected a positive decimal integer argument to ${word}, but got ${localeQuote(text)}`,
          );
        }
        if (word === "-maxdepth") {
          this.maxDepth = Number(text);
        } else {
          this.minDepth = Number(text);
        }
        this.warnAboutPosition(word);
        return TRUE;
      }
      case "-d":
      case "-depth":
        this.depthFirst = true;
        this.depthGiven = true;
        this.warnAboutPosition(word);
        return TRUE;
      case "-warn":
      case "-nowarn":
        this.warns = word === "-warn";
        return TRUE;
      case "-follow":
        this.follows = "all";
        return TRUE;
      case "-regextype":
        this.regexSyntax = regexSyntax(this.argument(word));
        return TRUE;
      default:
        break;
    }
    if (NO_EFFECT.has(word)) {
      return TRUE;
    }
    if (NOT_SIMULATED.has(word)) {
      notSimulated(word);
    }
    this.firstTest = firstTest ?? word;
    return this.action(word) ?? { kind: "test", test: this.test(word) };
  }

  private warnAboutPosition(word: string): void {
    if (this.warns && this.firstTest !== undefined) {
      this.warnings.push(
        `warning: you have specified the global option ${word} after the argument ` +
          `${this.firstTest}, but global options are not positional, i.e., ${word} affects ` +
          "tests specified before it as well as those specified after it.  Please specify " +
          "global options before other arguments.",
      );
    }
  }

  /** An action or `-empty`, which can write messages; `undefined` for a test. */
  private action(word: string): FindPrimary | undefined {
    switch (word) {
      case "-empty":
        return { kind: "empty" };
      case "-prune":
        this.hasPrune = true;
        return { kind: "prune" };
      case "-print":
      case "-print0":
        this.hasAction = true;
        return { kind: "print", end: word === "-print" ? "\n" : "\0" };
      case "-ls":
      case "-quit":
        this.hasAction = true;
        return { kind: word === "-ls" ? "ls" : "quit" };
      case "-delete":
        this.hasAction = true;
        this.hasDelete = true;
        return { kind: "delete" };
      case "-printf": {
        this.hasAction = true;
        const format = parseFindFormat(this.argument(word));
        if (format === "not-simulated") {
          return notSimulated(word);
        }
        this.warnings.push(...format.warnings);
        return { kind: "printf", format };
      }
      case "-exec":
      case "-execdir":
      case "-ok":
      case "-okdir":
        this.hasAction = true;
        return this.exec(word);
      default:
        return undefined;
    }
  }

  /** The command of `-exec` up to `;`, or up to a `+` right after `{}`. */
  private exec(word: string): FindExec {
    const asks = word.startsWith("-ok");
    const inDirectory = word.endsWith("dir");
    const command: string[] = [];
    for (;;) {
      const arg = this.argument(word);
      const batch = arg === "+" && !asks && command.at(-1) === "{}";
      if (arg !== ";" && !batch) {
        command.push(arg);
        continue;
      }
      if (command.length === 0 || (batch && command.length === 1)) {
        fail(`missing argument to \`${word}'`);
      }
      if (batch) {
        command.pop();
        if (command.some((part) => part.includes("{}"))) {
          fail(`only one instance of {} is supported with ${word} ... +`);
        }
        if (inDirectory) {
          notSimulated(`${word} ... {} +`);
        }
      }
      return { kind: "exec", command, batch, inDirectory, asks };
    }
  }

  private test(word: string): FindTest {
    const { world, session } = this.context;
    const { credentials } = session;
    const host = hostOf(world, session);
    switch (word) {
      case "-true":
        return () => true;
      case "-false":
        return () => false;
      case "-readable":
        return ({ node }) => hasPermission(node, credentials, "read");
      case "-writable":
        return ({ node }) => hasPermission(node, credentials, "write");
      case "-executable":
        return ({ node }) => hasPermission(node, credentials, "execute");
      case "-nouser":
        return ({ status }) => findUserByUid(host, status.owner) === undefined;
      case "-nogroup":
        return ({ status }) => findGroupByGid(host, status.group) === undefined;
      case "-name":
      case "-iname":
        return this.nameTest(word);
      case "-path":
      case "-wholename":
      case "-ipath":
      case "-iwholename": {
        const matches = compileFnmatch(this.argument(word), word.startsWith("-i"));
        return ({ path }) => matches(path);
      }
      case "-lname":
      case "-ilname": {
        const matches = compileFnmatch(this.argument(word), word === "-ilname");
        return ({ node }) => node.kind === "symlink" && matches(node.target);
      }
      case "-regex":
      case "-iregex":
        return this.regexTest(this.argument(word), word === "-iregex");
      case "-type":
      case "-xtype":
        return typeTest(word, this.argument(word));
      case "-size":
        return sizeTest(this.argument(word));
      case "-perm":
        return permissionTest(this.argument(word));
      case "-links":
      case "-inum":
      case "-uid":
      case "-gid":
      case "-mmin":
      case "-mtime":
        return this.numberTest(word, this.argument(word));
      case "-user": {
        const text = this.argument(word);
        const uid = findUser(host, text)?.uid ?? numericId(text);
        if (uid === undefined) {
          fail(`invalid user name or UID argument to -user: ${localeQuote(text)}`);
        }
        return ({ status }) => status.owner === uid;
      }
      case "-group": {
        const text = this.argument(word);
        const gid = findGroup(host, text)?.gid ?? numericId(text);
        if (gid === undefined) {
          fail(`invalid group name or GID argument to -group: ${localeQuote(text)}`);
        }
        return ({ status }) => status.group === gid;
      }
      case "-newer":
      case "-newermm": {
        const { node } = this.reference(this.argument(word));
        return ({ status }) => status.mtime > node.mtime;
      }
      case "-samefile": {
        const { node: other, path } = this.reference(this.argument(word));
        return ({ canonicalPath, node }) => canonicalPath === path || isSameInode(node, other);
      }
      case "-newermt": {
        const time = parseTime(this.argument(word)) ?? notSimulated(word);
        return ({ status }) => status.mtime > time;
      }
      default:
        if (/^-newer[aBcmt][aBcmt]$/u.test(word)) {
          notSimulated(word);
        }
        return fail(`unknown predicate \`${word}'`);
    }
  }

  /** The tests that compare a number of the file with `n`, `+n` (more) or `-n` (less). */
  private numberTest(
    word: "-links" | "-inum" | "-uid" | "-gid" | "-mmin" | "-mtime",
    text: string,
  ): FindTest {
    const test = comparison(text);
    if (test === undefined) {
      return fail(`invalid argument \`${text}' to \`${word}'`);
    }
    const now = this.context.clock.now();
    switch (word) {
      case "-links":
        return ({ status }) => test(status.links);
      case "-inum":
        return ({ canonicalPath, node }) => test(inodeNumber(node, canonicalPath));
      case "-uid":
        return ({ status }) => test(status.owner);
      case "-gid":
        return ({ status }) => test(status.group);
      case "-mmin":
        // The age counts to the end of the minute for `n`, exactly for `+n` and `-n`.
        return /^[-+]/u.test(text)
          ? ({ status }) => test((now - status.mtime) / MINUTE)
          : ({ status }) => test(Math.floor((now - status.mtime) / MINUTE) + 1);
      case "-mtime":
        return ({ status }) => test(Math.floor((now - status.mtime) / DAY));
    }
  }

  /** The file that a test compares with. */
  private reference(file: string) {
    const find = this.follows === "none" ? lstatPath : statPath;
    const found = find(this.context.world, this.context.session, file);
    return found.ok ? found : fail(`${localeQuote(file)}: ${LOOKUP_ERROR_MESSAGES[found.error]}`);
  }

  private nameTest(word: string): FindTest {
    const pattern = this.argument(word);
    if (this.warns && pattern.includes("/") && pattern !== "/") {
      const instead = word === "-name" ? "-wholename" : "-iwholename";
      this.warnings.push(
        `warning: ${localeQuote(word)} matches against basenames only, but the given pattern ` +
          "contains a directory separator (‘/’), thus the expression will evaluate to false all " +
          `the time.  Did you mean ${localeQuote(instead)}?`,
      );
    }
    const matches = compileFnmatch(pattern, word === "-iname");
    return ({ base }) => matches(base);
  }

  /** `-regex` has to match the whole path. */
  private regexTest(pattern: string, ignoreCase: boolean): FindTest {
    const emacs = this.regexSyntax === "emacs";
    const translated = translatePattern(
      emacs ? emacsToBasic(pattern) : pattern,
      this.regexSyntax === "emacs" ? "basic" : this.regexSyntax,
    );
    if (!translated.ok) {
      fail(`failed to compile regular expression '${pattern}': ${translated.error}`);
    }
    const tooComplex: CommandStop = { stop: { key: "complex-pattern-not-simulated" } };
    const matcher = compileRegex(
      {
        kind: "sequence",
        items: [
          { kind: "assertion", assertion: "line-start" },
          translated.regex,
          { kind: "assertion", assertion: "line-end" },
        ],
      },
      ignoreCase,
    );
    if (matcher === "too-complex") {
      throw new FindStop(tooComplex);
    }
    const budget = matchBudget();
    return ({ path }) => {
      const result = matcher.search(Array.from(path), 0, budget, true);
      if (result === "too-complex") {
        throw new FindStop(tooComplex);
      }
      return result !== "none";
    };
  }
}

function numericId(text: string): number | undefined {
  const id = /^\d+$/u.test(text) ? Number(text) : Number.NaN;
  return id <= MAX_ID ? id : undefined;
}

function regexSyntax(name: string): PatternSyntax | "emacs" {
  switch (name) {
    case "emacs":
    case "findutils-default":
      return "emacs";
    case "ed":
    case "sed":
    case "grep":
    case "posix-basic":
      return "basic";
    case "egrep":
    case "posix-egrep":
    case "posix-extended":
      return "extended";
    default:
      return notSimulated(`-regextype ${name}`);
  }
}

/**
 * An expression in Emacs syntax, the default of `find`, as a basic one: `+` and `?` repeat without a
 * backslash and are ordinary with one, and there are no intervals.
 */
function emacsToBasic(pattern: string): string {
  return pattern.replace(
    /\[\^?\]?(?:\[:[a-z]+:\]|[^\]])*\]|\\([^])|[+?]/gu,
    (part, escaped: string | undefined) => {
      if (part === "+" || part === "?") {
        return `\\${part}`;
      }
      return escaped !== undefined && "+?{}".includes(escaped) ? `[${escaped}]` : part;
    },
  );
}

function typeTest(word: string, text: string): FindTest {
  const letters = text.split(",");
  for (const letter of letters) {
    if (letter === "") {
      fail(`Arguments to ${word} should contain at least one letter`);
    }
    if (!"bcdpflsD".includes(letter.charAt(0))) {
      fail(`Unknown argument to ${word}: ${letter.charAt(0)}`);
    }
    if (letter.length > 1) {
      fail(`Must separate multiple arguments to ${word} using: ','`);
    }
  }
  return word === "-xtype"
    ? // A missing target counts as a link, so `-xtype l` finds broken links; a loop is nothing.
      ({ otherType }) => letters.includes(otherType() === "N" ? "l" : otherType())
    : ({ status }) => letters.includes(TYPE_LETTERS[status.kind]);
}

/** The units of `-size` in bytes; without a letter, blocks of 512 bytes. */
const SIZE_UNITS: Readonly<Record<string, number>> = {
  "": 512,
  b: 512,
  c: 1,
  w: 2,
  k: 1024,
  M: 1024 ** 2,
  G: 1024 ** 3,
};

/** `-size n`: the size in units, rounded up. */
function sizeTest(text: string): FindTest {
  if (text === "") {
    fail("invalid null argument to -size");
  }
  const suffix = Array.from(text).at(-1) ?? "";
  if (!/\d/u.test(suffix) && !(suffix in SIZE_UNITS)) {
    fail(`invalid -size type \`${suffix}'`);
  }
  const match = /^([-+]?\d+)([^]?)$/u.exec(text);
  const test = comparison(match?.[1] ?? "");
  if (match === null || test === undefined) {
    return fail(`Invalid argument \`${text}' to -size`);
  }
  const unit = SIZE_UNITS[match[2] ?? ""] ?? 1;
  return ({ status }) => test(Math.ceil(status.size / unit));
}

/** `-perm MODE` (exactly), `-perm -MODE` (at least) and `-perm /MODE` (any of the bits). */
function permissionTest(text: string): FindTest {
  const prefix = /^[-/]/u.exec(text)?.[0];
  const changes = parseMode(prefix === undefined ? text : text.slice(1));
  if (changes === undefined) {
    return fail(`invalid mode ${localeQuote(text)}`);
  }
  return ({ status }) => {
    const wanted = adjustMode(0, status.kind === "directory", 0, changes);
    if (prefix === "/") {
      return wanted === 0 || (status.mode & wanted) !== 0;
    }
    return (prefix === "-" ? status.mode & wanted : status.mode) === wanted;
  };
}

/**
 * The time of `-newermt`: `2026-12-22`, also with a time of day, or `@SECONDS`. `undefined` for the
 * many other forms that the real command understands.
 */
function parseTime(text: string): number | undefined {
  const seconds = /^@(\d+)$/u.exec(text)?.[1];
  if (seconds !== undefined) {
    return Number(seconds) * 1000;
  }
  const match = /^(\d{4})-(\d\d)-(\d\d)(?:[ T](\d\d):(\d\d)(?::(\d\d))?)?$/u.exec(text);
  if (match === null) {
    return undefined;
  }
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0] = match
    .slice(1)
    .map((part: string | undefined) => Number(part ?? 0));
  const time = Date.UTC(year, month - 1, day, hour, minute, second);
  const calendar = utcCalendarTime(time);
  // A date such as 2026-02-30 would move to the next month.
  return calendar.month === month && calendar.day === day && calendar.hour === hour
    ? time
    : undefined;
}

/** Builds the tree of the tokens like `get_expr`: `!` binds most, then `-a`, `-o` and `,`. */
class TreeBuilder {
  private index = 0;

  constructor(private readonly tokens: readonly Token[]) {}

  build(): FindExpression {
    const expression = this.list();
    if (this.index < this.tokens.length) {
      fail("you have too many ')'");
    }
    return expression;
  }

  private operator(): Operator | undefined {
    const token = this.tokens[this.index];
    return token?.kind === "operator" ? token.operator : undefined;
  }

  private list(): FindExpression {
    let left = this.alternatives();
    while (this.operator() === ",") {
      this.index++;
      left = { kind: "comma", left, right: this.alternatives() };
    }
    return left;
  }

  private alternatives(): FindExpression {
    let left = this.conjunction();
    while (this.operator() === "or") {
      this.index++;
      left = { kind: "or", left, right: this.conjunction() };
    }
    return left;
  }

  private conjunction(): FindExpression {
    let left = this.unary();
    for (;;) {
      const operator = this.operator();
      if (operator === "and") {
        this.index++;
      } else if (this.index >= this.tokens.length || [")", "or", ","].includes(operator ?? "")) {
        return left;
      }
      left = { kind: "and", left, right: this.unary() };
    }
  }

  private unary(): FindExpression {
    const previous = this.tokens[this.index - 1];
    const token = this.tokens[this.index];
    if (token === undefined) {
      return fail(
        previous?.word === "("
          ? "invalid expression; expected to find a ')' but didn't see one.  Perhaps you need " +
              "an extra predicate after '('"
          : `expected an expression after '${previous?.word ?? ""}'`,
      );
    }
    this.index++;
    if (token.kind === "primary") {
      return token.primary;
    }
    switch (token.operator) {
      case "!":
        return { kind: "not", operand: this.unary() };
      case "(": {
        const expression = this.list();
        if (this.operator() !== ")") {
          fail("invalid expression; I was expecting to find a ')' somewhere but did not see one.");
        }
        this.index++;
        return expression;
      }
      case ")":
        if (previous?.word === "(") {
          return fail("invalid expression; empty parentheses are not allowed.");
        }
        return fail(
          previous?.kind === "operator"
            ? `expected an expression between '${previous.word}' and ')'`
            : "invalid expression; you have too many ')'",
        );
      case "and":
      case "or":
      case ",":
        return fail(
          "invalid expression; you have used a binary operator " +
            `'${token.word}' with nothing before it.`,
        );
    }
  }
}

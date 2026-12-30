// GNU grep 3.11 (ADR 0064), following `src/grep.c`. grep prints the lines of its files (or of
// standard input) that match one of its patterns. Patterns are basic regular expressions (`-G`,
// the default), extended ones (`-E`) or fixed strings (`-F`), translated in `grep-pattern.ts`.
// `-i` ignores case, `-v` selects the lines that do not match, `-w` and `-x` match whole words or
// lines, `-n` numbers the lines, `-c` counts them, `-l` and `-L` list files, `-q` only sets the
// exit status, `-s` hides messages about files, `-H` and `-h` decide about file names in front
// of the lines, and `-r` searches directories, of which `--include` and `--exclude` choose the files
// (`grep-files.ts`). `-o` writes only what matches, `-A`, `-B` and `-C` add lines of context
// (`grep-output.ts`), `-m` stops after some lines, and `-f` reads patterns from a file (ADR 0190).
// The exit status is 0 if a line was selected, 1 if
// none was, and 2 after an error. The game's matcher (`regex.ts`, ADR 0171) never takes
// exponential time; a pattern too large for it, or a search that needs more steps than its
// budget, stops the input with a game notice.

import { type CommandInvocation, defineCommand } from "../command-registry";
import { openDirectory, openForReading } from "../fs-read";
import { literalPattern, type PatternSyntax, translatePattern } from "../grep-pattern";
import type { CommandContext, CommandResult } from "../interpreter";
import { lookup } from "../lookup";
import type { ParsedOption } from "../options";
import {
  compilePosixRegex,
  compileRegex,
  type MatchBudget,
  matchBudget,
  type Matcher,
  type PosixMatcher,
  type RegexNode,
} from "../regex";
import { hostOf } from "../fs-tree";
import { encodeUtf8 } from "../utf8";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { statPath } from "./file-details";
import { fileNameConcat } from "./file-names";
import { FileSelection } from "./grep-files";
import { FileOutput, GrepOutput, type LineFormat, type MatchedPart } from "./grep-output";

/** The assertions around a pattern for `-x` and `-w`. */
const LINE_START: RegexNode = { kind: "assertion", assertion: "line-start" };
const LINE_END: RegexNode = { kind: "assertion", assertion: "line-end" };
const NO_WORD_BEFORE: RegexNode = { kind: "assertion", assertion: "no-word-before" };
const NO_WORD_AFTER: RegexNode = { kind: "assertion", assertion: "no-word-after" };

/** grep's exit statuses. */
const SELECTED = 0;
const NONE_SELECTED = 1;
const TROUBLE = 2;

/** The name of standard input in output and messages. */
const STDIN_NAME = "(standard input)";

type GrepOption =
  | "basic-regexp"
  | "extended-regexp"
  | "fixed-strings"
  | "perl-regexp"
  | "after-context"
  | "before-context"
  | "binary-files"
  | "byte-offset"
  | "context"
  | "color"
  | "count"
  | "devices"
  | "directories"
  | "exclude"
  | "exclude-from"
  | "exclude-dir"
  | "file"
  | "files-with-matches"
  | "files-without-match"
  | "group-separator"
  | "help"
  | "include"
  | "ignore-case"
  | "no-ignore-case"
  | "initial-tab"
  | "label"
  | "line-buffered"
  | "line-number"
  | "line-regexp"
  | "max-count"
  | "no-filename"
  | "no-group-separator"
  | "no-messages"
  | "null"
  | "null-data"
  | "only-matching"
  | "quiet"
  | "recursive"
  | "dereference-recursive"
  | "regexp"
  | "invert-match"
  | "text"
  | "binary"
  | "unix-byte-offsets"
  | "version"
  | "with-filename"
  | "word-regexp"
  | "without-match"
  | "matcher"
  | "context-digit";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** The options that go into directories; the last one says whether grep follows symbolic links. */
const RECURSION: ReadonlySet<GrepOption> = new Set(["recursive", "dereference-recursive"]);

/** The options with a number of context lines. */
const CONTEXT_LENGTHS: ReadonlySet<GrepOption> = new Set([
  "after-context",
  "before-context",
  "context",
]);

/** How grep treats a file with a NUL byte, by the argument of `--binary-files`. */
type BinaryFiles = "binary" | "text" | "without-match";
const BINARY_FILES: Readonly<Record<string, BinaryFiles>> = {
  binary: "binary",
  text: "text",
  "without-match": "without-match",
};

/** The arguments of `--color` that turn colours off. */
const WITHOUT_COLOR: ReadonlySet<string> = new Set(["never", "no", "none"]);

const DEFAULT_GROUP_SEPARATOR = "--";

/** The options that choose how patterns are read. */
const MATCHERS: ReadonlySet<GrepOption> = new Set([
  "basic-regexp",
  "extended-regexp",
  "fixed-strings",
  "perl-regexp",
  "matcher",
]);

export const grep = defineCommand<GrepOption>({
  name: "grep",
  // The `long_options` of grep 3.11, then the short options without a long name.
  options: [
    { id: "basic-regexp", short: "G", long: "basic-regexp", argument: "none" },
    { id: "extended-regexp", short: "E", long: "extended-regexp", argument: "none" },
    { id: "fixed-strings", long: "fixed-regexp", argument: "none" },
    { id: "fixed-strings", short: "F", long: "fixed-strings", argument: "none" },
    { id: "perl-regexp", short: "P", long: "perl-regexp", argument: "none" },
    { id: "after-context", short: "A", long: "after-context", argument: "required" },
    { id: "before-context", short: "B", long: "before-context", argument: "required" },
    { id: "binary-files", long: "binary-files", argument: "required" },
    { id: "byte-offset", short: "b", long: "byte-offset", argument: "none" },
    { id: "context", short: "C", long: "context", argument: "required" },
    { id: "color", long: "color", argument: "optional" },
    { id: "color", long: "colour", argument: "optional" },
    { id: "count", short: "c", long: "count", argument: "none" },
    { id: "devices", short: "D", long: "devices", argument: "required" },
    { id: "directories", short: "d", long: "directories", argument: "required" },
    { id: "exclude", long: "exclude", argument: "required" },
    { id: "exclude-from", long: "exclude-from", argument: "required" },
    { id: "exclude-dir", long: "exclude-dir", argument: "required" },
    { id: "file", short: "f", long: "file", argument: "required" },
    { id: "files-with-matches", short: "l", long: "files-with-matches", argument: "none" },
    { id: "files-without-match", short: "L", long: "files-without-match", argument: "none" },
    { id: "group-separator", long: "group-separator", argument: "required" },
    { id: "help", long: "help", argument: "none" },
    { id: "include", long: "include", argument: "required" },
    { id: "ignore-case", short: "i", long: "ignore-case", argument: "none" },
    { id: "no-ignore-case", long: "no-ignore-case", argument: "none" },
    { id: "initial-tab", short: "T", long: "initial-tab", argument: "none" },
    { id: "label", long: "label", argument: "required" },
    { id: "line-buffered", long: "line-buffered", argument: "none" },
    { id: "line-number", short: "n", long: "line-number", argument: "none" },
    { id: "line-regexp", short: "x", long: "line-regexp", argument: "none" },
    { id: "max-count", short: "m", long: "max-count", argument: "required" },
    { id: "no-filename", short: "h", long: "no-filename", argument: "none" },
    { id: "no-group-separator", long: "no-group-separator", argument: "none" },
    { id: "no-messages", short: "s", long: "no-messages", argument: "none" },
    { id: "null", short: "Z", long: "null", argument: "none" },
    { id: "null-data", short: "z", long: "null-data", argument: "none" },
    { id: "only-matching", short: "o", long: "only-matching", argument: "none" },
    { id: "quiet", short: "q", long: "quiet", argument: "none" },
    { id: "recursive", short: "r", long: "recursive", argument: "none" },
    { id: "dereference-recursive", short: "R", long: "dereference-recursive", argument: "none" },
    { id: "regexp", short: "e", long: "regexp", argument: "required" },
    { id: "invert-match", short: "v", long: "invert-match", argument: "none" },
    { id: "quiet", long: "silent", argument: "none" },
    { id: "text", short: "a", long: "text", argument: "none" },
    { id: "binary", short: "U", long: "binary", argument: "none" },
    { id: "unix-byte-offsets", short: "u", long: "unix-byte-offsets", argument: "none" },
    { id: "version", short: "V", long: "version", argument: "none" },
    { id: "with-filename", short: "H", long: "with-filename", argument: "none" },
    { id: "word-regexp", short: "w", long: "word-regexp", argument: "none" },
    { id: "without-match", short: "I", argument: "none" },
    { id: "matcher", short: "X", argument: "required" },
    { id: "ignore-case", short: "y", argument: "none" },
    ...DIGITS.map((digit) => ({
      id: "context-digit" as const,
      short: digit,
      argument: "none" as const,
    })),
  ],
  simulated: [
    "after-context",
    "before-context",
    "binary",
    "binary-files",
    "byte-offset",
    "color",
    "context",
    "context-digit",
    "exclude",
    "exclude-dir",
    "file",
    "group-separator",
    "include",
    "initial-tab",
    "label",
    "line-buffered",
    "max-count",
    "no-group-separator",
    "null",
    "only-matching",
    "text",
    "without-match",
    "basic-regexp",
    "extended-regexp",
    "fixed-strings",
    "count",
    "files-with-matches",
    "files-without-match",
    "ignore-case",
    "no-ignore-case",
    "line-number",
    "line-regexp",
    "no-filename",
    "no-messages",
    "quiet",
    "recursive",
    "dereference-recursive",
    "regexp",
    "invert-match",
    "with-filename",
    "word-regexp",
  ],
  usageErrorStatus: TROUBLE,
  checkOption: (option, before) => {
    const message = optionError(option, before);
    return message === undefined ? undefined : { message, tryHelp: false };
  },
  usageErrorNote: (context) => usageLine(context),
  run: (invocation) => new Grep(invocation).run(),
});

/** The message for an option that grep refuses. */
function optionError(
  { id, argument = "" }: ParsedOption<GrepOption>,
  before: readonly ParsedOption<GrepOption>[],
): string | undefined {
  if (MATCHERS.has(id)) {
    const earlier = before.findLast((other) => MATCHERS.has(other.id));
    return earlier === undefined || earlier.id === id
      ? undefined
      : "conflicting matchers specified";
  }
  if (CONTEXT_LENGTHS.has(id)) {
    return /^\s*(?:\+?\d+|-0+)$/u.test(argument)
      ? undefined
      : `${argument}: invalid context length argument`;
  }
  if (id === "max-count") {
    return /^\s*[-+]?\d+$/u.test(argument) ? undefined : "invalid max count";
  }
  if (id === "binary-files") {
    return Object.hasOwn(BINARY_FILES, argument) ? undefined : "unknown binary-files type";
  }
  return undefined;
}

function usageLine(context: CommandContext): string {
  return `Usage: ${context.name} [OPTION]... PATTERNS [FILE]...\n`;
}

/** One input of grep: the name it shows, its text, and the canonical path of a file. */
interface GrepInput {
  readonly name: string;
  readonly text: string;
  readonly path?: string;
  /** The size in bytes, if grep can know it. */
  readonly size: number | undefined;
}

/** grep found a selected line with `-q` and exits at once. */
class QuietMatch extends Error {
  constructor() {
    super("grep -q found a line");
  }
}

/** The file of `-f` cannot be read. */
class PatternFileError extends Error {}

/** A pattern is too large for the game's matcher, or a search ran out of its budget. */
class PatternTooComplex extends Error {
  constructor() {
    super("the pattern is too complex for the game");
  }
}

/** grep reached the terminal as standard input, which the game cannot read. */
class TerminalInput extends Error {
  constructor() {
    super("grep reads the terminal");
  }
}

/** The settings of one run, from the options. */
interface GrepSettings {
  readonly syntax: PatternSyntax | "fixed";
  readonly ignoreCase: boolean;
  readonly invert: boolean;
  readonly words: boolean;
  readonly lines: boolean;
  readonly format: LineFormat;
  readonly count: boolean;
  /** `-m`: the most lines to select in each file. */
  readonly maxCount: number;
  readonly binaryFiles: BinaryFiles;
  readonly list: "none" | "matching" | "nonmatching";
  readonly quiet: boolean;
  readonly suppressErrors: boolean;
  readonly recursive: boolean;
  /** `-R`: also follow the symbolic links below the operands. */
  readonly followsLinks: boolean;
  readonly filenames: "always" | "never" | "default";
}

function grepSettings(options: readonly ParsedOption<GrepOption>[]): GrepSettings {
  let syntax: GrepSettings["syntax"] = "basic";
  let ignoreCase = false;
  let list: GrepSettings["list"] = "none";
  let filenames: GrepSettings["filenames"] = "default";
  const has = (id: GrepOption): boolean => options.some((option) => option.id === id);
  for (const option of options) {
    const id = option.id;
    if (id === "basic-regexp" || id === "extended-regexp") {
      syntax = id === "basic-regexp" ? "basic" : "extended";
    } else if (id === "fixed-strings") {
      syntax = "fixed";
    } else if (id === "ignore-case" || id === "no-ignore-case") {
      ignoreCase = id === "ignore-case";
    } else if (id === "files-with-matches" || id === "files-without-match") {
      list = id === "files-with-matches" ? "matching" : "nonmatching";
    } else if (id === "with-filename" || id === "no-filename") {
      filenames = id === "with-filename" ? "always" : "never";
    }
  }
  const maxCount = options.findLast(({ id }) => id === "max-count")?.argument;
  const quiet = has("quiet");
  return {
    syntax,
    ignoreCase,
    invert: has("invert-match"),
    words: has("word-regexp"),
    lines: has("line-regexp"),
    format: lineFormat(options),
    // A negative number is no limit.
    maxCount: maxCount === undefined || Number(maxCount) < 0 ? Infinity : Number(maxCount),
    binaryFiles: binaryFiles(options),
    // -q overrides -l and -L, which in turn override -c.
    count: has("count") && !quiet && list === "none",
    list: quiet ? "none" : list,
    quiet,
    suppressErrors: has("no-messages"),
    recursive: has("recursive") || has("dereference-recursive"),
    followsLinks: options.findLast(({ id }) => RECURSION.has(id))?.id === "dereference-recursive",
    filenames,
  };
}

/** The lines of `text`; a line break at the end starts no further one. */
function linesOf(text: string): readonly string[] {
  const lines = text.split("\n");
  if (lines.at(-1) === "") {
    lines.pop();
  }
  return lines;
}

function binaryFiles(options: readonly ParsedOption<GrepOption>[]): BinaryFiles {
  let type: BinaryFiles = "binary";
  for (const { id, argument } of options) {
    if (id === "text") {
      type = "text";
    } else if (id === "without-match") {
      type = "without-match";
    } else if (id === "binary-files") {
      type = BINARY_FILES[argument ?? ""] ?? type;
    }
  }
  return type;
}

function lineFormat(options: readonly ParsedOption<GrepOption>[]): LineFormat {
  const has = (id: GrepOption): boolean => options.some((option) => option.id === id);
  let digits = "";
  let context: number | undefined;
  let before: number | undefined;
  let after: number | undefined;
  let groupSeparator: string | undefined = DEFAULT_GROUP_SEPARATOR;
  for (const { id, name, argument } of options) {
    // `-12` is two options of one digit each.
    digits = id === "context-digit" ? digits + name.slice(1) : "";
    if (id === "context-digit") {
      context = Number(digits);
    } else if (id === "context") {
      context = Number(argument);
    } else if (id === "before-context") {
      before = Number(argument);
    } else if (id === "after-context") {
      after = Number(argument);
    } else if (id === "group-separator") {
      groupSeparator = argument;
    } else if (id === "no-group-separator") {
      groupSeparator = undefined;
    }
  }
  return {
    lineNumbers: has("line-number"),
    byteOffsets: has("byte-offset"),
    initialTab: has("initial-tab"),
    nullAfterName: has("null"),
    onlyMatching: has("only-matching"),
    // `-C` only counts for the side that has no option of its own.
    before: before ?? context,
    after: after ?? context,
    groupSeparator,
  };
}

/** One run of grep. */
class Grep {
  private readonly settings: GrepSettings;
  private readonly selection: FileSelection;
  private readonly output: GrepOutput;
  /** The name of standard input in the output. */
  private readonly stdinName: string;
  /** Whether `-f -` has read standard input. */
  private stdinIsRead = false;
  private matchers: readonly Matcher[] = [];
  /** For `-o`: matchers that find the longest match, which "does the line match" does not need. */
  private longestMatchers: readonly PosixMatcher[] = [];
  /** The steps left for matching, shared by every line grep searches. */
  private readonly budget: MatchBudget = matchBudget();
  /** Whether an error happened, which makes the exit status 2. */
  private errorSeen = false;
  /** Whether grep has selected a line in any file. */
  private selectedAny = false;
  private showNames = false;
  /** Whether no file name is shown before the first "./" with `-r` and no operands. */
  private omitDotSlash = false;

  constructor(private readonly invocation: CommandInvocation<GrepOption>) {
    const { options, stdout } = invocation;
    this.settings = grepSettings(options);
    this.selection = new FileSelection(options);
    this.output = new GrepOutput(this.settings.format, stdout, (line) => this.matchedParts(line));
    this.stdinName = options.findLast(({ id }) => id === "label")?.argument ?? STDIN_NAME;
  }

  run(): CommandResult {
    const { options } = this.invocation;
    const color = options.find(
      ({ id, argument }) => id === "color" && !WITHOUT_COLOR.has(argument ?? ""),
    );
    if (color !== undefined) {
      return { stop: { key: "option-not-simulated", option: color.name } };
    }
    try {
      return this.search(this.patternsFromOptions());
    } catch (failure) {
      if (failure instanceof PatternFileError) {
        this.message(failure.message);
        return { exitStatus: TROUBLE };
      }
      if (failure instanceof QuietMatch) {
        return { exitStatus: SELECTED };
      }
      if (failure instanceof TerminalInput) {
        return { stop: { key: "terminal-input-not-simulated" } };
      }
      if (failure instanceof PatternTooComplex) {
        return { stop: { key: "complex-pattern-not-simulated" } };
      }
      throw failure;
    }
  }

  /** The patterns of `-e` and `-f` in their order; `undefined` without these options. */
  private patternsFromOptions(): readonly string[] | undefined {
    const options = this.invocation.options.filter(({ id }) => id === "regexp" || id === "file");
    return options.length === 0
      ? undefined
      : options.flatMap(({ id, argument = "" }) =>
          id === "regexp" ? argument.split("\n") : linesOf(this.patternFile(argument)),
        );
  }

  /** The text of the file of `-f`, or of standard input for `-`. */
  private patternFile(path: string): string {
    const { world, session, stdin } = this.invocation;
    if (path === "-") {
      if (stdin.kind === "terminal") {
        throw new TerminalInput();
      }
      const text = stdin.kind === "text" && !this.stdinIsRead ? stdin.text : "";
      this.stdinIsRead = true;
      return text;
    }
    const opened = openForReading(world, session, path);
    if (!opened.ok) {
      throw new PatternFileError(`${path}: ${LOOKUP_ERROR_MESSAGES[opened.error]}`);
    }
    if (opened.opened.kind === "directory") {
      throw new PatternFileError(`${path}: Is a directory`);
    }
    return opened.opened.content;
  }

  /** Searches the operands, of which the first is the pattern if no option gives one. */
  private search(optionPatterns: readonly string[] | undefined): CommandResult {
    const { name } = this.invocation;
    let operands = [...this.invocation.operands];
    let patterns = optionPatterns;
    if (patterns === undefined) {
      const first = operands.shift();
      if (first === undefined) {
        this.invocation.stderr(
          `${usageLine(this.invocation)}Try '${name} --help' for more information.\n`,
        );
        return { exitStatus: TROUBLE };
      }
      patterns = first.split("\n");
    }
    const compiled = this.compile(patterns);
    if (compiled === "too-complex") {
      return { stop: { key: "complex-pattern-not-simulated" } };
    }
    if (!compiled) {
      return { exitStatus: TROUBLE };
    }
    const { invert, lines, words, list, maxCount } = this.settings;
    // "If it is easy to see that matching cannot succeed", grep reads nothing.
    // Without a pattern, from an empty file, no line matches; an empty pattern matches every line.
    const selectsNothing =
      patterns.length === 0
        ? !invert
        : invert && !lines && !words && patterns.every((pattern) => pattern === "");
    const isHopeless = maxCount === 0 || selectsNothing;
    if (isHopeless && list !== "nonmatching") {
      return { exitStatus: NONE_SELECTED };
    }
    const explicitNames = this.settings.filenames;
    let recursiveDefault = false;
    if (operands.length === 0) {
      if (this.settings.recursive) {
        operands = ["."];
        this.omitDotSlash = true;
      } else {
        operands = ["-"];
      }
    }
    if (explicitNames === "default") {
      if (this.invocation.operands.length - (optionPatterns === undefined ? 1 : 0) <= 1) {
        recursiveDefault = this.settings.recursive;
        this.showNames = false;
      } else {
        this.showNames = true;
      }
    } else {
      this.showNames = explicitNames === "always";
    }
    for (const operand of operands) {
      this.searchOperand(operand, recursiveDefault);
    }
    if (this.errorSeen) {
      return { exitStatus: TROUBLE };
    }
    return { exitStatus: this.selectedAny ? SELECTED : NONE_SELECTED };
  }

  /**
   * Translates the patterns like GEAcompile: glibc's errors for every pattern first (each on its
   * own line), then dfa's warnings and errors in the order of the patterns. Returns false after
   * an error, and `too-complex` if a pattern is too large for the game's matcher.
   */
  private compile(patterns: readonly string[]): boolean | "too-complex" {
    const { syntax } = this.settings;
    if (syntax === "fixed") {
      return this.compileTrees(patterns.map(literalPattern));
    }
    const translations = patterns.map((pattern) => translatePattern(pattern, syntax));
    let regcompFailed = false;
    for (const translation of translations) {
      if (!translation.ok && translation.stage === "regcomp") {
        this.message(translation.error);
        regcompFailed = true;
      }
    }
    if (regcompFailed) {
      return false;
    }
    const trees: RegexNode[] = [];
    for (const translation of translations) {
      if (!translation.ok) {
        this.message(translation.error);
        return false;
      }
      for (const warning of translation.warnings) {
        this.message(`warning: ${warning}`);
      }
      trees.push(translation.regex);
    }
    return this.compileTrees(trees);
  }

  /** Compiles the patterns' trees with `-x` or `-w` around them; `too-complex` if one is. */
  private compileTrees(trees: readonly RegexNode[]): true | "too-complex" {
    const { ignoreCase, words, lines } = this.settings;
    const wrap = (tree: RegexNode): RegexNode => {
      if (lines) {
        return { kind: "sequence", items: [LINE_START, tree, LINE_END] };
      }
      if (words) {
        return { kind: "sequence", items: [NO_WORD_BEFORE, tree, NO_WORD_AFTER] };
      }
      return tree;
    };
    const matchers: Matcher[] = [];
    const longestMatchers: PosixMatcher[] = [];
    for (const tree of trees.map(wrap)) {
      const matcher = compileRegex(tree, ignoreCase);
      if (matcher === "too-complex") {
        return matcher;
      }
      matchers.push(matcher);
      if (this.settings.format.onlyMatching) {
        const longest = compilePosixRegex(tree, ignoreCase);
        if (longest === "too-complex") {
          return longest;
        }
        longestMatchers.push(longest);
      }
    }
    this.matchers = matchers;
    this.longestMatchers = longestMatchers;
    return true;
  }

  /** Whether one of the patterns matches somewhere in `line`. */
  private matches(line: string): boolean {
    const characters = Array.from(line);
    return this.matchers.some((matcher) => {
      const found = matcher.search(characters, 0, this.budget, true);
      if (found === "too-complex") {
        throw new PatternTooComplex();
      }
      return found !== "none";
    });
  }

  /** The parts of a line that match, from left to right; at each place the longest one. */
  private matchedParts(characters: readonly string[]): readonly MatchedPart[] {
    const parts: MatchedPart[] = [];
    let from = 0;
    while (from < characters.length) {
      let best: MatchedPart | undefined;
      for (const matcher of this.longestMatchers) {
        const found = matcher.search(characters, from, this.budget);
        if (found === "too-complex") {
          throw new PatternTooComplex();
        }
        if (
          found !== "none" &&
          (best === undefined ||
            found.start < best.start ||
            (found.start === best.start && found.end > best.end))
        ) {
          best = found;
        }
      }
      if (best === undefined) {
        break;
      }
      // An empty match is not written, but later ones may have characters.
      if (best.end > best.start) {
        parts.push(best);
      }
      from = Math.max(best.end, best.start + 1);
    }
    return parts;
  }

  /** grep_command_line_arg: standard input for `-`, else a file or directory. */
  private searchOperand(operand: string, recursiveDefault: boolean): void {
    if (operand === "-") {
      if (recursiveDefault) {
        this.showNames = false;
      }
      this.searchStdin();
      return;
    }
    const { world, session } = this.invocation;
    const host = hostOf(world, session);
    const found = lookup(host.root, session.credentials, session.cwd, operand);
    if (recursiveDefault) {
      // "Don't output file names if invoked as 'grep -r PATTERN NONDIRECTORY'."
      this.showNames = found.ok && found.node.kind === "directory";
    }
    if (found.ok && found.node.kind === "directory" && this.settings.recursive) {
      if (this.omitDotSlash || !this.selection.excludesOperand(operand, "directory")) {
        this.searchDirectory(operand);
      }
      return;
    }
    this.searchFile(operand);
  }

  private searchStdin(): void {
    const stdin = this.invocation.stdin;
    switch (stdin.kind) {
      case "terminal":
        throw new TerminalInput();
      case "directory":
        this.fileError(this.stdinName, "Is a directory");
        return;
      case "text":
        this.searchText({
          name: this.stdinName,
          text: this.stdinIsRead ? "" : stdin.text,
          size: stdin.file === undefined ? undefined : encodeUtf8(stdin.text).length,
        });
        return;
    }
  }

  /** Opens and searches the file at `path`, shown as `name`; without `name`, it is an operand. */
  private searchFile(path: string, entryName?: string): void {
    const name = entryName ?? path;
    const opened = openForReading(this.invocation.world, this.invocation.session, path);
    if (!opened.ok) {
      this.fileError(name, LOOKUP_ERROR_MESSAGES[opened.error]);
      return;
    }
    if (entryName === undefined && this.selection.excludesOperand(path, opened.opened.kind)) {
      return;
    }
    switch (opened.opened.kind) {
      case "directory":
        // open(2) works, but read(2) fails.
        this.fileError(name, "Is a directory");
        return;
      case "file":
        this.searchText({
          name,
          text: opened.opened.content,
          path: opened.opened.path,
          size: encodeUtf8(opened.opened.content).length,
        });
        return;
    }
  }

  /** fts' walk of a directory for `-r`, in the order of its entries. */
  private searchDirectory(path: string, above: readonly string[] = []): void {
    const { world, session } = this.invocation;
    const found = statPath(world, session, path);
    if (found.ok && above.includes(found.path)) {
      // `-R` followed a symbolic link to a directory that it is already in.
      this.invocation.stderr(
        `${this.invocation.name}: ${path}: warning: recursive directory loop\n`,
      );
      return;
    }
    const inside = found.ok ? [...above, found.path] : above;
    const listed = openDirectory(this.invocation.world, this.invocation.session, path);
    if (!listed.ok) {
      this.fileError(this.displayName(path), LOOKUP_ERROR_MESSAGES[listed.error]);
      return;
    }
    for (const entry of listed.entries) {
      if (entry.name === "." || entry.name === "..") {
        continue;
      }
      const child = fileNameConcat(path, entry.name);
      let { kind } = entry;
      if (kind === "symlink" && this.settings.followsLinks) {
        const target = statPath(world, session, child);
        kind = target.ok ? target.node.kind : "file";
      }
      // `-r` passes over symbolic links below its operands, and both options over devices.
      if (
        (kind === "directory" || kind === "file") &&
        this.selection.excludesEntry(entry.name, kind)
      ) {
        continue;
      }
      if (kind === "directory") {
        this.searchDirectory(child, inside);
      } else if (kind === "file") {
        this.searchFile(child, this.displayName(child));
      }
    }
  }

  /** The name grep shows for `path`: without "./" when it searches "." by itself. */
  private displayName(path: string): string {
    return this.omitDotSlash && path.startsWith("./") ? path.slice(2) : path;
  }

  /** grep and grepdesc for one input with lines. */
  private searchText(input: GrepInput): void {
    const { count, list, quiet, invert, maxCount, binaryFiles } = this.settings;
    const outQuiet = count || list !== "none" || quiet;
    const output = this.invocation.stdoutFile;
    if (
      !outQuiet &&
      input.path !== undefined &&
      output?.host === this.invocation.session.host &&
      output.path === input.path
    ) {
      this.message(`${input.name}: input file is also the output`, true);
      this.errorSeen = true;
      return;
    }
    const binary = binaryFiles !== "text" && input.text.includes("\0");
    // In a binary file, a NUL byte ends a line, too.
    const lines = linesOf(binary ? input.text.replaceAll("\0", "\n") : input.text);
    const shownName = this.showNames ? input.name : undefined;
    const file = new FileOutput(this.output, shownName, lines, input.size);
    let selected = 0;
    for (const [index, line] of lines.entries()) {
      if (selected >= maxCount || (binary && binaryFiles === "without-match")) {
        break;
      }
      if (this.matches(line) === invert) {
        continue;
      }
      selected++;
      this.selectedAny = true;
      if (quiet) {
        throw new QuietMatch();
      }
      // -l and -L need one line; a binary file shows no lines, only a message at the end.
      if (list !== "none" || (binary && !outQuiet)) {
        break;
      }
      if (!count) {
        file.selected(index);
      }
    }
    file.contextUntil(lines.length);
    if (binary && selected > 0 && !outQuiet) {
      this.message(`${input.name}: binary file matches`);
    }
    const { stdout } = this.invocation;
    if (count) {
      const head = shownName === undefined ? "" : this.output.nameHead(shownName, ":");
      stdout(`${head}${String(selected)}\n`);
    }
    if ((list === "matching" && selected > 0) || (list === "nonmatching" && selected === 0)) {
      stdout(this.output.nameHead(input.name, "\n"));
    }
  }

  /** `suppressible_error`: `grep: NAME: MESSAGE` unless `-s`; the exit status becomes 2. */
  private fileError(name: string, message: string): void {
    this.message(`${name}: ${message}`, true);
    this.errorSeen = true;
  }

  /** Writes `grep: MESSAGE`; `suppressible` messages are left out with `-s`. */
  private message(text: string, suppressible = false): void {
    if (suppressible && this.settings.suppressErrors) {
      return;
    }
    this.invocation.stderr(`${this.invocation.name}: ${text}\n`);
  }
}

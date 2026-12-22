// The coreutils command `sort` 9.7, following `src/sort.c`. `sort` writes the lines of all its
// inputs in order: by the locale's collation (`compareNames`), or by the ordering options
// (`-n`, `-h`, `-g`, `-M`, `-V`, `-R`, `-d`, `-f`, `-i`, `-b`, `-r`), for the whole line or for
// the keys of `-k`, whose fields `-t` separates. Lines whose keys are equal are compared as a
// whole at last, unless `-s` keeps their order or `-u` keeps only the first. `-c` and `-C` check
// the order, `-m` merges sorted files, `-o` writes to a file, `-z` ends lines with NUL.
//
// `-R` orders by random numbers for the keys, from the engine's generator seeded with the game
// time, because commands get no other source of randomness. Tuning options such as `--parallel`
// and the obsolete keys `+POS1 -POS2` are not simulated.

import { compareNames } from "../collation";
import { type CommandInvocation, defineCommand, type OptionFailure } from "../command-registry";
import { writeFile } from "../fs-write";
import type { CommandResult } from "../interpreter";
import type { ParsedOption } from "../options";
import { localeQuote, shellQuote, shellQuoteAlways } from "../quote";
import { createRandom } from "../random";
import type { World } from "../world";
import { STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";
import {
  type Compare,
  compareGeneral,
  compareHuman,
  compareMonths,
  compareNumeric,
  compareVersions,
} from "./sort-compare";
import {
  incompatibleLetters,
  inheritOrdering,
  isOrderingLetter,
  keyText,
  type Ordering,
  type OrderingLetter,
  parseSortKey,
  type SortKey,
  wholeLineKey,
} from "./sort-keys";
import {
  complain,
  hasOption,
  HELP_AND_VERSION,
  InputReader,
  IS_A_DIRECTORY,
  lastArgument,
  matchArgument,
  splitRecords,
  usageError,
  WRITE_ERROR_MESSAGES,
} from "./text-input";

/** The exit status after an error, sort.c's `SORT_FAILURE`. */
const SORT_FAILURE = 2;

/** The exit status of `-c` and `-C` for unsorted input, sort.c's `SORT_OUT_OF_ORDER`. */
const OUT_OF_ORDER = 1;

type SortOption =
  | OrderingLetter
  | "check"
  | "check-silent"
  | "compress-program"
  | "debug"
  | "files0-from"
  | "key"
  | "merge"
  | "random-source"
  | "sort"
  | "output"
  | "stable"
  | "batch-size"
  | "buffer-size"
  | "field-separator"
  | "temporary-directory"
  | "unique"
  | "zero-terminated"
  | "parallel"
  | "y"
  | "help"
  | "version";

export const sort = defineCommand<SortOption>({
  name: "sort",
  // The `long_options` of coreutils 9.7 with the letters of its `short_options`.
  options: [
    { id: "b", short: "b", long: "ignore-leading-blanks", argument: "none" },
    { id: "check", long: "check", argument: "optional" },
    { id: "check", short: "c", argument: "none" },
    { id: "check-silent", short: "C", argument: "none" },
    { id: "compress-program", long: "compress-program", argument: "required" },
    { id: "debug", long: "debug", argument: "none" },
    { id: "d", short: "d", long: "dictionary-order", argument: "none" },
    { id: "f", short: "f", long: "ignore-case", argument: "none" },
    { id: "files0-from", long: "files0-from", argument: "required" },
    { id: "g", short: "g", long: "general-numeric-sort", argument: "none" },
    { id: "i", short: "i", long: "ignore-nonprinting", argument: "none" },
    { id: "key", short: "k", long: "key", argument: "required" },
    { id: "merge", short: "m", long: "merge", argument: "none" },
    { id: "M", short: "M", long: "month-sort", argument: "none" },
    { id: "n", short: "n", long: "numeric-sort", argument: "none" },
    { id: "h", short: "h", long: "human-numeric-sort", argument: "none" },
    { id: "V", short: "V", long: "version-sort", argument: "none" },
    { id: "R", short: "R", long: "random-sort", argument: "none" },
    { id: "random-source", long: "random-source", argument: "required" },
    { id: "sort", long: "sort", argument: "required" },
    { id: "output", short: "o", long: "output", argument: "required" },
    { id: "r", short: "r", long: "reverse", argument: "none" },
    { id: "stable", short: "s", long: "stable", argument: "none" },
    { id: "batch-size", long: "batch-size", argument: "required" },
    { id: "buffer-size", short: "S", long: "buffer-size", argument: "required" },
    { id: "field-separator", short: "t", long: "field-separator", argument: "required" },
    { id: "temporary-directory", short: "T", long: "temporary-directory", argument: "required" },
    { id: "unique", short: "u", long: "unique", argument: "none" },
    { id: "zero-terminated", short: "z", long: "zero-terminated", argument: "none" },
    { id: "parallel", long: "parallel", argument: "required" },
    { id: "y", short: "y", argument: "optional" },
    ...HELP_AND_VERSION,
  ],
  simulated: [
    "b",
    "d",
    "f",
    "g",
    "h",
    "i",
    "M",
    "n",
    "r",
    "R",
    "V",
    "check",
    "check-silent",
    "key",
    "merge",
    "sort",
    "output",
    "stable",
    "field-separator",
    "unique",
    "zero-terminated",
  ],
  usageErrorStatus: SORT_FAILURE,
  checkOption: checkSortOption,
  run: runSort,
});

/** The error of `-cC` and similar pairs, sort.c's `incompatible_options`. */
function incompatible(letters: string): string {
  return `options '-${letters}' are incompatible`;
}

function checkSortOption(
  option: ParsedOption<SortOption>,
  before: readonly ParsedOption<SortOption>[],
): OptionFailure | undefined {
  const failure = (message: string): OptionFailure => ({ message, tryHelp: false });
  const argument = option.argument ?? "";
  if (option.id === "key") {
    const key = parseSortKey(argument);
    return "message" in key ? key : undefined;
  }
  if (option.id === "output") {
    const earlier = lastArgument(before, "output");
    return earlier !== undefined && earlier !== argument
      ? failure("multiple output files specified")
      : undefined;
  }
  if (option.id !== "field-separator") {
    return undefined;
  }
  if (argument === "") {
    return failure("empty tab");
  }
  const separator = readSeparator(argument);
  if (separator === undefined) {
    return failure(`multi-character tab ${localeQuote(argument)}`);
  }
  const earlier = lastArgument(before, "field-separator");
  return earlier !== undefined && readSeparator(earlier) !== separator
    ? failure("incompatible tabs")
    : undefined;
}

/** The separator of `-t`: one byte, or NUL for `\0`; `undefined` for a longer argument. */
function readSeparator(argument: string): string | undefined {
  if (argument === "\\0") {
    return "\0";
  }
  return argument.length === 1 && argument <= "\x7f" ? argument : undefined;
}

/** The words of `--sort` and the ordering letters they stand for, in the order of `sort_args`. */
const SORT_WORDS = {
  "general-numeric": "g",
  "human-numeric": "h",
  month: "M",
  numeric: "n",
  random: "R",
  version: "V",
} as const satisfies Record<string, OrderingLetter>;

type SortWord = keyof typeof SORT_WORDS;

const SORT_WORD_GROUPS: readonly (readonly [SortWord])[] = [
  ["general-numeric"],
  ["human-numeric"],
  ["month"],
  ["numeric"],
  ["random"],
  ["version"],
];

/** How `sort` runs, after all options. */
interface SortSettings {
  readonly keys: readonly SortKey[];
  /** The global `-r`, which also reverses the comparison of last resort. */
  readonly reverse: boolean;
  readonly stable: boolean;
  readonly unique: boolean;
  readonly separator: string | undefined;
  readonly lineEnd: string;
  readonly check: "no" | "loud" | "silent";
}

function runSort(invocation: CommandInvocation<SortOption>): CommandResult {
  const obsolete = invocation.operands.find((operand) => /^\+\d/u.test(operand));
  if (obsolete !== undefined) {
    return { stop: { key: "option-not-simulated", option: obsolete } };
  }
  const settings = readSettings(invocation);
  if (typeof settings === "function") {
    return settings();
  }
  const operands = invocation.operands.length === 0 ? [STDIN_OPERAND] : invocation.operands;
  return new Sort(invocation, settings, operands).run();
}

function readSettings(
  invocation: CommandInvocation<SortOption>,
): SortSettings | (() => CommandResult) {
  const letters = new Set<OrderingLetter>();
  const keys: SortKey[] = [];
  let check: SortSettings["check"] = "no";
  const die = (message: string) => () => {
    complain(invocation, message);
    return { exitStatus: SORT_FAILURE };
  };
  for (const { id, argument } of invocation.options) {
    if (isOrderingLetter(id)) {
      letters.add(id);
    } else if (id === "sort") {
      const word = matchArgument(argument ?? "", "--sort", SORT_WORD_GROUPS);
      if (!word.ok) {
        return () => usageError(invocation, word.failure.message);
      }
      letters.add(SORT_WORDS[word.value]);
    } else if (id === "check" || id === "check-silent") {
      const mode = matchArgument(
        argument ?? (id === "check" ? "diagnose-first" : "quiet"),
        "--check",
        [["quiet", "silent"], ["diagnose-first"]],
      );
      if (!mode.ok) {
        return () => usageError(invocation, mode.failure.message);
      }
      const wanted = mode.value === "quiet" ? "silent" : "loud";
      if (check !== "no" && check !== wanted) {
        return die(incompatible("cC"));
      }
      check = wanted;
    } else if (id === "key") {
      const key = parseSortKey(argument ?? "");
      if ("startField" in key) {
        keys.push(key);
      }
    }
  }
  const global: Ordering = {
    letters,
    skipStartBlanks: letters.has("b"),
    skipEndBlanks: letters.has("b"),
  };
  // Without `-k`, ordering options other than `-r` make the whole line the key.
  const ordered = keys.length === 0 && [...letters].some((letter) => letter !== "r");
  const allKeys = ordered
    ? [wholeLineKey(global)]
    : keys.map((key) => inheritOrdering(key, global));
  for (const key of allKeys) {
    const conflict = incompatibleLetters(key);
    if (conflict !== undefined) {
      return die(incompatible(conflict));
    }
  }
  const separator = lastArgument(invocation.options, "field-separator");
  const checkLetter = check === "silent" ? "C" : "c";
  const second = invocation.operands[1];
  if (check !== "no" && second !== undefined) {
    return die(`extra operand ${shellQuoteAlways(second)} not allowed with -${checkLetter}`);
  }
  if (check !== "no" && hasOption(invocation, "output")) {
    return die(incompatible(`${checkLetter}o`));
  }
  return {
    keys: allKeys,
    reverse: letters.has("r"),
    stable: hasOption(invocation, "stable"),
    unique: hasOption(invocation, "unique"),
    separator: separator === undefined ? undefined : readSeparator(separator),
    lineEnd: hasOption(invocation, "zero-terminated") ? "\0" : "\n",
    check,
  };
}

/** sort.c's comparison of two lines: the keys, then the whole lines. */
export function lineComparison(
  settings: Omit<SortSettings, "lineEnd" | "check">,
  randomRank: (key: string) => number,
): Compare {
  const comparisons = settings.keys.map((key) => {
    const compare = keyComparison(key, randomRank);
    const sign = key.letters.has("r") ? -1 : 1;
    return (a: string, b: string) =>
      sign * compare(keyText(a, key, settings.separator), keyText(b, key, settings.separator));
  });
  return (a, b) => {
    for (const compare of comparisons) {
      const order = compare(a, b);
      if (order !== 0) {
        return order;
      }
    }
    if (comparisons.length > 0 && (settings.unique || settings.stable)) {
      return 0;
    }
    const order = compareNames(a, b);
    return settings.reverse ? -order : order;
  };
}

/** The comparison of the texts of `key`, in the order in which sort.c's `keycompare` asks. */
function keyComparison(key: Ordering, randomRank: (key: string) => number): Compare {
  const { letters } = key;
  const translate = translation(letters);
  let compare: Compare = compareNames;
  if (letters.has("n")) {
    compare = compareNumeric;
  } else if (letters.has("g")) {
    compare = compareGeneral;
  } else if (letters.has("h")) {
    compare = compareHuman;
  } else if (letters.has("M")) {
    compare = compareMonths;
  } else if (letters.has("R")) {
    compare = (a, b) => randomRank(a) - randomRank(b);
  } else if (letters.has("V")) {
    compare = compareVersions;
  }
  return (a, b) => compare(translate(a), translate(b));
}

/**
 * The characters that `-d` and `-i` skip and the upper case of `-f`. sort.c looks at bytes, so
 * only ASCII letters change their case, and characters outside ASCII are skipped.
 */
function translation(letters: ReadonlySet<OrderingLetter>): (text: string) => string {
  return (text) => {
    let result = text;
    if (letters.has("d")) {
      result = result.replace(/[^A-Za-z0-9 \t\n]/gu, "");
    } else if (letters.has("i")) {
      result = result.replace(/[^ -~]/gu, "");
    }
    return letters.has("f") ? result.replace(/[a-z]/gu, (letter) => letter.toUpperCase()) : result;
  };
}

/** One run of `sort`. */
class Sort {
  private readonly compare: Compare;
  private readonly reader: InputReader;

  constructor(
    private readonly invocation: CommandInvocation<SortOption>,
    private readonly settings: SortSettings,
    private readonly operands: readonly string[],
  ) {
    this.reader = new InputReader(invocation);
    const random = createRandom(invocation.clock.now() >>> 0);
    const ranks = new Map<string, number>();
    this.compare = lineComparison(settings, (key) => {
      const rank = ranks.get(key) ?? random.next();
      ranks.set(key, rank);
      return rank;
    });
  }

  run(): CommandResult {
    const { invocation, settings } = this;
    if (settings.check !== "no") {
      return this.check(this.operands[0] ?? STDIN_OPERAND);
    }
    // sort.c's check_inputs and check_output: every file must open before any is read.
    for (const operand of this.operands) {
      if (operand !== STDIN_OPERAND) {
        const input = this.reader.readFile(operand);
        if (input.kind === "failed") {
          return this.die("cannot read", operand, input.message);
        }
      } else if (invocation.stdin.kind === "terminal") {
        return TERMINAL_INPUT;
      }
    }
    let world: World | undefined;
    const output = lastArgument(invocation.options, "output");
    if (output !== undefined) {
      const opened = this.writeOutput(invocation.world, output, "", "append");
      if (!("hosts" in opened)) {
        return opened;
      }
      world = opened;
    }
    const files: (readonly string[])[] = [];
    for (const operand of this.operands) {
      const input = this.reader.read(operand);
      if (input.kind !== "text") {
        const died = this.die("read failed", operand, IS_A_DIRECTORY);
        return world === undefined ? died : { ...died, world };
      }
      files.push(splitRecords(input.text, settings.lineEnd).records);
    }
    const sorted = hasOption(invocation, "merge")
      ? mergeFiles(files, this.compare)
      : files.flat().sort(this.compare);
    const lines = settings.unique ? this.withoutDuplicates(sorted) : sorted;
    const text = lines.map((line) => line + settings.lineEnd).join("");
    if (output === undefined) {
      invocation.stdout(text);
      return { exitStatus: 0 };
    }
    const written = this.writeOutput(world ?? invocation.world, output, text, "truncate");
    return "hosts" in written ? { exitStatus: 0, world: written } : written;
  }

  private withoutDuplicates(lines: readonly string[]): readonly string[] {
    const kept: string[] = [];
    for (const line of lines) {
      const last = kept.at(-1);
      if (last === undefined || this.compare(last, line) !== 0) {
        kept.push(line);
      }
    }
    return kept;
  }

  private writeOutput(
    world: World,
    path: string,
    text: string,
    mode: "append" | "truncate",
  ): World | CommandResult {
    const { session, clock } = this.invocation;
    const written = writeFile(world, session, { path, text, mode }, clock);
    return written.ok
      ? written.world
      : this.die("open failed", path, WRITE_ERROR_MESSAGES[written.error]);
  }

  /** `sort -c`: looks for the first line that is out of order, or equal to the last with `-u`. */
  private check(operand: string): CommandResult {
    const input = this.reader.read(operand);
    switch (input.kind) {
      case "terminal":
        return TERMINAL_INPUT;
      case "failed":
        return this.die("open failed", operand, input.message);
      case "directory":
        return this.die("read failed", operand, IS_A_DIRECTORY);
      case "text":
        break;
    }
    const { records } = splitRecords(input.text, this.settings.lineEnd);
    const limit = this.settings.unique ? 0 : 1;
    const disorder = records.findIndex((line, index) => {
      const previous = records[index - 1];
      return previous !== undefined && Math.sign(this.compare(previous, line)) >= limit;
    });
    if (disorder < 0) {
      return { exitStatus: 0 };
    }
    if (this.settings.check === "loud") {
      const place = `${operand}:${String(disorder + 1)}`;
      complain(this.invocation, `${place}: disorder: ${records[disorder] ?? ""}`);
    }
    return { exitStatus: OUT_OF_ORDER };
  }

  /** sort.c's `sort_die`. */
  private die(problem: string, file: string, message: string): { exitStatus: number } {
    complain(this.invocation, `${problem}: ${shellQuote(file)}: ${message}`);
    return { exitStatus: SORT_FAILURE };
  }
}

/** `sort -m`: takes the smallest first line of the files, of equal ones that of the first file. */
export function mergeFiles(
  files: readonly (readonly string[])[],
  compare: Compare,
): readonly string[] {
  const positions = files.map(() => 0);
  const merged: string[] = [];
  for (;;) {
    let best: { readonly line: string; readonly file: number } | undefined;
    for (const [file, lines] of files.entries()) {
      const line = lines[positions[file] ?? 0];
      if (line !== undefined && (best === undefined || compare(line, best.line) < 0)) {
        best = { line, file };
      }
    }
    if (best === undefined) {
      return merged;
    }
    merged.push(best.line);
    positions[best.file] = (positions[best.file] ?? 0) + 1;
  }
}

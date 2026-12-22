// The coreutils command `wc` 9.7 (ADR 0148), following `src/wc.c` in a UTF-8 locale. `wc` counts
// the lines, words and bytes of each file operand, or of standard input for `-` and without
// operands, and writes the counts right-aligned in one width, then the file's name. `-l`, `-w`,
// `-m`, `-c` and `-L` choose the counts (lines, words, characters, bytes, the widest line), which
// always appear in that order. With several inputs a line `total` follows; `--total` changes
// when.
//
// The width of the numbers follows `compute_number_width`: the digits of the summed size of the
// regular files among the inputs, at least 7 if one of them is something else (a pipe, the
// terminal, a directory), and 1 when one input gets one count.
//
// The game's files hold text, so every input is valid UTF-8. `--files0-from` is not simulated.

import { type CommandInvocation, defineCommand, type OptionFailure } from "../command-registry";
import { openForReading } from "../fs-read";
import { hostOf } from "../fs-tree";
import type { CommandResult } from "../interpreter";
import { lookup } from "../lookup";
import type { ParsedOption } from "../options";
import { localeQuote, shellQuote } from "../quote";
import { encodeUtf8 } from "../utf8";
import { displayWidth } from "../display-width";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { STDIN_NAME, STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
const FAILURE = 1;

type WcOption =
  | "bytes"
  | "chars"
  | "lines"
  | "files0-from"
  | "max-line-length"
  | "words"
  | "total"
  | "help"
  | "version";

/** When `wc` writes the line of totals (`--total`). */
type TotalMode = "auto" | "always" | "only" | "never";

/** The arguments of `--total`, in the order of wc.c's `total_args`. */
const TOTAL_MODES: readonly TotalMode[] = ["auto", "always", "only", "never"];

export const wc = defineCommand<WcOption>({
  name: "wc",
  // The `longopts` of coreutils 9.7.
  options: [
    { id: "bytes", short: "c", long: "bytes", argument: "none" },
    { id: "chars", short: "m", long: "chars", argument: "none" },
    { id: "files0-from", long: "files0-from", argument: "required" },
    { id: "lines", short: "l", long: "lines", argument: "none" },
    { id: "max-line-length", short: "L", long: "max-line-length", argument: "none" },
    { id: "words", short: "w", long: "words", argument: "none" },
    { id: "total", long: "total", argument: "required" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["bytes", "chars", "lines", "max-line-length", "words", "total"],
  usageErrorStatus: FAILURE,
  checkOption: checkWcOption,
  run: (invocation) => new WordCount(invocation).run(),
});

/** `--total WHEN` must name one of the modes, or a prefix of only one (gnulib's `argmatch`). */
function checkWcOption(option: ParsedOption<WcOption>): OptionFailure | undefined {
  if (option.id !== "total") {
    return undefined;
  }
  const matched = matchTotalMode(option.argument ?? "");
  if (matched.kind === "mode") {
    return undefined;
  }
  const valid = TOTAL_MODES.map((mode) => `\n  - ${localeQuote(mode)}`).join("");
  return {
    message:
      `${matched.kind} argument ${localeQuote(option.argument ?? "")} for ${localeQuote("--total")}\n` +
      `Valid arguments are:${valid}`,
    tryHelp: true,
  };
}

/** argmatch: an exact name, else the only mode that starts with `argument`. */
export function matchTotalMode(
  argument: string,
):
  { readonly kind: "mode"; readonly mode: TotalMode } | { readonly kind: "invalid" | "ambiguous" } {
  const exact = TOTAL_MODES.find((mode) => mode === argument);
  if (exact !== undefined) {
    return { kind: "mode", mode: exact };
  }
  const prefixed = TOTAL_MODES.filter((mode) => mode.startsWith(argument));
  const [only] = prefixed;
  if (prefixed.length === 1 && only !== undefined) {
    return { kind: "mode", mode: only };
  }
  return { kind: prefixed.length === 0 ? "invalid" : "ambiguous" };
}

/** The counts of one input or of all of them. */
export interface Counts {
  readonly lines: number;
  readonly words: number;
  readonly chars: number;
  readonly bytes: number;
  readonly maxLineLength: number;
}

const NO_COUNTS: Counts = { lines: 0, words: 0, chars: 0, bytes: 0, maxLineLength: 0 };

/**
 * The white space that ends a word besides the characters wc.c handles itself: glibc's
 * `iswspace` in a UTF-8 locale, and the non-breaking spaces of wc.c's `iswnbspace`.
 */
const WORD_SEPARATOR = /^[\u1680\u2000-\u200a\u2028\u2029\u205f\u3000\u00a0\u202f\u2060]$/u;

/** What `iswprint` rejects: control characters, surrogates and unassigned code points. */
const NOT_PRINTABLE = /^[\p{Cc}\p{Cs}\p{Cn}]$/u;

/** The width of a tab stop for `-L`. */
const TAB_WIDTH = 8;

/**
 * Counts `text` like wc.c's multibyte loop: a newline ends a line; newline, carriage return
 * and form feed end the line's width for `-L`; a tab advances to the next tab stop. A word is a
 * run of printable characters between white space; characters that are not printable neither
 * start nor end a word and take no width.
 */
export function countText(text: string): Counts {
  let lines = 0;
  let words = 0;
  let chars = 0;
  let maxLineLength = 0;
  let linePosition = 0;
  let inWord = false;
  const endWord = () => {
    if (inWord) {
      words++;
    }
    inWord = false;
  };
  for (const character of text) {
    chars++;
    switch (character) {
      case "\n":
      case "\r":
      case "\f":
        if (character === "\n") {
          lines++;
        }
        maxLineLength = Math.max(maxLineLength, linePosition);
        linePosition = 0;
        endWord();
        break;
      case "\t":
        linePosition += TAB_WIDTH - (linePosition % TAB_WIDTH);
        endWord();
        break;
      case " ":
        linePosition++;
        endWord();
        break;
      case "\v":
        endWord();
        break;
      default:
        if (NOT_PRINTABLE.test(character)) {
          break;
        }
        linePosition += displayWidth(character);
        if (WORD_SEPARATOR.test(character)) {
          endWord();
        } else {
          inWord = true;
        }
    }
  }
  endWord();
  maxLineLength = Math.max(maxLineLength, linePosition);
  return { lines, words, chars, bytes: encodeUtf8(text).length, maxLineLength };
}

/** What stat(2) says about an input, as far as the width of the numbers needs it. */
type InputStatus =
  | { readonly kind: "regular"; readonly size: number }
  | { readonly kind: "other" }
  | { readonly kind: "failed" };

/** Which counts `wc` writes. */
interface Selection {
  readonly lines: boolean;
  readonly words: boolean;
  readonly chars: boolean;
  readonly bytes: boolean;
  readonly maxLineLength: boolean;
}

/** One run of `wc` over its inputs. */
class WordCount {
  private readonly selection: Selection;
  private readonly totalMode: TotalMode;
  private readonly inputs: readonly string[];
  private total: Counts = NO_COUNTS;
  private failed = false;

  constructor(private readonly invocation: CommandInvocation<WcOption>) {
    const has = (id: WcOption) => invocation.options.some((option) => option.id === id);
    const any = ["bytes", "chars", "lines", "words", "max-line-length"].some((id) =>
      has(id as WcOption),
    );
    // Without a choice, wc writes the lines, the words and the bytes.
    this.selection = {
      lines: has("lines") || !any,
      words: has("words") || !any,
      chars: has("chars"),
      bytes: has("bytes") || !any,
      maxLineLength: has("max-line-length"),
    };
    const lastTotal = invocation.options.filter((option) => option.id === "total").at(-1);
    const matched = matchTotalMode(lastTotal?.argument ?? "auto");
    this.totalMode = matched.kind === "mode" ? matched.mode : "auto";
    this.inputs = invocation.operands;
  }

  run(): CommandResult {
    const names = this.inputs.length === 0 ? [undefined] : this.inputs;
    const width = this.numberWidth(names);
    for (const name of names) {
      const counts = this.countInput(name);
      if (counts === "terminal") {
        return TERMINAL_INPUT;
      }
      if (counts === undefined) {
        continue;
      }
      this.total = addCounts(this.total, counts);
      if (this.totalMode !== "only") {
        this.write(counts, width, name);
      }
    }
    const writesTotal =
      this.totalMode === "always" ||
      this.totalMode === "only" ||
      (this.totalMode === "auto" && names.length > 1);
    if (writesTotal) {
      this.write(this.total, width, this.totalMode === "only" ? undefined : "total");
    }
    return { exitStatus: this.failed ? FAILURE : 0 };
  }

  /** wc.c's `compute_number_width` over the inputs `names` (`undefined` is standard input). */
  private numberWidth(names: readonly (string | undefined)[]): number {
    const selected = Object.values(this.selection).filter(Boolean).length;
    if (names.length === 1 && selected === 1) {
      return 1;
    }
    const statuses = names.map((name) => this.status(name));
    let minimum = 1;
    let regularTotal = 0;
    for (const status of statuses) {
      switch (status.kind) {
        case "regular":
          regularTotal += status.size;
          break;
        case "other":
          minimum = 7;
          break;
        case "failed":
          break;
      }
    }
    return Math.max(String(regularTotal).length, minimum);
  }

  /** stat(2) of a file operand, or fstat(2) of standard input. */
  private status(name: string | undefined): InputStatus {
    const { world, session, stdin } = this.invocation;
    if (name === undefined || name === STDIN_OPERAND) {
      switch (stdin.kind) {
        case "text":
          return stdin.file === undefined
            ? { kind: "other" }
            : { kind: "regular", size: encodeUtf8(stdin.text).length };
        case "terminal":
        case "directory":
          return { kind: "other" };
      }
    }
    const host = hostOf(world, session);
    const found = lookup(host.root, session.credentials, session.cwd, name);
    if (!found.ok) {
      return { kind: "failed" };
    }
    switch (found.node.kind) {
      case "file":
        return { kind: "regular", size: encodeUtf8(found.node.content).length };
      case "directory":
      case "character-device":
        return { kind: "other" };
      case "symlink":
        throw new Error(`the symbolic link "${found.path}" was not followed`);
    }
  }

  /**
   * The counts of one input: `undefined` if it cannot be opened, zeros after an error of read(2)
   * on a directory, and "terminal" for the terminal, which the game cannot read.
   */
  private countInput(name: string | undefined): Counts | "terminal" | undefined {
    const { world, session, stdin } = this.invocation;
    if (name === undefined || name === STDIN_OPERAND) {
      switch (stdin.kind) {
        case "terminal":
          return "terminal";
        case "directory":
          this.fail(STDIN_NAME, "Is a directory");
          return NO_COUNTS;
        case "text":
          return countText(stdin.text);
      }
    }
    const opened = openForReading(world, session, name);
    if (!opened.ok) {
      this.fail(name, LOOKUP_ERROR_MESSAGES[opened.error]);
      return undefined;
    }
    switch (opened.opened.kind) {
      case "directory":
        // open(2) succeeds on a directory; the first read(2) fails with EISDIR.
        this.fail(name, "Is a directory");
        return NO_COUNTS;
      case "file":
        return countText(opened.opened.content);
    }
  }

  /** wc.c's `write_counts`: the chosen counts in `width`, then the name if there is one. */
  private write(counts: Counts, width: number, name: string | undefined): void {
    const numbers: number[] = [];
    if (this.selection.lines) {
      numbers.push(counts.lines);
    }
    if (this.selection.words) {
      numbers.push(counts.words);
    }
    if (this.selection.chars) {
      numbers.push(counts.chars);
    }
    if (this.selection.bytes) {
      numbers.push(counts.bytes);
    }
    if (this.selection.maxLineLength) {
      numbers.push(counts.maxLineLength);
    }
    const line = numbers.map((number) => String(number).padStart(width)).join(" ");
    const shownName = name === undefined ? "" : ` ${name.includes("\n") ? shellQuote(name) : name}`;
    this.invocation.stdout(`${line}${shownName}\n`);
  }

  /** Writes `wc: NAME: MESSAGE` with the name quoted where the shell needs it. */
  private fail(name: string, message: string): void {
    this.invocation.stderr(`${this.invocation.name}: ${shellQuote(name)}: ${message}\n`);
    this.failed = true;
  }
}

/** The sum of two counts; the widest line is the wider one. */
function addCounts(a: Counts, b: Counts): Counts {
  return {
    lines: a.lines + b.lines,
    words: a.words + b.words,
    chars: a.chars + b.chars,
    bytes: a.bytes + b.bytes,
    maxLineLength: Math.max(a.maxLineLength, b.maxLineLength),
  };
}

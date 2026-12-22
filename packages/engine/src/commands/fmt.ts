// The coreutils command `fmt` 9.7, following `src/fmt.c`: fills the lines of paragraphs up to a
// width of 75 columns (`-w`, or the obsolete `-72` as the first argument). Lines with another
// indentation and empty lines separate paragraphs. fmt.c chooses the line breaks of a whole
// paragraph at once, with costs for short and ragged lines and bonuses for the ends of
// sentences. `-s` only splits long lines, `-u` writes one space between words and two after a
// sentence, `-c` and `-t` keep another indentation of the second line, `-p` only fills lines with
// a prefix and `-g` sets the width to aim at. Bytes count as columns, as in Debian 13.
//
// fmt.c writes a paragraph of more than 1000 words or 5000 characters in several parts; the game
// always lays it out as a whole.

import {
  type CommandInvocation,
  defineCommand,
  type ObsoleteOptions,
  type OptionFailure,
} from "../command-registry";
import type { ParsedOption } from "../options";
import type { CommandResult } from "../interpreter";
import { localeQuote, shellQuoteAlways } from "../quote";
import { xnumtoumax } from "../xstrtol";
import {
  fail,
  FAILURE,
  filterInputs,
  hasOption,
  HELP_AND_VERSION,
  lastArgument,
  toByteString,
  writeByteString,
} from "./text-input";

type FmtOption =
  | "crown-margin"
  | "prefix"
  | "split-only"
  | "tagged-paragraph"
  | "uniform-spacing"
  | "width"
  | "goal"
  | "digit"
  | "help"
  | "version";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

const DEFAULT_WIDTH = 75;

/** fmt.c's `MAXCHARS / 2`, the largest width. */
const MAX_WIDTH = 2500;

/** How much shorter than the width the lines should be, in percent. */
const LEEWAY = 7;

const TAB_WIDTH = 8;

/** The indentation of `-t` for the other lines of a paragraph with one line. */
const DEFAULT_INDENT = 3;

export const fmt = defineCommand<FmtOption>({
  name: "fmt",
  options: [
    { id: "crown-margin", short: "c", long: "crown-margin", argument: "none" },
    { id: "prefix", short: "p", long: "prefix", argument: "required" },
    { id: "split-only", short: "s", long: "split-only", argument: "none" },
    { id: "tagged-paragraph", short: "t", long: "tagged-paragraph", argument: "none" },
    { id: "uniform-spacing", short: "u", long: "uniform-spacing", argument: "none" },
    { id: "width", short: "w", long: "width", argument: "required" },
    { id: "goal", short: "g", long: "goal", argument: "required" },
    ...HELP_AND_VERSION,
    ...DIGITS.map((digit) => ({ id: "digit" as const, short: digit, argument: "none" as const })),
  ],
  simulated: [
    "crown-margin",
    "prefix",
    "split-only",
    "tagged-paragraph",
    "uniform-spacing",
    "width",
    "goal",
    "digit",
  ],
  usageErrorStatus: FAILURE,
  obsoleteSyntax: obsoleteWidth,
  checkOption: (option) =>
    option.id === "digit"
      ? {
          message:
            `invalid option -- ${option.name.slice(1)}; -WIDTH is recognized only when it is ` +
            "the first\noption; use -w N instead",
          tryHelp: true,
        }
      : undefined,
  run: runFmt,
});

/** `fmt -72` as the first argument stands for `fmt -w 72`. */
function obsoleteWidth(args: readonly string[]): ObsoleteOptions<FmtOption> | undefined {
  const first = args[0];
  if (first === undefined || !/^-\d/u.test(first)) {
    return undefined;
  }
  const width: ParsedOption<FmtOption> = { id: "width", name: "-w", argument: first.slice(1) };
  return { ok: true, options: [width], args: args.slice(1) };
}

/** Reads a width up to `maximum`, or returns fmt's error for it. */
function readWidth(text: string, maximum: number): number | OptionFailure {
  const value = xnumtoumax(text, "");
  if (value !== undefined && value <= BigInt(maximum)) {
    return Number(value);
  }
  const reason = value === undefined ? "" : ": Numerical result out of range";
  return { message: `invalid width: ${localeQuote(text)}${reason}`, tryHelp: false };
}

/** What fmt.c reads from its options. */
export interface FmtSettings {
  readonly maxWidth: number;
  readonly goalWidth: number;
  readonly crown: boolean;
  readonly tagged: boolean;
  readonly split: boolean;
  readonly uniform: boolean;
  /** The prefix of `-p` without the spaces around it, and those spaces. */
  readonly prefix: string;
  readonly prefixLead: number;
  readonly prefixFullLength: number;
}

function runFmt(invocation: CommandInvocation<FmtOption>): CommandResult {
  const { options } = invocation;
  const widthText = lastArgument(options, "width");
  const goalText = lastArgument(options, "goal");
  let maxWidth = DEFAULT_WIDTH;
  if (widthText !== undefined) {
    const width = readWidth(widthText, MAX_WIDTH);
    if (typeof width !== "number") {
      return fail(invocation, width.message);
    }
    maxWidth = width;
  }
  let goalWidth = Math.trunc((maxWidth * (2 * (100 - LEEWAY) + 1)) / 200);
  if (goalText !== undefined) {
    const goal = readWidth(goalText, maxWidth);
    if (typeof goal !== "number") {
      return fail(invocation, goal.message);
    }
    goalWidth = goal;
    if (widthText === undefined) {
      maxWidth = goal + 10;
    }
  }
  const written = toByteString(lastArgument(options, "prefix") ?? "");
  const withoutLead = written.replace(/^ +/u, "");
  const settings: FmtSettings = {
    maxWidth,
    goalWidth,
    crown: hasOption(invocation, "crown-margin"),
    tagged: hasOption(invocation, "tagged-paragraph"),
    split: hasOption(invocation, "split-only"),
    uniform: hasOption(invocation, "uniform-spacing"),
    prefix: withoutLead.replace(/ +$/u, ""),
    prefixLead: written.length - withoutLead.length,
    prefixFullLength: withoutLead.length,
  };
  return filterInputs(
    invocation,
    (text) => writeByteString(invocation, new Formatter(toByteString(text), settings).run()),
    {
      open: (operand, message) =>
        `cannot open ${shellQuoteAlways(operand)} for reading: ${message}`,
      read: () => "read error",
    },
  );
}

/** A word of a paragraph and the best line that starts with it. */
interface Word {
  readonly text: string;
  /** The space after the word in columns. */
  space: number;
  /** Whether the word starts with an opening character and ends with punctuation. */
  readonly paren: boolean;
  readonly punct: boolean;
  /** Whether it ends like a sentence, and whether it does end one. */
  period: boolean;
  final: boolean;
  bestCost: number;
  lineLength: number;
  nextBreak: number;
}

const square = (n: number) => n * n;
const shortCost = (n: number) => square(n * 10);
const raggedCost = (n: number) => Math.trunc(shortCost(n) / 2);
const LINE_COST = square(70);
const NO_BREAK_COST = square(600);
const SENTENCE_BONUS = square(50);
const PAREN_BONUS = square(40);
const PUNCT_BONUS = square(40);
const widowCost = (n: number) => Math.trunc(square(200) / (n + 2));
const orphanCost = (n: number) => Math.trunc(square(150) / (n + 2));

/** Formats one input; the names of the methods and fields follow fmt.c. */
class Formatter {
  private position = 0;
  /** Whether the input has tabs, so that the output may use them for spaces. */
  private tabs = false;
  private inColumn = 0;
  private outColumn = 0;
  private output = "";
  private words: Word[] = [];
  private prefixIndent = 0;
  private nextPrefixIndent = 0;
  private firstIndent = 0;
  private otherIndent = 0;
  private lastLineLength = 0;

  constructor(
    private readonly input: string,
    private readonly settings: FmtSettings,
  ) {}

  run(): string {
    this.getPrefix();
    while (this.getParagraph()) {
      this.formatParagraph();
      this.putParagraph();
    }
    return this.output;
  }

  private get current(): string | undefined {
    return this.input[this.position];
  }

  private get atLineEnd(): boolean {
    return this.current === "\n" || this.current === undefined;
  }

  /** Skips spaces and tabs and counts their columns. */
  private getSpace(): void {
    for (;;) {
      if (this.current === " ") {
        this.inColumn++;
      } else if (this.current === "\t") {
        this.tabs = true;
        this.inColumn = (Math.trunc(this.inColumn / TAB_WIDTH) + 1) * TAB_WIDTH;
      } else {
        return;
      }
      this.position++;
    }
  }

  /** Reads the indentation of a line and the prefix of `-p`. */
  private getPrefix(): void {
    const { prefix, prefixLead } = this.settings;
    this.inColumn = 0;
    this.getSpace();
    if (prefix === "") {
      this.nextPrefixIndent = Math.min(prefixLead, this.inColumn);
      return;
    }
    this.nextPrefixIndent = this.inColumn;
    for (const character of prefix) {
      if (this.current !== character) {
        return;
      }
      this.inColumn++;
      this.position++;
    }
    this.getSpace();
  }

  /** Reads the next paragraph into `words` after copying the lines before it. */
  private getParagraph(): boolean {
    const { crown, tagged, split, prefixLead, prefixFullLength } = this.settings;
    this.lastLineLength = 0;
    while (
      this.atLineEnd ||
      this.nextPrefixIndent < prefixLead ||
      this.inColumn < this.nextPrefixIndent + prefixFullLength
    ) {
      if (!this.copyRest()) {
        return false;
      }
      this.output += "\n";
      this.getPrefix();
    }
    this.prefixIndent = this.nextPrefixIndent;
    this.firstIndent = this.inColumn;
    this.words = [];
    this.getLine();
    this.setOtherIndent(this.sameParagraph());
    // `-c` and `-t` take the second line with any indentation, `-t` only with another one.
    const takesSecond = crown || (tagged && this.inColumn !== this.firstIndent);
    if (!split && takesSecond && this.sameParagraph()) {
      this.getLine();
    }
    if (!split && (takesSecond || !tagged)) {
      while (this.sameParagraph() && this.inColumn === this.otherIndent) {
        this.getLine();
      }
    }
    const last = this.words.at(-1);
    if (last !== undefined) {
      last.period = true;
      last.final = true;
    }
    return true;
  }

  /** Copies the rest of a line that is not filled; false at the end of the input. */
  private copyRest(): boolean {
    const { prefix } = this.settings;
    this.outColumn = 0;
    if (this.inColumn > this.nextPrefixIndent || !this.atLineEnd) {
      this.putSpace(this.nextPrefixIndent);
      for (const character of prefix) {
        if (this.outColumn === this.inColumn) {
          break;
        }
        this.output += character;
        this.outColumn++;
      }
      if (!this.atLineEnd) {
        this.putSpace(this.inColumn - this.outColumn);
      }
      if (this.current === undefined && this.inColumn >= this.nextPrefixIndent + prefix.length) {
        this.output += "\n";
      }
    }
    while (!this.atLineEnd) {
      this.output += this.current ?? "";
      this.position++;
    }
    if (this.current === undefined) {
      return false;
    }
    this.position++;
    return true;
  }

  /** Whether the next line belongs to the paragraph, apart from its indentation. */
  private sameParagraph(): boolean {
    return (
      this.nextPrefixIndent === this.prefixIndent &&
      this.inColumn >= this.nextPrefixIndent + this.settings.prefixFullLength &&
      !this.atLineEnd
    );
  }

  /** Reads the words of a line, then the prefix of the next one. */
  private getLine(): void {
    do {
      const start = this.position;
      this.position++;
      while (this.current !== undefined && !/[ \t\n\v\f\r]/u.test(this.current)) {
        this.position++;
      }
      const text = this.input.slice(start, this.position);
      this.inColumn += text.length;
      const before = this.inColumn;
      this.getSpace();
      const space = this.inColumn - before;
      const period = /[.?!][)\]'"]*$/u.test(text);
      const final = this.current === undefined || (period && (this.current === "\n" || space > 1));
      const fixed = this.atLineEnd || this.settings.uniform;
      this.words.push({
        text,
        space: fixed ? (final ? 2 : 1) : space,
        paren: /^[(['`"]/u.test(text),
        punct: /[!-/:-@[-`{-~]$/u.test(text),
        period,
        final,
        bestCost: 0,
        lineLength: 0,
        nextBreak: 0,
      });
    } while (!this.atLineEnd);
    if (this.current !== undefined) {
      this.position++;
    }
    this.getPrefix();
  }

  private setOtherIndent(sameParagraph: boolean): void {
    const { split, crown, tagged } = this.settings;
    if (split) {
      this.otherIndent = this.firstIndent;
    } else if (crown) {
      this.otherIndent = sameParagraph ? this.inColumn : this.firstIndent;
    } else if (tagged) {
      if (sameParagraph && this.inColumn !== this.firstIndent) {
        this.otherIndent = this.inColumn;
      } else if (this.otherIndent === this.firstIndent) {
        // A paragraph with one line: the next one starts at another column than this.
        this.otherIndent = this.firstIndent === 0 ? DEFAULT_INDENT : 0;
      }
    } else {
      this.otherIndent = this.firstIndent;
    }
  }

  /** fmt.c's `fmt_paragraph`: finds the cheapest line breaks from the end to the start. */
  private formatParagraph(): void {
    const { words } = this;
    const { maxWidth } = this.settings;
    for (let start = words.length - 1; start >= 0; start--) {
      const first = words[start];
      if (first === undefined) {
        continue;
      }
      let best = Infinity;
      let length = (start === 0 ? this.firstIndent : this.otherIndent) + first.text.length;
      let next = start;
      do {
        next++;
        let cost = this.lineCost(next, length) + (words[next]?.bestCost ?? 0);
        if (start === 0 && this.lastLineLength > 0) {
          cost += raggedCost(length - this.lastLineLength);
        }
        if (cost < best) {
          best = cost;
          first.nextBreak = next;
          first.lineLength = length;
        }
        const added = words[next];
        if (added === undefined) {
          break;
        }
        length += (words[next - 1]?.space ?? 0) + added.text.length;
      } while (length < maxWidth);
      first.bestCost = best + this.baseCost(start);
    }
  }

  /** The cost of starting a line with the word at `index`. */
  private baseCost(index: number): number {
    const word = this.words[index];
    const before = this.words[index - 1];
    let cost = LINE_COST;
    if (before?.period === true) {
      cost += before.final ? -SENTENCE_BONUS : NO_BREAK_COST;
    } else if (before?.punct === true) {
      cost -= PUNCT_BONUS;
    } else if (before !== undefined && this.words[index - 2]?.final === true) {
      cost += widowCost(before.text.length);
    }
    if (word?.paren === true) {
      cost -= PAREN_BONUS;
    } else if (word?.final === true) {
      cost += orphanCost(word.text.length);
    }
    return cost;
  }

  /** The cost of a line of `length` before the word at `next`. */
  private lineCost(next: number, length: number): number {
    const word = this.words[next];
    if (word === undefined) {
      return 0;
    }
    let cost = shortCost(this.settings.goalWidth - length);
    if (word.nextBreak !== this.words.length) {
      cost += raggedCost(length - word.lineLength);
    }
    return cost;
  }

  private putParagraph(): void {
    let start = 0;
    while (start < this.words.length) {
      const next = this.words[start]?.nextBreak ?? this.words.length;
      this.putLine(start, next, start === 0 ? this.firstIndent : this.otherIndent);
      start = next;
    }
  }

  private putLine(start: number, end: number, indent: number): void {
    this.outColumn = 0;
    this.putSpace(this.prefixIndent);
    this.output += this.settings.prefix;
    this.outColumn += this.settings.prefix.length;
    this.putSpace(indent - this.outColumn);
    for (const [index, word] of this.words.slice(start, end).entries()) {
      this.output += word.text;
      this.outColumn += word.text.length;
      if (start + index < end - 1) {
        this.putSpace(word.space);
      }
    }
    this.lastLineLength = this.outColumn;
    this.output += "\n";
  }

  /** Writes `space` columns, with tabs if the input had some. */
  private putSpace(space: number): void {
    const target = this.outColumn + space;
    if (this.tabs) {
      const tabTarget = Math.trunc(target / TAB_WIDTH) * TAB_WIDTH;
      if (this.outColumn + 1 < tabTarget) {
        while (this.outColumn < tabTarget) {
          this.output += "\t";
          this.outColumn = (Math.trunc(this.outColumn / TAB_WIDTH) + 1) * TAB_WIDTH;
        }
      }
    }
    while (this.outColumn < target) {
      this.output += " ";
      this.outColumn++;
    }
  }
}

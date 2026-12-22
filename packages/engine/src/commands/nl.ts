// The coreutils command `nl` 9.7, following `src/nl.c`: writes its inputs with line numbers. By
// default only lines that are not empty get one; `-b a` numbers all lines, `-b pBRE` those that
// match a pattern. The lines `\:\:\:`, `\:\:` and `\:` start the header, body and footer of a
// logical page, which `-h` and `-f` number and at which the numbers start again (unless `-p`).
// All inputs count as one text.

import { type CommandInvocation, defineCommand, type OptionFailure } from "../command-registry";
import { translatePattern } from "../grep-pattern";
import type { CommandResult } from "../interpreter";
import { MAX_TEXT_LENGTH } from "../limits";
import type { ParsedOption } from "../options";
import { localeQuote } from "../quote";
import { compileRegex, matchBudget, type MatchBudget, type Matcher } from "../regex";
import { xnumtoumax } from "../xstrtol";
import {
  complain,
  fail,
  FAILURE,
  filterInputs,
  hasOption,
  HELP_AND_VERSION,
  LARGE_OUTPUT,
  lastArgument,
  splitRecords,
  toByteString,
  usageError,
} from "./text-input";

type NlOption =
  | "header-numbering"
  | "body-numbering"
  | "footer-numbering"
  | "starting-line-number"
  | "line-increment"
  | "no-renumber"
  | "join-blank-lines"
  | "number-separator"
  | "number-width"
  | "number-format"
  | "section-delimiter"
  | "help"
  | "version";

/** The options with a number, and the messages for invalid ones. */
const NUMBER_ERRORS: Partial<Record<NlOption, string>> = {
  "starting-line-number": "invalid starting line number",
  "line-increment": "invalid line number increment",
  "join-blank-lines": "invalid line number of blank lines",
  "number-width": "invalid line number field width",
};

export const nl = defineCommand<NlOption>({
  name: "nl",
  options: [
    { id: "header-numbering", short: "h", long: "header-numbering", argument: "required" },
    { id: "body-numbering", short: "b", long: "body-numbering", argument: "required" },
    { id: "footer-numbering", short: "f", long: "footer-numbering", argument: "required" },
    { id: "starting-line-number", short: "v", long: "starting-line-number", argument: "required" },
    { id: "line-increment", short: "i", long: "line-increment", argument: "required" },
    { id: "no-renumber", short: "p", long: "no-renumber", argument: "none" },
    { id: "join-blank-lines", short: "l", long: "join-blank-lines", argument: "required" },
    { id: "number-separator", short: "s", long: "number-separator", argument: "required" },
    { id: "number-width", short: "w", long: "number-width", argument: "required" },
    { id: "number-format", short: "n", long: "number-format", argument: "required" },
    { id: "section-delimiter", short: "d", long: "section-delimiter", argument: "required" },
    ...HELP_AND_VERSION,
  ],
  simulated: [
    "header-numbering",
    "body-numbering",
    "footer-numbering",
    "starting-line-number",
    "line-increment",
    "no-renumber",
    "join-blank-lines",
    "number-separator",
    "number-width",
    "number-format",
    "section-delimiter",
  ],
  usageErrorStatus: FAILURE,
  checkOption: checkNlOption,
  run: runNl,
});

/** The smallest and largest numbers nl.c accepts for its options. */
function numberRange(id: NlOption): readonly [bigint, bigint] {
  if (id === "number-width") {
    return [1n, 2n ** 31n - 1n];
  }
  return id === "join-blank-lines" ? [1n, 2n ** 63n - 1n] : [-(2n ** 63n), 2n ** 63n - 1n];
}

function checkNlOption(option: ParsedOption<NlOption>): OptionFailure | undefined {
  const argument = option.argument ?? "";
  const message = NUMBER_ERRORS[option.id];
  if (message === undefined) {
    return undefined;
  }
  const failure = (reason: string): OptionFailure => ({
    message: `${message}: ${localeQuote(argument)}${reason}`,
    tryHelp: false,
  });
  const value = readInteger(argument);
  if (value === undefined) {
    return failure("");
  }
  const [minimum, maximum] = numberRange(option.id);
  if (value >= minimum && value <= maximum) {
    return undefined;
  }
  const overflow = value > 2n ** 31n - 1n || value < -(2n ** 31n);
  return failure(
    overflow ? ": Value too large for defined data type" : ": Numerical result out of range",
  );
}

/** A decimal integer with an optional sign, as `xdectoimax` reads it. */
function readInteger(text: string): bigint | undefined {
  const negative = text.startsWith("-");
  const value = xnumtoumax(negative ? text.slice(1) : text, "");
  if (value === undefined || (negative && !/^-\d/u.test(text))) {
    return undefined;
  }
  return negative ? -value : value;
}

/** Which lines of a section get a number: all, those with text, none, or those that match. */
type Style = "a" | "t" | "n" | Matcher;

const FORMATS = ["ln", "rn", "rz"] as const;

function runNl(invocation: CommandInvocation<NlOption>): CommandResult {
  const { options } = invocation;
  const sections = [
    ["header-numbering", "header", "n"],
    ["body-numbering", "body", "t"],
    ["footer-numbering", "footer", "n"],
  ] as const;
  const styles: Style[] = [];
  let invalid = false;
  for (const [id, section, preset] of sections) {
    const argument = lastArgument(options, id) ?? preset;
    if (argument.startsWith("p")) {
      const translated = translatePattern(argument.slice(1), "basic");
      if (!translated.ok) {
        return fail(invocation, translated.error);
      }
      const matcher = compileRegex(translated.regex, false);
      if (matcher === "too-complex") {
        return { stop: { key: "complex-pattern-not-simulated" } };
      }
      styles.push(matcher);
    } else if (argument === "a" || argument === "t" || argument === "n") {
      styles.push(argument);
    } else {
      complain(invocation, `invalid ${section} numbering style: ${localeQuote(argument)}`);
      invalid = true;
    }
  }
  const formatArgument = lastArgument(options, "number-format") ?? "rn";
  const format = FORMATS.find((known) => known === formatArgument);
  if (format === undefined) {
    return usageError(invocation, `invalid line numbering format: ${localeQuote(formatArgument)}`);
  }
  const [header, body, footer] = styles;
  if (invalid || header === undefined || body === undefined || footer === undefined) {
    invocation.stderr(`Try '${invocation.name} --help' for more information.\n`);
    return { exitStatus: FAILURE };
  }
  if (Number(lastArgument(options, "number-width") ?? "0") > MAX_TEXT_LENGTH) {
    return LARGE_OUTPUT;
  }
  const numbering = new Numbering(invocation, { header, body, footer }, format);
  return filterInputs(invocation, (text) => numbering.number(text));
}

interface SectionStyles {
  readonly header: Style;
  readonly body: Style;
  readonly footer: Style;
}

class Numbering {
  private style: Style;
  private line: bigint;
  private blankLines = 0n;
  private readonly start: bigint;
  private readonly increment: bigint;
  private readonly width: number;
  private readonly separator: string;
  private readonly joined: bigint;
  private readonly delimiter: string;
  private readonly budget: MatchBudget = matchBudget();

  constructor(
    private readonly invocation: CommandInvocation<NlOption>,
    private readonly styles: SectionStyles,
    private readonly format: (typeof FORMATS)[number],
  ) {
    const number = (id: NlOption, preset: bigint) =>
      readInteger(lastArgument(invocation.options, id) ?? "") ?? preset;
    this.style = styles.body;
    this.start = number("starting-line-number", 1n);
    this.line = this.start;
    this.increment = number("line-increment", 1n);
    this.width = Number(number("number-width", 6n));
    this.joined = number("join-blank-lines", 1n);
    this.separator = lastArgument(invocation.options, "number-separator") ?? "\t";
    const delimiter = lastArgument(invocation.options, "section-delimiter") ?? "\\:";
    // One character leaves the second one of the delimiter at its default.
    this.delimiter = delimiter.length === 1 ? `${delimiter}:` : delimiter;
  }

  /** Writes `text` with numbers; returns the stop for a pattern that takes too many steps. */
  number(text: string): Extract<CommandResult, { stop: unknown }> | undefined {
    for (const record of splitRecords(text, "\n").records) {
      const section = this.sectionStart(record);
      if (section !== undefined) {
        this.style = section;
        if (!hasOption(this.invocation, "no-renumber")) {
          this.line = this.start;
        }
        this.invocation.stdout("\n");
        continue;
      }
      const numbered = this.isNumbered(record);
      if (numbered === "too-complex") {
        return { stop: { key: "complex-pattern-not-simulated" } };
      }
      const prefix = numbered
        ? this.nextNumber() + this.separator
        : " ".repeat(this.width + toByteString(this.separator).length);
      this.invocation.stdout(`${prefix}${record}\n`);
    }
    return undefined;
  }

  /** The style of the section that the line `record` starts, if it is a delimiter line. */
  private sectionStart(record: string): Style | undefined {
    if (this.delimiter === "") {
      return undefined;
    }
    switch (record) {
      case this.delimiter.repeat(3):
        return this.styles.header;
      case this.delimiter.repeat(2):
        return this.styles.body;
      case this.delimiter:
        return this.styles.footer;
      default:
        return undefined;
    }
  }

  private isNumbered(record: string): boolean | "too-complex" {
    switch (this.style) {
      case "a": {
        if (this.joined <= 1n || record !== "") {
          this.blankLines = 0n;
          return true;
        }
        this.blankLines++;
        if (this.blankLines < this.joined) {
          return false;
        }
        this.blankLines = 0n;
        return true;
      }
      case "t":
        return record !== "";
      case "n":
        return false;
      default: {
        const found = this.style.search(Array.from(record), 0, this.budget, true);
        return found === "too-complex" ? found : found !== "none";
      }
    }
  }

  private nextNumber(): string {
    const text = this.line.toString();
    this.line += this.increment;
    switch (this.format) {
      case "ln":
        return text.padEnd(this.width);
      case "rn":
        return text.padStart(this.width);
      case "rz":
        return text.startsWith("-")
          ? `-${text.slice(1).padStart(this.width - 1, "0")}`
          : text.padStart(this.width, "0");
    }
  }
}

// The coreutils command `join` 9.7, following `src/join.c`: joins the lines of two files that have
// the same first field, or the fields of `-1`, `-2` and `-j`. Fields are words, or end at the
// character of `-t`. `-a` and `-v` write lines without a partner too, `-o` chooses the fields, `-e`
// fills empty ones. Both files must be sorted by the join field; join.c only complains about the
// order once a line found no partner, unless `--check-order` or `--nocheck-order` is given. The
// obsolete forms (`-j1 FIELD`, `-o` with several arguments) are not read.

import { compareNames } from "../collation";
import { type CommandInvocation, defineCommand, type OptionFailure } from "../command-registry";
import type { CommandResult } from "../interpreter";
import type { ParsedOption } from "../options";
import { localeQuote, shellQuote } from "../quote";
import { xnumtoumax } from "../xstrtol";
import { STDIN_OPERAND } from "./head-tail";
import {
  complain,
  fail,
  FAILURE,
  hasOption,
  HELP_AND_VERSION,
  lastArgument,
  needsTwoOperands,
} from "./text-input";
import { readTwoFiles } from "./two-files";

type JoinOption =
  | "ignore-case"
  | "check-order"
  | "nocheck-order"
  | "zero-terminated"
  | "header"
  | "unpairable"
  | "only-unpairable"
  | "empty"
  | "field-1"
  | "field-2"
  | "field"
  | "format"
  | "separator"
  | "help"
  | "version";

export const join = defineCommand<JoinOption>({
  name: "join",
  options: [
    { id: "ignore-case", short: "i", long: "ignore-case", argument: "none" },
    { id: "check-order", long: "check-order", argument: "none" },
    { id: "nocheck-order", long: "nocheck-order", argument: "none" },
    { id: "zero-terminated", short: "z", long: "zero-terminated", argument: "none" },
    { id: "header", long: "header", argument: "none" },
    { id: "unpairable", short: "a", argument: "required" },
    { id: "only-unpairable", short: "v", argument: "required" },
    { id: "empty", short: "e", argument: "required" },
    { id: "field-1", short: "1", argument: "required" },
    { id: "field-2", short: "2", argument: "required" },
    { id: "field", short: "j", argument: "required" },
    { id: "format", short: "o", argument: "required" },
    { id: "separator", short: "t", argument: "required" },
    ...HELP_AND_VERSION,
  ],
  simulated: [
    "ignore-case",
    "check-order",
    "nocheck-order",
    "zero-terminated",
    "header",
    "unpairable",
    "only-unpairable",
    "empty",
    "field-1",
    "field-2",
    "field",
    "format",
    "separator",
  ],
  usageErrorStatus: FAILURE,
  checkOption: checkJoinOption,
  run: runJoin,
});

/** A 1-based field number of join, or `undefined`; one that is too large is beyond every line. */
function fieldNumber(text: string): number | undefined {
  const value = xnumtoumax(text, "");
  return value === undefined || value === 0n ? undefined : Number(value);
}

function checkJoinOption(
  option: ParsedOption<JoinOption>,
  before: readonly ParsedOption<JoinOption>[],
): OptionFailure | undefined {
  const failure = (message: string): OptionFailure => ({ message, tryHelp: false });
  const argument = option.argument ?? "";
  switch (option.id) {
    case "unpairable":
    case "only-unpairable":
      return argument === "1" || argument === "2"
        ? undefined
        : failure(`invalid field number: ${localeQuote(argument)}`);
    case "field-1":
    case "field-2":
    case "field":
      return fieldNumber(argument) === undefined
        ? failure(`invalid field number: ${localeQuote(argument)}`)
        : undefined;
    case "empty": {
      const earlier = lastArgument(before, "empty");
      return earlier !== undefined && earlier !== argument
        ? failure("conflicting empty-field replacement strings")
        : undefined;
    }
    case "format": {
      const format = argument === "auto" ? [] : parseFormat(argument);
      return typeof format === "string" ? failure(format) : undefined;
    }
    case "separator": {
      if (Array.from(argument).length > 1 && argument !== "\\0") {
        return failure(`multi-character tab ${localeQuote(argument)}`);
      }
      const earlier = lastArgument(before, "separator");
      return earlier !== undefined && earlier !== argument
        ? failure("incompatible tabs")
        : undefined;
    }
    case "ignore-case":
    case "check-order":
    case "nocheck-order":
    case "zero-terminated":
    case "header":
    case "help":
    case "version":
      return undefined;
  }
}

/** A field of `-o`: the join field, or a 0-based field of one file. */
type OutputField = { readonly file: 0 } | { readonly file: 1 | 2; readonly field: number };

/** Reads the list of `-o`, or returns join's error for it. */
function parseFormat(list: string): readonly OutputField[] | string {
  const fields: OutputField[] = [];
  for (const item of list.split(/[, \t]/u)) {
    if (item === "0") {
      fields.push({ file: 0 });
      continue;
    }
    const file = item.startsWith("1") ? 1 : 2;
    if (!/^[012]/u.test(item)) {
      return `invalid file number in field spec: ${localeQuote(item)}`;
    }
    if (item.startsWith("0") || item[1] !== ".") {
      return `invalid field specifier: ${localeQuote(item)}`;
    }
    const number = fieldNumber(item.slice(2));
    if (number === undefined) {
      return `invalid field number: ${localeQuote(item.slice(2))}`;
    }
    fields.push({ file, field: number - 1 });
  }
  return fields;
}

/** A line and its fields. */
interface JoinLine {
  readonly text: string;
  readonly fields: readonly string[];
}

/** The lines of one input and how far `join` has read them. */
class JoinFile {
  /** The number of lines read so far. */
  private read = 0;
  private reported = false;

  constructor(
    private readonly lines: readonly JoinLine[],
    /** Checks the order of two lines; returns whether it reported a problem. */
    private readonly report: (previous: JoinLine, line: JoinLine, number: number) => boolean,
  ) {}

  /** Reads the next line and checks that it does not sort before the last one. */
  next(checksOrder: boolean): JoinLine | undefined {
    const line = this.lines[this.read];
    const previous = checksOrder ? this.lines[this.read - 1] : undefined;
    if (line === undefined) {
      return undefined;
    }
    this.read++;
    if (previous !== undefined && !this.reported) {
      this.reported = this.report(previous, line, this.read);
    }
    return line;
  }

  get isDisordered(): boolean {
    return this.reported;
  }
}

/** Ends `join` after `--check-order` found a problem. */
class OrderError extends Error {}

function runJoin(invocation: CommandInvocation<JoinOption>): CommandResult {
  const { options } = invocation;
  const operandError = needsTwoOperands(invocation);
  if (operandError !== undefined) {
    return operandError;
  }
  const joinFields: [number | undefined, number | undefined] = [undefined, undefined];
  for (const option of options) {
    const number = fieldNumber(option.argument ?? "");
    for (const file of [0, 1] as const) {
      if (option.id !== "field" && option.id !== `field-${file === 0 ? "1" : "2"}`) {
        continue;
      }
      const earlier = joinFields[file];
      if (earlier !== undefined && earlier !== number) {
        return fail(invocation, `incompatible join fields ${String(earlier)}, ${String(number)}`);
      }
      joinFields[file] = number;
    }
  }
  const [name1 = "", name2 = ""] = invocation.operands;
  if (name1 === STDIN_OPERAND && name2 === STDIN_OPERAND) {
    return fail(invocation, "both files cannot be standard input");
  }
  const end = hasOption(invocation, "zero-terminated") ? "\0" : "\n";
  const files = readTwoFiles(invocation, end, () => "read error");
  if (!("first" in files)) {
    return files;
  }
  const run = new Join(invocation, [(joinFields[0] ?? 1) - 1, (joinFields[1] ?? 1) - 1], end, [
    shellQuote(name1),
    shellQuote(name2),
  ]);
  return run.run(files.first, files.second);
}

class Join {
  private readonly separator: string | undefined;
  private readonly format: readonly OutputField[] | "auto" | undefined;
  private readonly filler: string;
  private readonly unpairable: readonly [boolean, boolean];
  private readonly pairable: boolean;
  private seenUnpairable = false;
  /** The numbers of fields that `-o auto` writes. */
  private automatic: readonly [number, number] | undefined;

  constructor(
    private readonly invocation: CommandInvocation<JoinOption>,
    private readonly joinFields: readonly [number, number],
    private readonly end: string,
    private readonly names: readonly [string, string],
  ) {
    const { options } = invocation;
    const separator = lastArgument(options, "separator");
    // An empty `-t` makes the whole line one field, `\0` stands for NUL.
    this.separator = separator === "" ? "\n" : separator === "\\0" ? "\0" : separator;
    const formats = options
      .filter((option) => option.id === "format")
      .map((option) => option.argument ?? "");
    this.format = formats.includes("auto")
      ? "auto"
      : formats.length === 0
        ? undefined
        : formats.flatMap((list) => {
            const fields = parseFormat(list);
            return typeof fields === "string" ? [] : fields;
          });
    this.filler = lastArgument(options, "empty") ?? "";
    const wants = (file: string) =>
      options.some(
        ({ id, argument }) =>
          (id === "unpairable" || id === "only-unpairable") && argument === file,
      );
    this.unpairable = [wants("1"), wants("2")];
    this.pairable = !hasOption(invocation, "only-unpairable");
  }

  run(first: readonly string[], second: readonly string[]): CommandResult {
    const files = [this.file(first, 0), this.file(second, 1)] as const;
    try {
      this.join(...files);
    } catch (error) {
      if (error instanceof OrderError) {
        return { exitStatus: FAILURE };
      }
      throw error;
    }
    if (files.some((file) => file.isDisordered)) {
      return fail(this.invocation, "input is not in sorted order");
    }
    return { exitStatus: 0 };
  }

  private file(lines: readonly string[], index: 0 | 1): JoinFile {
    const split = lines.map((text) => ({ text, fields: this.split(text) }));
    const always = hasOption(this.invocation, "check-order");
    const never = hasOption(this.invocation, "nocheck-order");
    return new JoinFile(split, (previous, line, number) => {
      const field = this.joinFields[index];
      if (never || !(always || this.seenUnpairable)) {
        return false;
      }
      if (this.compare(previous.fields[field], line.fields[field]) <= 0) {
        return false;
      }
      const place = `${this.names[index]}:${String(number)}`;
      complain(this.invocation, `${place}: is not sorted: ${line.text}`);
      if (always) {
        throw new OrderError();
      }
      return true;
    });
  }

  private split(line: string): readonly string[] {
    if (this.separator !== undefined) {
      return line === "" ? [] : line.split(this.separator);
    }
    // Blanks at the start are skipped; blanks at the end leave an empty field.
    const trimmed = line.replace(/^[ \t\n]+/u, "");
    return trimmed === "" ? [] : trimmed.split(/[ \t\n]+/u);
  }

  private compare(a = "", b = ""): number {
    if (hasOption(this.invocation, "ignore-case")) {
      const x = a.toUpperCase();
      const y = b.toUpperCase();
      return x === y ? 0 : x < y ? -1 : 1;
    }
    return a === "" || b === "" ? a.length - b.length : compareNames(a, b);
  }

  private compareLines(a: JoinLine, b: JoinLine): number {
    return this.compare(a.fields[this.joinFields[0]], b.fields[this.joinFields[1]]);
  }

  /** join.c's `join`: reads groups of lines with the same field from both files. */
  private join(file1: JoinFile, file2: JoinFile): void {
    let line1 = file1.next(true);
    let line2 = file2.next(true);
    if (this.format === "auto") {
      this.automatic = [line1?.fields.length ?? 0, line2?.fields.length ?? 0];
    }
    if (hasOption(this.invocation, "header") && (line1 ?? line2) !== undefined) {
      this.write(line1, line2);
      // The order check starts after the header.
      line1 = line1 === undefined ? undefined : file1.next(false);
      line2 = line2 === undefined ? undefined : file2.next(false);
    }
    while (line1 !== undefined && line2 !== undefined) {
      const order = this.compareLines(line1, line2);
      if (order < 0) {
        this.writeUnpaired(line1, 0);
        // The next line is read before the unpaired one counts for the order check.
        line1 = file1.next(true);
        this.seenUnpairable = true;
        continue;
      }
      if (order > 0) {
        this.writeUnpaired(line2, 1);
        line2 = file2.next(true);
        this.seenUnpairable = true;
        continue;
      }
      const group1 = [line1];
      const group2 = [line2];
      const [first1, first2] = [line1, line2];
      line1 = file1.next(true);
      while (line1 !== undefined && this.compareLines(line1, first2) === 0) {
        group1.push(line1);
        line1 = file1.next(true);
      }
      line2 = file2.next(true);
      while (line2 !== undefined && this.compareLines(first1, line2) === 0) {
        group2.push(line2);
        line2 = file2.next(true);
      }
      if (this.pairable) {
        for (const a of group1) {
          for (const b of group2) {
            this.write(a, b);
          }
        }
      }
    }
    this.finish(file1, line1, 0);
    this.finish(file2, line2, 1);
  }

  /** The rest of one file after the other one ended. */
  private finish(file: JoinFile, line: JoinLine | undefined, index: 0 | 1): void {
    if (line === undefined) {
      return;
    }
    this.seenUnpairable = true;
    for (let rest: JoinLine | undefined = line; rest !== undefined; rest = file.next(true)) {
      this.writeUnpaired(rest, index);
    }
  }

  private writeUnpaired(line: JoinLine, file: 0 | 1): void {
    if (this.unpairable[file]) {
      this.write(file === 0 ? line : undefined, file === 0 ? undefined : line);
    }
  }

  /** join.c's `prjoin`: writes the fields of a pair, or of one line without a partner. */
  private write(line1: JoinLine | undefined, line2: JoinLine | undefined): void {
    const [field1, field2] = this.joinFields;
    const key = line1 === undefined ? line2?.fields[field2] : line1.fields[field1];
    let fields: readonly (string | undefined)[];
    if (this.format === undefined || this.format === "auto") {
      const rest = (line: JoinLine | undefined, joined: number, count: number | undefined) =>
        Array.from({ length: count ?? line?.fields.length ?? 0 }, (_, index) => index)
          .filter((index) => index !== joined)
          .map((index) => line?.fields[index]);
      fields = [
        key,
        ...rest(line1, field1, this.automatic?.[0]),
        ...rest(line2, field2, this.automatic?.[1]),
      ];
    } else {
      fields = this.format.map((output) => {
        if (output.file === 0) {
          return key;
        }
        return (output.file === 1 ? line1 : line2)?.fields[output.field];
      });
    }
    const shown = fields.map((field) =>
      field === undefined || field === "" ? this.filler : field,
    );
    this.invocation.stdout(shown.join(this.separator ?? " ") + this.end);
  }
}

// The bash builtin `printf`, following bash 5.2's `printf.def`: writes its arguments in a format
// like printf(3), and starts the format again while arguments are left. Widths and precisions of
// texts count bytes, as in bash. `%a`, `%n` and `-v` with an array element are not simulated.

import { builtinError, defineBuiltin } from "../builtins";
import type { CommandNotice } from "../interpreter";
import { assignVariable, readonlyMessage } from "../session";
import { decodeUtf8, encodeCodePoint, encodeUtf8, isScalarValue } from "../utf8";
import { backslashQuoted } from "./bash-quote";
import { formatDate } from "./date-format";
import { isVariableName } from "./export";
import {
  type ConversionSpec,
  formatLongDouble,
  isFloatConversion,
  longDouble,
  type LongDouble,
  padNumber,
  readLongDouble,
} from "./printf-float";

const FAILURE = 1;
const USAGE_ERROR = 2;

const NEWLINE = 0x0a;

/** A byte that never occurs in valid UTF-8; it marks output that cannot be text. */
const INVALID_BYTE = 0xff;

const INTMAX_MAX = 2n ** 63n - 1n;
const INTMAX_MIN = -(2n ** 63n);
const UINTMAX_MAX = 2n ** 64n - 1n;

/** The largest width and precision, so that a format cannot ask for gigabytes. */
const MAX_WIDTH = 1_048_576;

const SIMPLE_ESCAPES: ReadonlyMap<string, number> = new Map([
  ["a", 0x07],
  ["b", 0x08],
  ["e", 0x1b],
  ["E", 0x1b],
  ["f", 0x0c],
  ["n", NEWLINE],
  ["r", 0x0d],
  ["t", 0x09],
  ["v", 0x0b],
  ["\\", 0x5c],
  ["'", 0x27],
  ['"', 0x22],
  ["?", 0x3f],
]);

/** Ends the output: after `\c` in `%b`, or after an error in the format. */
class PrintfEnd extends Error {
  constructor(readonly exitStatus: number) {
    super("the end of printf");
  }
}

/** Ends the command at something the game does not simulate. */
class PrintfStop extends Error {
  constructor(readonly notice: CommandNotice) {
    super(notice.key);
  }
}

export const printf = defineBuiltin({
  name: "printf",
  options: ["v"],
  withArgument: ["v"],
  simulated: ["v"],
  usage: "printf [-v var] format [arguments]",
  run: ({ session, name, clock, optionArguments, operands, stdout, stderr }) => {
    const variable = optionArguments.get("v");
    if (variable !== undefined && !isVariableName(variable)) {
      if (/^[A-Za-z_]\w*\[.+\]$/u.test(variable)) {
        return { stop: { key: "option-not-simulated", option: "-v" } };
      }
      stderr(builtinError(name, `\`${variable}': not a valid identifier`));
      return { exitStatus: USAGE_ERROR };
    }
    const [format, ...args] = operands;
    if (format === undefined) {
      stderr("printf: usage: printf [-v var] format [arguments]\n");
      return { exitStatus: USAGE_ERROR };
    }
    let bytes: number[] = [];
    // The terminal gets every finished line at once, so an error message comes after it.
    const flushLines = (): void => {
      const text = decodeUtf8(bytes.slice(0, bytes.lastIndexOf(NEWLINE) + 1));
      if (variable === undefined && text !== undefined && text !== "") {
        stdout(text);
        bytes = bytes.slice(bytes.lastIndexOf(NEWLINE) + 1);
      }
    };
    const printer = new Printer(args, clock.now(), {
      write: (more) => {
        for (const byte of more) {
          bytes.push(byte);
        }
        if (bytes.length > 2 * MAX_WIDTH) {
          throw new PrintfStop({ key: "large-output-not-simulated" });
        }
      },
      complain: (message) => {
        flushLines();
        stderr(builtinError(name, message));
      },
    });
    let exitStatus: number;
    try {
      exitStatus = printer.run(Array.from(format));
    } catch (failure) {
      if (failure instanceof PrintfStop) {
        return { stop: failure.notice };
      }
      if (!(failure instanceof PrintfEnd)) {
        throw failure;
      }
      exitStatus = failure.exitStatus;
    }
    const text = decodeUtf8(bytes);
    if (text === undefined) {
      return { stop: { key: "invalid-utf8-not-simulated" } };
    }
    if (variable !== undefined) {
      const changed = assignVariable(session, variable, text);
      if (changed === undefined) {
        stderr(`bash: ${readonlyMessage(variable)}\n`);
        return { exitStatus: 1 };
      }
      return { exitStatus, session: changed };
    }
    stdout(text);
    return { exitStatus };
  },
});

interface PrinterOutput {
  readonly write: (bytes: readonly number[]) => void;
  readonly complain: (message: string) => void;
}

class Printer {
  private next = 0;
  private exitStatus = 0;

  constructor(
    private readonly args: readonly string[],
    private readonly now: number,
    private readonly output: PrinterOutput,
  ) {}

  /** Writes `format` once, and again as long as it uses up arguments and some are left. */
  run(format: readonly string[]): number {
    let before: number;
    do {
      before = this.next;
      this.once(format);
    } while (this.next < this.args.length && this.next > before);
    return this.exitStatus;
  }

  private once(format: readonly string[]): void {
    let index = 0;
    while (index < format.length) {
      const character = format[index] ?? "";
      if (character === "\\") {
        const escape = this.escape(format, index + 1);
        this.output.write(escape.bytes);
        index = escape.end;
      } else if (character === "%" && format[index + 1] === "%") {
        this.output.write(encodeUtf8("%"));
        index += 2;
      } else if (character === "%") {
        index = this.conversion(format, index);
      } else {
        this.output.write(encodeUtf8(character));
        index++;
      }
    }
  }

  /** The escape whose letter is at `start`, after the backslash (`tescape`). */
  private escape(
    text: readonly string[],
    start: number,
  ): { readonly bytes: readonly number[]; readonly end: number } {
    const letter = text[start] ?? "";
    const simple = SIMPLE_ESCAPES.get(letter);
    if (simple !== undefined) {
      return { bytes: [simple], end: start + 1 };
    }
    const digits = (from: number, pattern: RegExp, maximum: number): string => {
      let count = 0;
      while (count < maximum && pattern.test(text[from + count] ?? "")) {
        count++;
      }
      return text.slice(from, from + count).join("");
    };
    const octal = digits(start, /^[0-7]$/u, 3);
    if (octal !== "") {
      return { bytes: [Number.parseInt(octal, 8) & 0xff], end: start + octal.length };
    }
    if (letter === "x" || letter === "u" || letter === "U") {
      const maximum = letter === "x" ? 2 : letter === "u" ? 4 : 8;
      const hex = digits(start + 1, /^[0-9a-f]$/iu, maximum);
      const end = start + 1 + hex.length;
      if (hex !== "") {
        const value = Number.parseInt(hex, 16);
        const bytes =
          letter === "x" ? [value] : isScalarValue(value) ? encodeCodePoint(value) : [INVALID_BYTE];
        return { bytes, end };
      }
      this.output.complain(
        letter === "x" ? "missing hex digit for \\x" : `missing unicode digit for \\${letter}`,
      );
    }
    return { bytes: encodeUtf8("\\"), end: start };
  }

  /** The conversion that starts with the `%` at `start`; returns where the format goes on. */
  private conversion(format: readonly string[], start: number): number {
    let index = start + 1;
    let flags = "";
    while ("-+ #0'".includes(format[index] ?? "x")) {
      flags += format[index] ?? "";
      index++;
    }
    const readNumber = (): number => {
      let text = "";
      while (/^\d$/u.test(format[index] ?? "")) {
        text += format[index] ?? "";
        index++;
      }
      return Math.min(Number(text), MAX_WIDTH);
    };
    let width: number;
    if (format[index] === "*") {
      index++;
      const value = this.smallInteger();
      flags += value < 0 ? "-" : "";
      width = Math.abs(value);
    } else {
      width = readNumber();
    }
    let precision: number | undefined;
    if (format[index] === ".") {
      index++;
      if (format[index] === "*") {
        index++;
        const value = this.smallInteger();
        precision = value < 0 ? undefined : value;
      } else {
        precision = readNumber();
      }
    }
    while ("hjlLtz".includes(format[index] ?? "x")) {
      index++;
    }
    const spec: ConversionSpec = { flags, width, precision };
    const letter = format[index];
    if (letter === undefined) {
      this.output.complain(`\`${format.slice(start).join("")}': missing format character`);
      throw new PrintfEnd(FAILURE);
    }
    if (letter === "(") {
      const close = format.indexOf(")", index);
      if (close === -1 || format[close + 1] !== "T") {
        this.output.complain(
          `warning: \`${format[close + 1] ?? ""}': invalid time format specification`,
        );
        throw new PrintfEnd(FAILURE);
      }
      this.date(format.slice(index + 1, close).join(""), spec);
      return close + 2;
    }
    this.convert(letter, spec);
    return index + 1;
  }

  private convert(letter: string, spec: ConversionSpec): void {
    switch (letter) {
      case "s":
        this.text(encodeUtf8(this.argument() ?? ""), spec);
        return;
      case "c":
        this.text(encodeUtf8(this.argument() ?? "").slice(0, 1), { ...spec, precision: undefined });
        return;
      case "q":
        this.text(encodeUtf8(backslashQuoted(this.argument() ?? "")), spec);
        return;
      case "Q": {
        const bytes = encodeUtf8(this.argument() ?? "").slice(0, spec.precision);
        const quoted = backslashQuoted(decodeUtf8(bytes) ?? "");
        this.text(encodeUtf8(quoted), { ...spec, precision: undefined });
        return;
      }
      case "b":
        this.expanded(this.argument() ?? "", spec);
        return;
      case "d":
      case "i":
        this.integer(this.number(INTMAX_MIN, INTMAX_MAX), 10, spec);
        return;
      case "u":
      case "o":
      case "x":
      case "X": {
        const value = BigInt.asUintN(64, this.number(-UINTMAX_MAX, UINTMAX_MAX));
        const base = letter === "u" ? 10 : letter === "o" ? 8 : 16;
        this.integer(value, base, { ...spec, flags: spec.flags.replace(/[+ ]/gu, "") }, letter);
        return;
      }
      case "a":
      case "A":
      case "n":
        throw new PrintfStop({ key: "option-not-simulated", option: `%${letter}` });
      default:
        if (isFloatConversion(letter)) {
          this.output.write(encodeUtf8(formatLongDouble(this.float(), letter, spec)));
          return;
        }
        this.output.complain(`\`${letter}': invalid format character`);
        throw new PrintfEnd(FAILURE);
    }
  }

  private argument(): string | undefined {
    const argument = this.args[this.next];
    this.next += argument === undefined ? 0 : 1;
    return argument;
  }

  /** Writes the bytes of a text with the width and precision of `spec`. */
  private text(bytes: readonly number[], { flags, width, precision }: ConversionSpec): void {
    const shown = precision === undefined ? bytes : bytes.slice(0, precision);
    const padding = new Array<number>(Math.max(0, width - shown.length)).fill(0x20);
    this.output.write(flags.includes("-") ? [...shown, ...padding] : [...padding, ...shown]);
  }

  /** `%b`: the argument with its escapes; `\c` ends all output. */
  private expanded(argument: string, spec: ConversionSpec): void {
    const characters = Array.from(argument);
    const bytes: number[] = [];
    let index = 0;
    while (index < characters.length) {
      const character = characters[index] ?? "";
      index++;
      if (character !== "\\") {
        bytes.push(...encodeUtf8(character));
        continue;
      }
      if (characters[index] === "c") {
        this.text(bytes, spec);
        throw new PrintfEnd(this.exitStatus);
      }
      // Here an octal number may have a 0 in front of its three digits.
      const skip = /^0[0-7]$/u.test(characters.slice(index, index + 2).join("")) ? 1 : 0;
      const escape = this.escape(characters, index + skip);
      bytes.push(...escape.bytes);
      index = escape.end;
    }
    this.text(bytes, spec);
  }

  private integer(value: bigint, base: number, spec: ConversionSpec, letter = "d"): void {
    const magnitude = value < 0n ? -value : value;
    let digits = magnitude.toString(base);
    if (spec.precision !== undefined) {
      digits = spec.precision === 0 && value === 0n ? "" : digits.padStart(spec.precision, "0");
    }
    let prefix = "";
    if (spec.flags.includes("#")) {
      if (letter === "o" && !digits.startsWith("0")) {
        digits = `0${digits}`;
      } else if (base === 16 && value !== 0n) {
        prefix = "0x";
      }
    }
    // The zeros of the flag `0` go between the prefix and the digits; a precision turns it off.
    const zeros = spec.precision === undefined;
    const padded = padNumber(digits, value < 0n, { ...spec, width: 0 }, false);
    let text = prefix + padded;
    if (text.length < spec.width) {
      const isFilled = zeros && spec.flags.includes("0") && !spec.flags.includes("-");
      text = isFilled
        ? prefix +
          padNumber(digits, value < 0n, { ...spec, width: spec.width - prefix.length }, true)
        : spec.flags.includes("-")
          ? text.padEnd(spec.width)
          : text.padStart(spec.width);
    }
    this.output.write(encodeUtf8(letter === "X" ? text.toUpperCase() : text));
  }

  /** `%(FORMAT)T`: a time in seconds since the epoch; -1, or no argument, is now. */
  private date(format: string, spec: ConversionSpec): void {
    const seconds = this.args[this.next] === undefined ? -1n : this.number(INTMAX_MIN, INTMAX_MAX);
    if (seconds === -2n) {
      // The time at which the shell started.
      throw new PrintfStop({ key: "option-not-simulated", option: "%(...)T" });
    }
    const time = seconds === -1n ? this.now : Number(seconds) * 1000;
    if (!Number.isSafeInteger(time)) {
      throw new PrintfStop({ key: "option-not-simulated", option: "%(...)T" });
    }
    this.text(encodeUtf8(formatDate(format === "" ? "%X" : format, time)), spec);
  }

  /** The value of `'a` and `"a`: the code point of the character after the quote. */
  private characterCode(argument: string): bigint | undefined {
    return /^['"]/u.test(argument) ? BigInt(argument.slice(1).codePointAt(0) ?? 0) : undefined;
  }

  private invalidNumber(argument: string): void {
    const kind = /^0\d/u.test(argument) ? "octal " : argument.startsWith("0x") ? "hex " : "";
    this.output.complain(`${argument}: invalid ${kind}number`);
    this.exitStatus = FAILURE;
  }

  /** The next argument as an integer like strtoimax(3) with base 0, from `min` to `max`. */
  private number(min: bigint, max: bigint): bigint {
    const argument = this.argument();
    if (argument === undefined) {
      return 0n;
    }
    const code = this.characterCode(argument);
    if (code !== undefined) {
      return code;
    }
    const [all = "", sign, digits = ""] =
      /^[\t-\r ]*([-+]?)(0x[0-9a-f]+|0[0-7]*|[1-9]\d*)/iu.exec(argument) ?? [];
    if (all.length < argument.length) {
      this.invalidNumber(argument);
    }
    if (digits === "") {
      return 0n;
    }
    const magnitude = BigInt(/^0[0-7]/u.test(digits) ? `0o${digits.slice(1)}` : digits);
    const value = sign === "-" ? -magnitude : magnitude;
    if (value < min || value > max) {
      this.output.complain(`warning: ${argument}: Numerical result out of range`);
      this.exitStatus = FAILURE;
      return value < min && min === INTMAX_MIN ? min : max;
    }
    return value;
  }

  private smallInteger(): number {
    const value = Number(this.number(INTMAX_MIN, INTMAX_MAX));
    return Math.max(-MAX_WIDTH, Math.min(MAX_WIDTH, value));
  }

  private float(): LongDouble {
    const argument = this.argument();
    if (argument === undefined) {
      return longDouble(0n, 1n, false);
    }
    const code = this.characterCode(argument);
    if (code !== undefined) {
      return longDouble(code, 1n, false);
    }
    const { value, length } = readLongDouble(argument);
    if (length < argument.length) {
      this.invalidNumber(argument);
    }
    return value;
  }
}

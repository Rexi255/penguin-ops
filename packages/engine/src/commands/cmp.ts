// `cmp` of diffutils 3.10: compares two files byte by byte and reports the first difference,
// `a b differ: byte 5, line 1`, or that one file ends before the other. `-b` adds the bytes,
// `-l` lists every difference, `-s` writes nothing, `-i` skips bytes at the start and `-n` limits
// how many are compared. The second file is standard input if it is missing. The exit status is 0
// if the files are the same, 1 if they differ and 2 after an error.

import type { CommandInvocation } from "../command-registry";
import type { CommandResult } from "../interpreter";
import type { ParsedOption } from "../options";
import { encodeUtf8 } from "../utf8";
import { UINTMAX_MAX, xstrtoumax } from "../xstrtol";
import { openInput, STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";
import { defineUsageCommand } from "./usage-command";

const SAME = 0;
const DIFFERENT = 1;
const TROUBLE = 2;

/** The suffixes that byte counts may have. */
const SUFFIXES = "kKMGTPEZY0";

const NEWLINE = 0x0a;

type CmpOption =
  | "print-bytes"
  | "print-chars"
  | "ignore-initial"
  | "verbose"
  | "bytes"
  | "silent"
  | "version"
  | "help";

export const cmp = defineUsageCommand<CmpOption>({
  name: "cmp",
  options: [
    { id: "print-bytes", short: "b", long: "print-bytes", argument: "none" },
    { id: "print-chars", short: "c", long: "print-chars", argument: "none" },
    { id: "ignore-initial", short: "i", long: "ignore-initial", argument: "required" },
    { id: "verbose", short: "l", long: "verbose", argument: "none" },
    { id: "bytes", short: "n", long: "bytes", argument: "required" },
    { id: "silent", short: "s", long: "silent", argument: "none" },
    { id: "silent", long: "quiet", argument: "none" },
    { id: "version", short: "v", long: "version", argument: "none" },
    { id: "help", long: "help", argument: "none" },
  ],
  simulated: ["print-bytes", "print-chars", "ignore-initial", "verbose", "bytes", "silent"],
  usageErrorStatus: TROUBLE,
  usage: tryHelp,
  checkOption,
  run,
});

function tryHelp(name: string): string {
  return `${name}: Try '${name} --help' for more information.\n`;
}

/** A count of bytes, or `undefined` if it is no number. */
function byteCount(text: string): number | undefined {
  const { status, value } = xstrtoumax(text, SUFFIXES);
  return (status === "ok" || status === "overflow") && /^[\s+]*[0-9]/u.test(text)
    ? Number(value)
    : undefined;
}

/** The bytes to skip in both files: `SKIP` or `SKIP1:SKIP2`. */
function skips(text: string): readonly [number, number] | undefined {
  const [first = "", second = first, ...more] = text.split(":");
  const counts = [byteCount(first), byteCount(second)] as const;
  return counts[0] === undefined || counts[1] === undefined || more.length > 0
    ? undefined
    : [counts[0], counts[1]];
}

function invalid(option: string, text: string): string {
  return `invalid --${option} value ‘${text}’`;
}

function checkOption({ id, argument = "" }: ParsedOption<CmpOption>): string | undefined {
  if (id === "ignore-initial" && skips(argument) === undefined) {
    return invalid("ignore-initial", argument);
  }
  if (id === "bytes" && byteCount(argument) === undefined) {
    return invalid("bytes", argument);
  }
  return undefined;
}

function run(invocation: CommandInvocation<CmpOption>): CommandResult {
  const { name, args, operands, options, stdout, stderr } = invocation;
  const usageError = (message: string): CommandResult => {
    stderr(`${name}: ${message}\n${tryHelp(name)}`);
    return { exitStatus: TROUBLE };
  };
  const has = (id: CmpOption): boolean => options.some((option) => option.id === id);
  const silent = has("silent");
  const verbose = has("verbose");
  const printBytes = has("print-bytes") || has("print-chars");
  if (silent && verbose) {
    return usageError("options -l and -s are incompatible");
  }
  const [first, second = STDIN_OPERAND, ...rest] = operands;
  if (first === undefined) {
    return usageError(`missing operand after ‘${args.at(-1) ?? name}’`);
  }
  let skip: [number, number] = [0, 0];
  for (const option of options) {
    if (option.id === "ignore-initial") {
      const [skip0, skip1] = skips(option.argument ?? "") ?? [0, 0];
      skip = [Math.max(skip[0], skip0), Math.max(skip[1], skip1)];
    }
  }
  for (const [index, operand] of rest.slice(0, 2).entries()) {
    const count = byteCount(operand);
    if (count === undefined) {
      return usageError(invalid("ignore-initial", operand));
    }
    skip[index] = Math.max(skip[index] ?? 0, count);
  }
  const extra = rest[2];
  if (extra !== undefined) {
    return usageError(`extra operand ‘${extra}’`);
  }
  const limits = options
    .filter((option) => option.id === "bytes")
    .map((option) => byteCount(option.argument ?? "") ?? 0);
  const limit = Math.min(Number(UINTMAX_MAX), ...limits);
  if (first === second && skip[0] === skip[1]) {
    return { exitStatus: SAME };
  }

  const files: { readonly name: string; readonly bytes: readonly number[] }[] = [];
  for (const [index, operand] of [first, second].entries()) {
    const bytes = readBytes(invocation, operand, silent);
    if (bytes === "terminal") {
      return TERMINAL_INPUT;
    }
    if (bytes === undefined) {
      return { exitStatus: TROUBLE };
    }
    files.push({ name: operand, bytes: bytes.slice(skip[index] ?? 0) });
  }
  const [a = { name: first, bytes: [] }, b = { name: second, bytes: [] }] = files;
  const compared = Math.min(a.bytes.length, b.bytes.length, limit);
  const width = String(compared).length;
  let line = 1;
  let different = false;
  for (let index = 0; index < compared; index++) {
    const byte0 = a.bytes[index] ?? 0;
    const byte1 = b.bytes[index] ?? 0;
    if (byte0 !== byte1) {
      if (silent) {
        return { exitStatus: DIFFERENT };
      }
      const octal = [octalOf(byte0), octalOf(byte1)] as const;
      if (!verbose) {
        const bytes = printBytes
          ? ` is ${octal[0]} ${visibleByte(byte0)} ${octal[1]} ${visibleByte(byte1)}`
          : "";
        stdout(
          `${a.name} ${b.name} differ: byte ${String(index + 1)}, line ${String(line)}${bytes}\n`,
        );
        return { exitStatus: DIFFERENT };
      }
      different = true;
      const position = String(index + 1).padStart(width);
      stdout(
        printBytes
          ? `${position} ${octal[0]} ${visibleByte(byte0).padEnd(4)} ${octal[1]} ${visibleByte(byte1)}\n`
          : `${position} ${octal[0]} ${octal[1]}\n`,
      );
    }
    line += byte0 === NEWLINE ? 1 : 0;
  }
  if (compared === limit || a.bytes.length === b.bytes.length) {
    return { exitStatus: different ? DIFFERENT : SAME };
  }
  if (!silent) {
    const shorter = a.bytes.length < b.bytes.length ? a : b;
    let where = `after byte ${String(compared)}`;
    if (compared === 0) {
      where = "which is empty";
    } else if (!verbose) {
      const complete = shorter.bytes[compared - 1] === NEWLINE;
      where += complete ? `, line ${String(line - 1)}` : `, in line ${String(line)}`;
    }
    stderr(`${name}: EOF on ‘${shorter.name}’ ${where}\n`);
  }
  return { exitStatus: DIFFERENT };
}

/** The bytes of an input, `undefined` after an error message, or "terminal". */
function readBytes(
  invocation: CommandInvocation<CmpOption>,
  operand: string,
  silent: boolean,
): readonly number[] | "terminal" | undefined {
  const fail = (message: string): void => {
    if (!silent) {
      invocation.stderr(`${invocation.name}: ${operand}: ${message}\n`);
    }
  };
  if (operand === STDIN_OPERAND) {
    const { stdin } = invocation;
    switch (stdin.kind) {
      case "terminal":
        return "terminal";
      case "directory":
        fail("Is a directory");
        return undefined;
      case "text":
        return encodeUtf8(stdin.text);
    }
  }
  const opened = openInput(invocation, operand);
  switch (opened.kind) {
    case "failed":
      fail(opened.message);
      return undefined;
    case "directory":
      fail("Is a directory");
      return undefined;
    case "file":
      return opened.bytes;
  }
}

function octalOf(byte: number): string {
  return byte.toString(8).padStart(3);
}

/** cmp.c's `sprintc`: `^A` for control characters and `M-` for bytes from 128 on. */
function visibleByte(byte: number): string {
  if (byte >= 0x80) {
    return `M-${visibleByte(byte - 0x80)}`;
  }
  if (byte < 0x20) {
    return `^${String.fromCodePoint(byte + 0x40)}`;
  }
  return byte === 0x7f ? "^?" : String.fromCodePoint(byte);
}

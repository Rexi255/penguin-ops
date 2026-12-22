// The coreutils command `truncate` 9.7: sets files to a size, given as a number (`-s 0`, `-s 1K`),
// relative to the current size (`+`, `-`, `<`, `>`, `/`, `%`) or as the size of another file (`-r`).
// A file that grows gets NUL characters at its end; a missing file is created unless `-c` is given.

import { type CommandInvocation, defineCommand } from "../command-registry";
import { writeFile, type WriteError } from "../fs-write";
import type { CommandResult, CommandStop } from "../interpreter";
import { fileStatus } from "../file-status";
import { MAX_TEXT_LENGTH } from "../limits";
import { tryHelpMessage } from "../options";
import { localeQuote, shellQuoteAlways } from "../quote";
import { decodeUtf8, encodeUtf8 } from "../utf8";
import type { World } from "../world";
import { xnumtoumax } from "../xstrtol";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { statPath } from "./file-details";
import { INVALID_UTF8 } from "./head-tail";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
const FAILURE = 1;

type TruncateOption = "no-create" | "io-blocks" | "reference" | "size" | "help" | "version";

/** How a size relates to the current one; `=` is an absolute size. */
type Relation = "=" | "+" | "-" | "<" | ">" | "/" | "%";

interface Size {
  readonly relation: Relation;
  readonly value: number;
}

const ERROR_MESSAGES: Readonly<Record<WriteError, string>> = {
  ...LOOKUP_ERROR_MESSAGES,
  EISDIR: "Is a directory",
};

export const truncate = defineCommand<TruncateOption>({
  name: "truncate",
  options: [
    { id: "no-create", short: "c", long: "no-create", argument: "none" },
    { id: "io-blocks", short: "o", long: "io-blocks", argument: "none" },
    { id: "reference", short: "r", long: "reference", argument: "required" },
    { id: "size", short: "s", long: "size", argument: "required" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["no-create", "reference", "size"],
  usageErrorStatus: FAILURE,
  checkOption: (option) => {
    if (option.id !== "size") {
      return undefined;
    }
    const text = option.argument ?? "";
    const parsed = parseSize(text);
    if (parsed === "multiple") {
      return { message: "multiple relative modifiers specified", tryHelp: true };
    }
    if (parsed === undefined) {
      return { message: `Invalid number: ${localeQuote(sizeNumber(text))}`, tryHelp: false };
    }
    return (parsed.relation === "/" || parsed.relation === "%") && parsed.value === 0
      ? { message: "division by zero", tryHelp: false }
      : undefined;
  },
  run: (invocation) => {
    const { name, options, operands, stderr } = invocation;
    const fail = (message: string): CommandResult => {
      stderr(`${name}: ${message}\n${tryHelpMessage(name)}`);
      return { exitStatus: FAILURE };
    };
    const sizeText = options.findLast((option) => option.id === "size")?.argument;
    const reference = options.findLast((option) => option.id === "reference")?.argument;
    const parsed = sizeText === undefined ? undefined : parseSize(sizeText);
    const size = parsed === "multiple" ? undefined : parsed;
    if (size === undefined && reference === undefined) {
      return fail("you must specify either ‘--size’ or ‘--reference’");
    }
    if (size?.relation === "=" && reference !== undefined) {
      return fail("you must specify a relative ‘--size’ with ‘--reference’");
    }
    if (operands.length === 0) {
      return fail("missing file operand");
    }
    let referenceSize: number | undefined;
    if (reference !== undefined) {
      const found = statPath(invocation.world, invocation.session, reference);
      if (!found.ok) {
        const reason = LOOKUP_ERROR_MESSAGES[found.error];
        stderr(`${name}: cannot stat ${shellQuoteAlways(reference)}: ${reason}\n`);
        return { exitStatus: FAILURE };
      }
      referenceSize = fileStatus(found.node).size;
    }
    return truncateFiles(invocation, size, referenceSize);
  },
});

/** The number of a size without white space and the character for the relation before it. */
function sizeNumber(text: string): string {
  return text.replace(/^\s*[<>/%]?\s*/u, "");
}

/** Reads the argument of `-s`; "multiple" for two relations such as `<+5`. */
export function parseSize(text: string): Size | "multiple" | undefined {
  const number = sizeNumber(text);
  const prefix = /^\s*([<>/%])/u.exec(text)?.[1];
  const sign = /^[-+]/u.exec(number)?.[0];
  if (prefix !== undefined && sign !== undefined) {
    return "multiple";
  }
  const value = xnumtoumax(sign === undefined ? number : number.slice(1), "EgGkKmMPQRtTYZ0");
  if (value === undefined || /^\s*[-+]/u.test(number.slice(1))) {
    return undefined;
  }
  return { relation: (prefix ?? sign ?? "=") as Relation, value: Number(value) };
}

/** The new size of a file with the size `current` (or of the reference file). */
function newSize(size: Size, current: number): number {
  const { relation, value } = size;
  switch (relation) {
    case "=":
      return value;
    case "+":
      return current + value;
    case "-":
      return Math.max(0, current - value);
    case "<":
      return Math.min(current, value);
    case ">":
      return Math.max(current, value);
    case "/":
      return Math.floor(current / value) * value;
    case "%":
      return Math.ceil(current / value) * value;
  }
}

/** The size is larger than the texts the game keeps in a file. */
const TOO_LARGE: CommandStop = { stop: { key: "large-output-not-simulated" } };

function truncateFiles(
  invocation: CommandInvocation<TruncateOption>,
  size: Size | undefined,
  referenceSize: number | undefined,
): CommandResult {
  const { name, session, clock, operands, options, stderr } = invocation;
  const noCreate = options.some((option) => option.id === "no-create");
  let world: World = invocation.world;
  let exitStatus = 0;
  for (const operand of operands) {
    const found = statPath(world, session, operand);
    if (noCreate && !found.ok && found.error === "ENOENT") {
      continue;
    }
    const content = found.ok && found.node.kind === "file" ? found.node.content : "";
    const bytes = encodeUtf8(content);
    const base = referenceSize ?? bytes.length;
    const target = size === undefined ? base : newSize(size, base);
    if (target > MAX_TEXT_LENGTH) {
      return { ...TOO_LARGE, world };
    }
    const text =
      target > bytes.length
        ? content + "\0".repeat(target - bytes.length)
        : decodeUtf8(bytes.slice(0, target));
    if (text === undefined) {
      return { ...INVALID_UTF8, world };
    }
    const written = writeFile(world, session, { path: operand, text, mode: "truncate" }, clock);
    if (written.ok) {
      world = written.world;
    } else {
      const reason = ERROR_MESSAGES[written.error];
      stderr(`${name}: cannot open ${shellQuoteAlways(operand)} for writing: ${reason}\n`);
      exitStatus = FAILURE;
    }
  }
  return { exitStatus, world };
}

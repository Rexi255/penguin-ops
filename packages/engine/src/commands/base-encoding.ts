// The coreutils commands `base64` and `base32` 9.7, following `src/basenc.c`: write a file or
// standard input as text of 64 or 32 characters, in lines of 76 (`-w`), or read such a text back
// with `-d`. Since coreutils 9.5 a missing padding at the end is accepted, while bits that no
// byte needs must be zero. Decoded bytes that are not valid UTF-8 cannot be shown.

import { type CommandInvocation, defineCommand, type RegisteredCommand } from "../command-registry";
import type { CommandResult } from "../interpreter";
import { localeQuote, shellQuote } from "../quote";
import { xnumtoumax } from "../xstrtol";
import { STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";
import {
  complain,
  extraOperand,
  fail,
  FAILURE,
  hasOption,
  HELP_AND_VERSION,
  InputReader,
  IS_A_DIRECTORY,
  lastArgument,
  toByteString,
  writeByteString,
} from "./text-input";

const DEFAULT_WRAP = 76;

/** A base encoding: its characters, the bits of one, and how many characters a group has. */
interface Encoding {
  readonly alphabet: string;
  readonly bits: number;
  readonly group: number;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

const BASE64: Encoding = {
  alphabet: `${LETTERS}${LETTERS.toLowerCase()}0123456789+/`,
  bits: 6,
  group: 4,
};

const BASE32: Encoding = { alphabet: `${LETTERS}234567`, bits: 5, group: 8 };

export const base64 = defineEncoding("base64", BASE64);
export const base32 = defineEncoding("base32", BASE32);

function defineEncoding(name: string, encoding: Encoding): RegisteredCommand {
  return defineCommand({
    name,
    options: [
      { id: "decode", short: "d", long: "decode", argument: "none" },
      { id: "wrap", short: "w", long: "wrap", argument: "required" },
      { id: "ignore-garbage", short: "i", long: "ignore-garbage", argument: "none" },
      ...HELP_AND_VERSION,
    ],
    simulated: ["decode", "wrap", "ignore-garbage"],
    usageErrorStatus: FAILURE,
    checkOption: (option) => {
      const argument = option.argument ?? "";
      return option.id === "wrap" && xnumtoumax(argument, "") === undefined
        ? { message: `invalid wrap size: ${localeQuote(argument)}`, tryHelp: false }
        : undefined;
    },
    run: (invocation) => runEncoding(invocation, encoding),
  });
}

function runEncoding(
  invocation: CommandInvocation<"decode" | "wrap" | "ignore-garbage" | "help" | "version">,
  encoding: Encoding,
): CommandResult {
  const extra = extraOperand(invocation, 1);
  if (extra !== undefined) {
    return extra;
  }
  const [operand = STDIN_OPERAND] = invocation.operands;
  const input = new InputReader(invocation).read(operand);
  switch (input.kind) {
    case "terminal":
      return TERMINAL_INPUT;
    case "failed":
      return fail(invocation, `${shellQuote(operand)}: ${input.message}`);
    case "directory":
      return fail(invocation, `read error: ${IS_A_DIRECTORY}`);
    case "text":
      break;
  }
  const bytes = toByteString(input.text);
  if (!hasOption(invocation, "decode")) {
    const wrap = Number(
      xnumtoumax(lastArgument(invocation.options, "wrap") ?? String(DEFAULT_WRAP), "") ?? 0n,
    );
    invocation.stdout(wrapLines(encodeBase(bytes, encoding), wrap));
    return { exitStatus: 0 };
  }
  const decoded = decodeBase(bytes, encoding, hasOption(invocation, "ignore-garbage"));
  const stop = writeByteString(invocation, decoded.bytes);
  if (stop !== undefined) {
    return stop;
  }
  if (!decoded.valid) {
    complain(invocation, "invalid input");
  }
  return { exitStatus: decoded.valid ? 0 : FAILURE };
}

/** `text` in lines of `width` characters; 0 writes one line without a newline. */
function wrapLines(text: string, width: number): string {
  if (width === 0) {
    return text;
  }
  let lines = "";
  for (let start = 0; start < text.length; start += width) {
    lines += `${text.slice(start, start + width)}\n`;
  }
  return lines;
}

/** The encoded text of a byte string. */
export function encodeBase(bytes: string, { alphabet, bits, group }: Encoding): string {
  let text = "";
  let buffer = 0;
  let held = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte.charCodeAt(0);
    held += 8;
    while (held >= bits) {
      held -= bits;
      text += alphabet[(buffer >> held) & (2 ** bits - 1)] ?? "";
      buffer &= 2 ** held - 1;
    }
  }
  if (held > 0) {
    text += alphabet[buffer << (bits - held)] ?? "";
  }
  return text.padEnd(Math.ceil(text.length / group) * group, "=");
}

interface Decoded {
  /** The bytes before the first error. */
  readonly bytes: string;
  readonly valid: boolean;
}

/** Decodes a byte string group by group; several encoded texts may follow each other. */
export function decodeBase(input: string, encoding: Encoding, ignoreGarbage: boolean): Decoded {
  const { alphabet, group } = encoding;
  const characters = Array.from(input).filter(
    (character) =>
      character !== "\n" && (!ignoreGarbage || character === "=" || alphabet.includes(character)),
  );
  let bytes = "";
  for (let start = 0; start < characters.length; start += group) {
    const decoded = decodeGroup(characters.slice(start, start + group).join(""), encoding);
    bytes += decoded.bytes;
    if (!decoded.valid) {
      return { bytes, valid: false };
    }
  }
  return { bytes, valid: true };
}

function decodeGroup(text: string, { alphabet, bits, group }: Encoding): Decoded {
  const data = /^[^=]*/u.exec(text)?.[0] ?? "";
  let bytes = "";
  let buffer = 0;
  let held = 0;
  for (const character of data) {
    const value = alphabet.indexOf(character);
    if (value < 0) {
      return { bytes, valid: false };
    }
    buffer = (buffer << bits) | value;
    held += bits;
    if (held >= 8) {
      held -= 8;
      bytes += String.fromCharCode(buffer >> held);
      buffer &= 2 ** held - 1;
    }
  }
  const padded = data.length < text.length;
  const paddingFits = /^=*$/u.test(text.slice(data.length)) && (!padded || text.length === group);
  // Fewer characters than a byte needs, or more left-over bits than one character has.
  const complete = data !== "" && held < bits;
  return { bytes, valid: paddingFits && complete && buffer === 0 };
}

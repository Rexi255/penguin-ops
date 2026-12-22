// The checksum commands of the coreutils 9.7, following `src/cksum.c` (`digest.c`): `md5sum`,
// `sha1sum`, `sha224sum`, `sha256sum`, `sha384sum` and `sha512sum` write the hash of each input as
// `HASH  NAME`, or as `MD5 (NAME) = HASH` with `--tag`; `-c` reads such lines and checks the files.
// `cksum` writes the POSIX CRC and the size, or with `-a` one of the other checksums. The hash
// functions are in `checksum-hashes.ts`. `cksum`'s algorithms blake2b and sm3 and its options
// `--base64`, `--raw`, `--length` and `--debug` are not simulated.

import {
  type CommandInvocation,
  defineCommand,
  type OptionFailure,
  type RegisteredCommand,
} from "../command-registry";
import type { CommandResult } from "../interpreter";
import type { ParsedOption } from "../options";
import { shellQuote } from "../quote";
import { encodeUtf8 } from "../utf8";
import { STDIN_NAME, STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";
import {
  bsdSum,
  crc32b,
  md5,
  posixCrc,
  sha1,
  sha224,
  sha256,
  sha384,
  sha512,
  sysvSum,
} from "./checksum-hashes";
import {
  complain,
  fail,
  FAILURE,
  hasOption,
  HELP_AND_VERSION,
  InputReader,
  IS_A_DIRECTORY,
  lastArgument,
  matchArgument,
  splitRecords,
  usageError,
} from "./text-input";

/** A hash function with its name in `--tag` lines and the length of its result. */
interface Digest {
  readonly name: string;
  readonly digits: number;
  readonly hash: (bytes: readonly number[]) => string;
}

const DIGESTS = {
  md5: { name: "MD5", digits: 32, hash: md5 },
  sha1: { name: "SHA1", digits: 40, hash: sha1 },
  sha224: { name: "SHA224", digits: 56, hash: sha224 },
  sha256: { name: "SHA256", digits: 64, hash: sha256 },
  sha384: { name: "SHA384", digits: 96, hash: sha384 },
  sha512: { name: "SHA512", digits: 128, hash: sha512 },
} as const satisfies Record<string, Digest>;

type DigestOption =
  | "check"
  | "ignore-missing"
  | "quiet"
  | "status"
  | "warn"
  | "strict"
  | "tag"
  | "zero"
  | "binary"
  | "text"
  | "help"
  | "version";

type CksumOption = DigestOption | "algorithm" | "base64" | "debug" | "length" | "raw" | "untagged";

/** The options that all checksum commands share, without the ones for the output format. */
const CHECK_OPTIONS = [
  { id: "check", short: "c", long: "check", argument: "none" },
  { id: "ignore-missing", long: "ignore-missing", argument: "none" },
  { id: "quiet", long: "quiet", argument: "none" },
  { id: "status", long: "status", argument: "none" },
  { id: "warn", short: "w", long: "warn", argument: "none" },
  { id: "strict", long: "strict", argument: "none" },
  { id: "tag", long: "tag", argument: "none" },
  { id: "zero", short: "z", long: "zero", argument: "none" },
  { id: "binary", short: "b", long: "binary", argument: "none" },
  { id: "text", short: "t", long: "text", argument: "none" },
] as const;

const SIMULATED = CHECK_OPTIONS.map((option) => option.id);

export const md5sum = defineDigestCommand("md5sum", DIGESTS.md5);
export const sha1sum = defineDigestCommand("sha1sum", DIGESTS.sha1);
export const sha224sum = defineDigestCommand("sha224sum", DIGESTS.sha224);
export const sha256sum = defineDigestCommand("sha256sum", DIGESTS.sha256);
export const sha384sum = defineDigestCommand("sha384sum", DIGESTS.sha384);
export const sha512sum = defineDigestCommand("sha512sum", DIGESTS.sha512);

function defineDigestCommand(name: string, digest: Digest): RegisteredCommand {
  return defineCommand<DigestOption>({
    name,
    options: [...CHECK_OPTIONS, ...HELP_AND_VERSION],
    simulated: SIMULATED,
    usageErrorStatus: FAILURE,
    run: (invocation) => {
      const tagged = hasOption(invocation, "tag");
      if (tagged && textMode(invocation.options)) {
        return usageError(invocation, "--tag does not support --text mode");
      }
      return (
        checkModeError(invocation) ??
        (hasOption(invocation, "check")
          ? new Verification(invocation, [digest], digest.name).run()
          : writeDigests(invocation, digest, tagged))
      );
    },
  });
}

/** Whether `--text` counts: `--tag` turns it off again if it comes later. */
function textMode(options: readonly ParsedOption<DigestOption>[]): boolean {
  const last = options.findLast(({ id }) => id === "tag" || id === "text" || id === "binary");
  return last?.id === "text";
}

const ALGORITHMS = [
  ["bsd"],
  ["sysv"],
  ["crc"],
  ["crc32b"],
  ["md5"],
  ["sha1"],
  ["sha224"],
  ["sha256"],
  ["sha384"],
  ["sha512"],
  ["blake2b"],
  ["sm3"],
] as const;

type Algorithm = (typeof ALGORITHMS)[number][0];

export const cksum = defineCommand<CksumOption>({
  name: "cksum",
  options: [
    { id: "algorithm", short: "a", long: "algorithm", argument: "required" },
    { id: "base64", long: "base64", argument: "none" },
    { id: "debug", long: "debug", argument: "none" },
    { id: "length", short: "l", long: "length", argument: "required" },
    { id: "raw", long: "raw", argument: "none" },
    { id: "untagged", long: "untagged", argument: "none" },
    ...CHECK_OPTIONS,
    ...HELP_AND_VERSION,
  ],
  simulated: [
    "algorithm",
    "untagged",
    "check",
    "ignore-missing",
    "quiet",
    "status",
    "warn",
    "strict",
    "tag",
    "zero",
  ],
  usageErrorStatus: FAILURE,
  checkOption: (option): OptionFailure | undefined => {
    if (option.id !== "algorithm") {
      return undefined;
    }
    const matched = matchArgument<Algorithm>(option.argument ?? "", "--algorithm", ALGORITHMS);
    return matched.ok ? undefined : matched.failure;
  },
  run: runCksum,
});

function runCksum(invocation: CommandInvocation<CksumOption>): CommandResult {
  const argument = lastArgument(invocation.options, "algorithm");
  const matched = matchArgument<Algorithm>(argument ?? "crc", "--algorithm", ALGORITHMS);
  const algorithm = matched.ok ? matched.value : "crc";
  const checks = hasOption(invocation, "check");
  switch (algorithm) {
    case "blake2b":
    case "sm3":
      return { stop: { key: "option-not-simulated", option: `--algorithm=${algorithm}` } };
    case "bsd":
    case "sysv":
    case "crc":
    case "crc32b":
      if (checks && argument !== undefined) {
        return fail(invocation, "--check is not supported with --algorithm={bsd,sysv,crc,crc32b}");
      }
      return (
        checkModeError(invocation) ??
        (checks
          ? new Verification(invocation, Object.values(DIGESTS), "CRC").run()
          : writeSums(invocation, algorithm))
      );
    case "md5":
    case "sha1":
    case "sha224":
    case "sha256":
    case "sha384":
    case "sha512": {
      const digest = DIGESTS[algorithm];
      const style = invocation.options.findLast(({ id }) => id === "tag" || id === "untagged");
      return (
        checkModeError(invocation) ??
        (checks
          ? new Verification(invocation, [digest], digest.name).run()
          : writeDigests(invocation, digest, style?.id !== "untagged"))
      );
    }
  }
}

/** The usage errors for options that need `--check`, or do not go with it. */
function checkModeError<Id extends string>(
  invocation: CommandInvocation<Id | DigestOption>,
): CommandResult | undefined {
  const has = (id: DigestOption) => invocation.options.some((option) => option.id === id);
  if (has("check")) {
    if (has("zero")) {
      return usageError(invocation, "the --zero option is not supported when verifying checksums");
    }
    if (has("tag")) {
      return usageError(invocation, "the --tag option is meaningless when verifying checksums");
    }
    return has("binary") || has("text")
      ? usageError(
          invocation,
          "the --binary and --text options are meaningless when verifying checksums",
        )
      : undefined;
  }
  const needsCheck = (["ignore-missing", "status", "warn", "quiet", "strict"] as const).find(has);
  return needsCheck === undefined
    ? undefined
    : usageError(
        invocation,
        `the --${needsCheck} option is meaningful only when verifying checksums`,
      );
}

/** The bytes of an input, a message for one that cannot be read, or the terminal. */
type HashInput =
  | { readonly kind: "bytes"; readonly bytes: readonly number[] }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "terminal" };

function readBytes(reader: InputReader, operand: string): HashInput {
  const input = reader.read(operand);
  switch (input.kind) {
    case "text":
      return { kind: "bytes", bytes: encodeUtf8(input.text) };
    case "directory":
      return { kind: "failed", message: IS_A_DIRECTORY };
    case "failed":
    case "terminal":
      return input;
  }
}

/** Calls `write` with the bytes of every operand, or of standard input without operands. */
function forEachInput(
  invocation: CommandInvocation,
  write: (bytes: readonly number[], operand: string) => void,
): CommandResult {
  const reader = new InputReader(invocation);
  const operands = invocation.operands.length === 0 ? [STDIN_OPERAND] : invocation.operands;
  let failed = false;
  for (const operand of operands) {
    const input = readBytes(reader, operand);
    switch (input.kind) {
      case "terminal":
        return TERMINAL_INPUT;
      case "failed":
        complain(invocation, `${shellQuote(operand)}: ${input.message}`);
        failed = true;
        break;
      case "bytes":
        write(input.bytes, operand);
        break;
    }
  }
  return { exitStatus: failed ? FAILURE : 0 };
}

function writeSums(
  invocation: CommandInvocation<CksumOption>,
  algorithm: "bsd" | "sysv" | "crc" | "crc32b",
): CommandResult {
  const end = hasOption(invocation, "zero") ? "\0" : "\n";
  return forEachInput(invocation, (bytes, operand) => {
    const blocks = (size: number) => String(Math.ceil(bytes.length / size));
    let line: string;
    switch (algorithm) {
      case "bsd":
        line = `${String(bsdSum(bytes)).padStart(5, "0")} ${blocks(1024).padStart(5)}`;
        break;
      case "sysv":
        line = `${String(sysvSum(bytes))} ${blocks(512)}`;
        break;
      case "crc":
        line = `${String(posixCrc(bytes))} ${String(bytes.length)}`;
        break;
      case "crc32b":
        line = `${String(crc32b(bytes))} ${String(bytes.length)}`;
        break;
    }
    const name = invocation.operands.length === 0 ? "" : ` ${operand}`;
    invocation.stdout(line + name + end);
  });
}

function writeDigests<Id extends string>(
  invocation: CommandInvocation<Id | DigestOption>,
  digest: Digest,
  tagged: boolean,
): CommandResult {
  const zero = hasOption<Id | DigestOption>(invocation, "zero");
  const mode = invocation.options.findLast(({ id }) => id === "binary" || id === "text");
  const marker = mode?.id === "binary" ? "*" : " ";
  return forEachInput(invocation, (bytes, operand) => {
    // A name with a newline or a backslash is escaped, and the line starts with a backslash.
    const name = zero ? operand : escapeName(operand);
    const start = name === operand ? "" : "\\";
    const hash = digest.hash(bytes);
    const line = tagged ? `${digest.name} (${name}) = ${hash}` : `${hash} ${marker}${name}`;
    invocation.stdout(start + line + (zero ? "\0" : "\n"));
  });
}

function escapeName(name: string): string {
  return name.replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll("\r", "\\r");
}

/** The name behind an escaped one, or `undefined` for an unknown escape. */
function unescapeName(name: string): string | undefined {
  if (/\\(?![\\nr])/u.test(name.replaceAll("\\\\", ""))) {
    return undefined;
  }
  return name.replace(/\\([\\nr])/gu, (_, letter: string) =>
    letter === "n" ? "\n" : letter === "r" ? "\r" : "\\",
  );
}

/** A line of a checksum file. */
interface ChecksumLine {
  readonly digest: Digest;
  readonly hash: string;
  readonly name: string;
}

/** Reads `HASH  NAME`, `HASH *NAME`, `HASH NAME` or `MD5 (NAME) = HASH`, like `split_3`. */
export function parseChecksumLine(
  line: string,
  digests: readonly Digest[],
): ChecksumLine | undefined {
  const trimmed = line.replace(/^[ \t]+/u, "");
  const escaped = trimmed.startsWith("\\");
  const text = escaped ? trimmed.slice(1) : trimmed;
  const tagged = /^([A-Z0-9]+) ?\((.*)\)[ \t]*=[ \t]*([\da-f]+)$/isu.exec(text);
  const plain = /^([\da-f]+)[ \t][ *]?(.+)$/isu.exec(text);
  let found: ChecksumLine | undefined;
  for (const digest of digests) {
    if (tagged?.[1] === digest.name && tagged[3]?.length === digest.digits) {
      found = { digest, hash: tagged[3], name: tagged[2] ?? "" };
    } else if (digests.length === 1 && plain?.[1]?.length === digest.digits) {
      found = { digest, hash: plain[1], name: plain[2] ?? "" };
    }
  }
  if (found === undefined || !escaped) {
    return found;
  }
  const name = unescapeName(found.name);
  return name === undefined ? undefined : { ...found, name };
}

/** `-c`: checks the files that the lines of the operands name. */
class Verification<Id extends string> {
  private readonly reader: InputReader;

  constructor(
    private readonly invocation: CommandInvocation<Id | DigestOption>,
    private readonly digests: readonly Digest[],
    private readonly algorithm: string,
  ) {
    this.reader = new InputReader(invocation);
  }

  run(): CommandResult {
    const operands =
      this.invocation.operands.length === 0 ? [STDIN_OPERAND] : this.invocation.operands;
    let valid = true;
    for (const operand of operands) {
      const input = this.reader.read(operand);
      const name = shellQuote(operand === STDIN_OPERAND ? STDIN_NAME : operand);
      switch (input.kind) {
        case "terminal":
          return TERMINAL_INPUT;
        case "failed":
          complain(this.invocation, `${name}: ${input.message}`);
          valid = false;
          break;
        case "directory":
          complain(this.invocation, `${name}: ${IS_A_DIRECTORY}`);
          valid = false;
          break;
        case "text": {
          const checked = this.checkLines(splitRecords(input.text, "\n").records, name);
          if (checked === "terminal") {
            return TERMINAL_INPUT;
          }
          valid = checked && valid;
          break;
        }
      }
    }
    return { exitStatus: valid ? 0 : FAILURE };
  }

  private has(id: DigestOption): boolean {
    return this.invocation.options.some((option) => option.id === id);
  }

  /** Checks the lines of one checksum file; returns whether all is well. */
  private checkLines(lines: readonly string[], fileName: string): boolean | "terminal" {
    const { invocation } = this;
    const silent = this.has("status");
    let proper = 0;
    let improper = 0;
    let unreadable = 0;
    let different = 0;
    let matched = 0;
    for (const [index, line] of lines.entries()) {
      if (line.startsWith("#") || line === "") {
        continue;
      }
      const parsed = parseChecksumLine(line, this.digests);
      if (parsed === undefined) {
        improper++;
        if (this.has("warn")) {
          const place = `${fileName}: ${String(index + 1)}`;
          complain(invocation, `${place}: improperly formatted ${this.algorithm} checksum line`);
        }
        continue;
      }
      proper++;
      const outcome = this.checkFile(parsed);
      if (outcome === "terminal") {
        return outcome;
      }
      const shown = escapeName(parsed.name);
      const label = shown === parsed.name ? shown : `\\${shown}`;
      switch (outcome) {
        case "missing":
          break;
        case "unreadable":
          unreadable++;
          if (!silent) {
            invocation.stdout(`${label}: FAILED open or read\n`);
          }
          break;
        case "same":
          matched++;
          if (!silent && !this.has("quiet")) {
            invocation.stdout(`${label}: OK\n`);
          }
          break;
        case "different":
          different++;
          if (!silent) {
            invocation.stdout(`${label}: FAILED\n`);
          }
          break;
      }
    }
    if (proper === 0) {
      complain(invocation, `${fileName}: no properly formatted checksum lines found`);
      return false;
    }
    if (!silent) {
      this.warn(improper, "line is improperly formatted", "lines are improperly formatted");
      this.warn(unreadable, "listed file could not be read", "listed files could not be read");
      this.warn(different, "computed checksum did NOT match", "computed checksums did NOT match");
    }
    if (this.has("ignore-missing") && matched === 0) {
      complain(invocation, `${fileName}: no file was verified`);
    }
    const strict = this.has("strict") && improper > 0;
    return matched > 0 && different === 0 && unreadable === 0 && !strict;
  }

  private checkFile(
    line: ChecksumLine,
  ): "same" | "different" | "unreadable" | "missing" | "terminal" {
    const input = readBytes(this.reader, line.name);
    switch (input.kind) {
      case "terminal":
        return "terminal";
      case "failed":
        if (this.has("ignore-missing") && input.message === "No such file or directory") {
          return "missing";
        }
        complain(this.invocation, `${shellQuote(line.name)}: ${input.message}`);
        return "unreadable";
      case "bytes":
        return line.digest.hash(input.bytes) === line.hash.toLowerCase() ? "same" : "different";
    }
  }

  private warn(count: number, one: string, several: string): void {
    if (count > 0) {
      complain(this.invocation, `WARNING: ${String(count)} ${count === 1 ? one : several}`);
    }
  }
}

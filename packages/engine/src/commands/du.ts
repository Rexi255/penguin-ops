// The coreutils command `du` 9.7: the space that files and directories take on the disk, each
// directory after everything below it. A file takes whole blocks of 4 KiB (`file-status.ts`), so the
// numbers fit those of `ls -ls`. With several operands, a file that was already counted is skipped,
// and a file with several names (hard links) counts once, unless `-l` is given. A symbolic link takes
// no space itself; `-L` counts what every link points to, `-D` what the operands point to.

import { type CommandInvocation, defineCommand } from "../command-registry";
import { fileStatus, STAT_BLOCK_SIZE } from "../file-status";
import { openDirectory } from "../fs-read";
import { inodeNumber } from "../inode";
import type { CommandResult } from "../interpreter";
import { tryHelpMessage } from "../options";
import { localeQuote, shellQuoteAlways } from "../quote";
import { xstrtoumax } from "../xstrtol";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { childPath, humanSize, lstatPath, statPath } from "./file-details";
import { compileFnmatch, type NameMatcher } from "./find-fnmatch";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
const FAILURE = 1;

type DuOption =
  | "all"
  | "apparent-size"
  | "block-size"
  | "bytes"
  | "count-links"
  | "dereference"
  | "dereference-args"
  | "exclude"
  | "exclude-from"
  | "files0-from"
  | "human-readable"
  | "inodes"
  | "si"
  | "max-depth"
  | "null"
  | "no-dereference"
  | "one-file-system"
  | "separate-dirs"
  | "summarize"
  | "total"
  | "threshold"
  | "time"
  | "time-style"
  | "help"
  | "version"
  | "kibibytes"
  | "mebibytes";

export const du = defineCommand<DuOption>({
  name: "du",
  options: [
    { id: "all", short: "a", long: "all", argument: "none" },
    { id: "apparent-size", short: "A", long: "apparent-size", argument: "none" },
    { id: "block-size", short: "B", long: "block-size", argument: "required" },
    { id: "bytes", short: "b", long: "bytes", argument: "none" },
    { id: "count-links", short: "l", long: "count-links", argument: "none" },
    { id: "dereference", short: "L", long: "dereference", argument: "none" },
    { id: "dereference-args", short: "D", long: "dereference-args", argument: "none" },
    { id: "dereference-args", short: "H", argument: "none" },
    { id: "exclude", long: "exclude", argument: "required" },
    { id: "exclude-from", short: "X", long: "exclude-from", argument: "required" },
    { id: "files0-from", long: "files0-from", argument: "required" },
    { id: "human-readable", short: "h", long: "human-readable", argument: "none" },
    { id: "inodes", long: "inodes", argument: "none" },
    { id: "si", long: "si", argument: "none" },
    { id: "max-depth", short: "d", long: "max-depth", argument: "required" },
    { id: "null", short: "0", long: "null", argument: "none" },
    { id: "no-dereference", short: "P", long: "no-dereference", argument: "none" },
    { id: "one-file-system", short: "x", long: "one-file-system", argument: "none" },
    { id: "separate-dirs", short: "S", long: "separate-dirs", argument: "none" },
    { id: "summarize", short: "s", long: "summarize", argument: "none" },
    { id: "total", short: "c", long: "total", argument: "none" },
    { id: "threshold", short: "t", long: "threshold", argument: "required" },
    { id: "time", long: "time", argument: "optional" },
    { id: "time-style", long: "time-style", argument: "required" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
    { id: "kibibytes", short: "k", argument: "none" },
    { id: "mebibytes", short: "m", argument: "none" },
  ],
  simulated: [
    "all",
    "apparent-size",
    "block-size",
    "bytes",
    "count-links",
    "dereference",
    "dereference-args",
    "exclude",
    "human-readable",
    "si",
    "max-depth",
    "null",
    "no-dereference",
    "one-file-system",
    "separate-dirs",
    "summarize",
    "total",
    "kibibytes",
    "mebibytes",
  ],
  usageErrorStatus: FAILURE,
  checkOption: (option) => {
    const text = option.argument ?? "";
    if (option.id === "max-depth" && !/^\+?\d+$/u.test(text)) {
      return { message: `invalid maximum depth ${localeQuote(text)}`, tryHelp: true };
    }
    if (option.id === "block-size" && blockSize(text) === undefined) {
      const shown = option.name === "-B" ? "-B" : "--block-size";
      const problem = xstrtoumax(text, BLOCK_SUFFIXES).status;
      return {
        message: problem.startsWith("invalid-suffix")
          ? `invalid suffix in ${shown} argument '${text}'`
          : `invalid ${shown} argument '${text}'`,
        tryHelp: false,
      };
    }
    return undefined;
  },
  run: runDu,
});

const BLOCK_SUFFIXES = "eEgGkKmMpPtTyYzZ0";

/** How `du` writes a number of bytes. */
type SizeFormat = (bytes: number) => string;

/** `bytes` in blocks of `size`, rounded up. */
function inBlocks(size: number, suffix = ""): SizeFormat {
  return (bytes) => String(Math.ceil(bytes / size)) + suffix;
}

/** The options that choose the unit without an argument. */
const UNITS: Readonly<Partial<Record<DuOption, SizeFormat>>> = {
  bytes: inBlocks(1),
  "human-readable": (bytes) => humanSize(bytes, 1024),
  si: (bytes) => humanSize(bytes, 1000),
  kibibytes: inBlocks(1024),
  mebibytes: inBlocks(1024 * 1024),
};

/** The format of `-B SIZE`: a size without a number (`-BM`) also writes its suffix. */
function blockSize(text: string): SizeFormat | undefined {
  const read = xstrtoumax(text, BLOCK_SUFFIXES);
  if (read.status !== "ok" || read.value === 0n) {
    return undefined;
  }
  return inBlocks(Number(read.value), /^\d/u.test(text) ? "" : text);
}

function runDu(invocation: CommandInvocation<DuOption>): CommandResult {
  const { name, options, stderr } = invocation;
  const has = (id: DuOption) => options.some((option) => option.id === id);
  const depthOption = options.findLast((option) => option.id === "max-depth")?.argument;
  const summarize = has("summarize");
  const usageError = (message: string): CommandResult => {
    stderr(`${name}: ${message}\n${tryHelpMessage(name)}`);
    return { exitStatus: FAILURE };
  };
  if (summarize && has("all")) {
    return usageError("cannot both summarize and show all entries");
  }
  if (summarize && depthOption !== undefined) {
    if (Number(depthOption) !== 0) {
      return usageError(
        `warning: summarizing conflicts with --max-depth=${String(Number(depthOption))}`,
      );
    }
    stderr(`${name}: warning: summarizing is the same as using --max-depth=0\n`);
  }
  let format = inBlocks(1024);
  for (const { id, argument } of options) {
    // The last option for the unit counts.
    format = id === "block-size" ? (blockSize(argument ?? "") ?? format) : (UNITS[id] ?? format);
  }
  const maxDepth = summarize ? 0 : depthOption === undefined ? Infinity : Number(depthOption);
  return new DiskUsage(invocation, format, maxDepth).run();
}

/** One run of `du` over its operands. */
class DiskUsage {
  private exitStatus = 0;
  private readonly all: boolean;
  private readonly apparent: boolean;
  private readonly separate: boolean;
  private readonly lineEnd: string;
  private readonly excluded: readonly NameMatcher[];
  /** Which symbolic links du follows: the last of `-L`, `-D` and `-P`. */
  private readonly follows: "always" | "operands" | "never";
  /** The inodes counted so far. */
  private readonly counted = new Set<number>();
  /** Whether every file counts once, not only those with several names. */
  private readonly remembersAll: boolean;
  private readonly countsLinks: boolean;

  constructor(
    private readonly invocation: CommandInvocation<DuOption>,
    private readonly format: SizeFormat,
    private readonly maxDepth: number,
  ) {
    const { options, operands } = invocation;
    const has = (id: DuOption) => options.some((option) => option.id === id);
    this.all = has("all");
    this.apparent = has("apparent-size") || has("bytes");
    this.separate = has("separate-dirs");
    this.lineEnd = has("null") ? "\0" : "\n";
    this.excluded = options
      .filter((option) => option.id === "exclude")
      .map((option) => compileFnmatch(option.argument ?? ""));
    const follows = options.findLast(({ id }) =>
      ["dereference", "dereference-args", "no-dereference"].includes(id),
    )?.id;
    this.follows =
      follows === "dereference" ? "always" : follows === "dereference-args" ? "operands" : "never";
    this.countsLinks = has("count-links");
    this.remembersAll = operands.length > 1 || this.follows === "always";
  }

  run(): CommandResult {
    const { operands, options } = this.invocation;
    let total = 0;
    for (const operand of operands.length === 0 ? ["."] : operands) {
      total += this.count(operand, 0);
    }
    if (options.some((option) => option.id === "total")) {
      this.write(total, "total");
    }
    return { exitStatus: this.exitStatus };
  }

  /** Counts `path` and everything below it, writes its lines and returns its size in bytes. */
  private count(path: string, depth: number): number {
    const { world, session } = this.invocation;
    if (this.isExcluded(path)) {
      return 0;
    }
    const follow = this.follows === "always" || (this.follows === "operands" && depth === 0);
    const found = (follow ? statPath : lstatPath)(world, session, path);
    if (!found.ok) {
      this.fail(`cannot access ${shellQuoteAlways(path)}: ${LOOKUP_ERROR_MESSAGES[found.error]}`);
      return 0;
    }
    const status = fileStatus(found.node);
    const isDirectory = status.kind === "directory";
    if (!this.countsLinks && (this.remembersAll || (!isDirectory && status.links > 1))) {
      const inode = inodeNumber(found.node, found.path);
      if (this.counted.has(inode)) {
        return 0;
      }
      this.counted.add(inode);
    }
    // The apparent size of a directory does not count.
    const own = !this.apparent ? status.blocks * STAT_BLOCK_SIZE : isDirectory ? 0 : status.size;
    if (!isDirectory) {
      if ((this.all && depth <= this.maxDepth) || depth === 0) {
        this.write(own, path);
      }
      return own;
    }
    let below = 0;
    let files = 0;
    const opened = openDirectory(world, session, path);
    if (opened.ok) {
      for (const entry of opened.entries) {
        if (entry.name !== "." && entry.name !== "..") {
          const size = this.count(childPath(path, entry.name), depth + 1);
          below += size;
          files += entry.kind === "directory" ? 0 : size;
        }
      }
    } else {
      const reason = LOOKUP_ERROR_MESSAGES[opened.error];
      this.fail(`cannot read directory ${shellQuoteAlways(path)}: ${reason}`);
    }
    if (depth <= this.maxDepth) {
      this.write(own + (this.separate ? files : below), path);
    }
    return own + below;
  }

  /** `--exclude`: the pattern matches the whole path or what follows one of its slashes. */
  private isExcluded(path: string): boolean {
    const parts = path.split("/");
    return this.excluded.some((matches) =>
      parts.some((_, index) => matches(parts.slice(index).join("/"))),
    );
  }

  private write(bytes: number, name: string): void {
    this.invocation.stdout(`${this.format(bytes)}\t${name}${this.lineEnd}`);
  }

  private fail(message: string): void {
    this.invocation.stderr(`${this.invocation.name}: ${message}\n`);
    this.exitStatus = FAILURE;
  }
}

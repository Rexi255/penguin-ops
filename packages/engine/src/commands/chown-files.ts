// What `chown` and `chgrp` 9.7 share, following `src/chown-core.c`: the options, the walk with `-R`
// (a directory changes after its contents) and the messages of `-v` and `-c`.

import { type CommandInvocation } from "../command-registry";
import { type FileStatus, fileStatus } from "../file-status";
import { openDirectory } from "../fs-read";
import { hostOf } from "../fs-tree";
import { changeOwner, type ChangeModeError } from "../fs-write";
import type { CommandResult } from "../interpreter";
import type { LookupError } from "../lookup";
import { type OptionSpec, tryHelpMessage } from "../options";
import { localeQuote, shellQuoteAlways } from "../quote";
import type { World } from "../world";
import type { OwnerSpec } from "./chown-spec";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { childPath, groupName, lstatPath, ownerName, statPath } from "./file-details";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
export const FAILURE = 1;

export type ChownOption =
  | "recursive"
  | "changes"
  | "dereference"
  | "no-dereference"
  | "from"
  | "no-preserve-root"
  | "preserve-root"
  | "quiet"
  | "reference"
  | "verbose"
  | "help"
  | "version"
  | "walk-links";

export const CHOWN_OPTIONS: readonly OptionSpec<ChownOption>[] = [
  { id: "recursive", short: "R", long: "recursive", argument: "none" },
  { id: "changes", short: "c", long: "changes", argument: "none" },
  { id: "dereference", long: "dereference", argument: "none" },
  { id: "no-dereference", short: "h", long: "no-dereference", argument: "none" },
  { id: "from", long: "from", argument: "required" },
  { id: "no-preserve-root", long: "no-preserve-root", argument: "none" },
  { id: "preserve-root", long: "preserve-root", argument: "none" },
  { id: "quiet", short: "f", long: "quiet", argument: "none" },
  { id: "quiet", long: "silent", argument: "none" },
  { id: "reference", long: "reference", argument: "required" },
  { id: "verbose", short: "v", long: "verbose", argument: "none" },
  { id: "help", long: "help", argument: "none" },
  { id: "version", long: "version", argument: "none" },
  { id: "walk-links", short: "H", argument: "none" },
  { id: "walk-links", short: "L", argument: "none" },
  { id: "walk-links", short: "P", argument: "none" },
];

/** Every option but `--from` and those that let `-R` follow symbolic links. */
export const CHOWN_SIMULATED: readonly ChownOption[] = [
  "recursive",
  "changes",
  "dereference",
  "no-dereference",
  "no-preserve-root",
  "preserve-root",
  "quiet",
  "reference",
  "verbose",
];

/**
 * Runs `chown` or `chgrp`: takes the files from the operands and the new owner from `--reference`
 * or, with `readSpec`, from the first operand. `readSpec` returns the error message for an
 * operand it cannot read.
 */
export function runChown(
  invocation: CommandInvocation<ChownOption>,
  readSpec: (text: string) => OwnerSpec | string,
  referenceSpec: (status: FileStatus) => OwnerSpec,
): CommandResult {
  const { world, session, name, options, operands, stderr } = invocation;
  const reference = options.findLast((option) => option.id === "reference")?.argument;
  const files = reference === undefined ? operands.slice(1) : operands;
  if (files.length === 0) {
    const last = operands.at(-1);
    const after = last === undefined ? "" : ` after ${localeQuote(last)}`;
    stderr(`${name}: missing operand${after}\n${tryHelpMessage(name)}`);
    return { exitStatus: FAILURE };
  }
  const lastLinkOption = options.findLast(({ id }) => id.endsWith("dereference"))?.id;
  if (options.some(({ id }) => id === "recursive") && lastLinkOption === "dereference") {
    stderr(`${name}: -R --dereference requires either -H or -L\n`);
    return { exitStatus: FAILURE };
  }
  let spec: OwnerSpec;
  if (reference === undefined) {
    const read = readSpec(operands[0] ?? "");
    if (typeof read === "string") {
      stderr(`${name}: ${read}\n`);
      return { exitStatus: FAILURE };
    }
    spec = read;
  } else {
    const found = statPath(world, session, reference);
    if (!found.ok) {
      const reason = LOOKUP_ERROR_MESSAGES[found.error];
      stderr(`${name}: failed to get attributes of ${shellQuoteAlways(reference)}: ${reason}\n`);
      return { exitStatus: FAILURE };
    }
    spec = referenceSpec(fileStatus(found.node));
  }
  return new ChangeOwners(invocation, spec).run(files);
}

/** One run over its files. */
class ChangeOwners {
  private world: World;
  private exitStatus = 0;
  private readonly recursive: boolean;
  private readonly quiet: boolean;
  private readonly report: "all" | "changes" | "nothing";
  private readonly preserveRoot: boolean;
  /** Whether a symbolic link changes itself: with `-h`, and with `-R`, which follows none. */
  private readonly noDereference: boolean;

  constructor(
    private readonly invocation: CommandInvocation<ChownOption>,
    private readonly spec: OwnerSpec,
  ) {
    const last = (...ids: ChownOption[]) =>
      invocation.options.findLast((option) => ids.includes(option.id))?.id;
    this.world = invocation.world;
    this.recursive = last("recursive") !== undefined;
    this.quiet = last("quiet") !== undefined;
    const report = last("verbose", "changes");
    this.report = report === undefined ? "nothing" : report === "verbose" ? "all" : "changes";
    this.preserveRoot = last("preserve-root", "no-preserve-root") === "preserve-root";
    this.noDereference =
      this.recursive || last("dereference", "no-dereference") === "no-dereference";
  }

  run(files: readonly string[]): CommandResult {
    for (const file of files) {
      const found = statPath(this.world, this.invocation.session, file);
      if (this.recursive && this.preserveRoot && found.ok && found.path === "/") {
        const { name, stderr } = this.invocation;
        const same = file === "/" ? "" : ` (same as '/')`;
        stderr(
          `${name}: it is dangerous to operate recursively on ${shellQuoteAlways(file)}${same}\n` +
            `${name}: use --no-preserve-root to override this failsafe\n`,
        );
        this.exitStatus = FAILURE;
        continue;
      }
      this.change(file);
    }
    return { exitStatus: this.exitStatus, world: this.world };
  }

  private change(path: string): void {
    const { session, stdout } = this.invocation;
    const { owner, group } = this.spec;
    const quoted = shellQuoteAlways(path);
    const find = this.noDereference ? lstatPath : statPath;
    const found = find(this.world, session, path);
    if (!found.ok) {
      const isDangling = found.error === "ENOENT" && lstatPath(this.world, session, path).ok;
      const problem = isDangling ? "dereference" : "access";
      this.fail(`cannot ${problem} ${quoted}: ${LOOKUP_ERROR_MESSAGES[found.error]}`);
      this.describeFailure(quoted, undefined);
      return;
    }
    if (found.node.kind === "directory" && this.recursive) {
      const error = this.changeEntries(path);
      if (error !== undefined) {
        this.fail(`cannot read directory ${quoted}: ${LOOKUP_ERROR_MESSAGES[error]}`);
        this.describeFailure(quoted, undefined);
        return;
      }
    }
    const status = fileStatus(found.node);
    const changed = changeOwner(this.world, session, path, { owner, group }, this.noDereference);
    if (!changed.ok) {
      const what = owner === undefined ? "group" : "ownership";
      this.fail(`changing ${what} of ${quoted}: ${errorMessage(changed.error)}`);
      this.describeFailure(quoted, status);
      return;
    }
    this.world = changed.world;
    const isChange =
      (owner !== undefined && owner !== status.owner) ||
      (group !== undefined && group !== status.group);
    const { ownerLabel, groupLabel } = this.spec;
    if (isChange && this.report !== "nothing") {
      const what = this.namesOwner() ? "ownership" : "group";
      stdout(`changed ${what} of ${quoted} from ${this.oldOwner(status)} to ${this.newOwner()}\n`);
    } else if (!isChange && this.report === "all") {
      const named = ownerLabel !== undefined || groupLabel !== undefined;
      const what = this.namesOwner() || !named ? "ownership" : "group";
      stdout(`${what} of ${quoted} retained${named ? ` as ${this.oldOwner(status)}` : ""}\n`);
    }
  }

  /** Changes everything below the directory `path`; returns why it cannot be read. */
  private changeEntries(path: string): LookupError | undefined {
    const opened = openDirectory(this.world, this.invocation.session, path);
    if (!opened.ok) {
      return opened.error;
    }
    for (const entry of opened.entries) {
      if (entry.name !== "." && entry.name !== "..") {
        this.change(childPath(path, entry.name));
      }
    }
    return undefined;
  }

  /** `chown` speaks of the ownership, also for `:GROUP`, `chgrp` of the group. */
  private namesOwner(): boolean {
    return this.spec.ownerLabel !== undefined;
  }

  private newOwner(): string {
    return specText(this.spec.ownerLabel, this.spec.groupLabel);
  }

  /** The owner and group before, as far as the change names them. */
  private oldOwner(status: FileStatus): string {
    const host = hostOf(this.world, this.invocation.session);
    const { ownerLabel, groupLabel } = this.spec;
    return specText(
      ownerLabel === undefined ? undefined : (ownerName(host, status) ?? String(status.owner)),
      groupLabel === undefined ? undefined : (groupName(host, status) ?? String(status.group)),
    );
  }

  private describeFailure(quoted: string, status: FileStatus | undefined): void {
    if (this.report !== "all") {
      return;
    }
    const what = this.namesOwner() || this.spec.groupLabel === undefined ? "ownership" : "group";
    const named = this.namesOwner() || this.spec.groupLabel !== undefined;
    const from = status === undefined ? "" : ` from ${this.oldOwner(status)}`;
    const change = named ? `${from} to ${this.newOwner()}` : "";
    this.invocation.stdout(`failed to change ${what} of ${quoted}${change}\n`);
  }

  /** Writes `NAME: MESSAGE` unless `-f` is given; the exit status becomes 1. */
  private fail(message: string): void {
    if (!this.quiet) {
      this.invocation.stderr(`${this.invocation.name}: ${message}\n`);
    }
    this.exitStatus = FAILURE;
  }
}

/** chown-core.c's `user_group_str`: `OWNER:GROUP`, or the one of them that is given. */
function specText(owner: string | undefined, group: string | undefined): string {
  return owner !== undefined && group !== undefined ? `${owner}:${group}` : (owner ?? group ?? "");
}

function errorMessage(error: ChangeModeError): string {
  return error === "EPERM" ? "Operation not permitted" : LOOKUP_ERROR_MESSAGES[error];
}

// The coreutils command `install` 9.7: copies files and sets their mode (755 unless `-m` is given),
// owner and group at once, or creates directories with `-d`. The umask does not apply to the mode.
// An existing destination file is removed first and written anew, as `install.c` does.

import { type CommandInvocation, defineCommand } from "../command-registry";
import type { FsNode } from "../fs-node";
import { openForReading } from "../fs-read";
import { removeEntry } from "../fs-remove";
import { hostOf } from "../fs-tree";
import {
  changeMode,
  changeOwner,
  type ChangeModeError,
  makeDirectory,
  type MakeDirectoryError,
  type Ownership,
  setTimes,
  writeFile,
  type WriteError,
} from "../fs-write";
import type { CommandResult } from "../interpreter";
import { tryHelpMessage } from "../options";
import { localeQuote, shellQuoteAlways } from "../quote";
import type { World } from "../world";
import { parseGroup, parseOwner } from "./chown-spec";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { lstatPath, statPath } from "./file-details";
import { nameInDirectory } from "./file-names";
import { type AncestorFailure, makeAncestors } from "./mkdir";
import { adjustMode, type ModeChange, parseMode } from "./mode-spec";
import { REMOVE_ERROR_MESSAGES } from "./unlink";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
const FAILURE = 1;

const DEFAULT_MODE = "755";

const ERROR_MESSAGES: Readonly<Record<ChangeModeError | MakeDirectoryError | WriteError, string>> =
  {
    ...LOOKUP_ERROR_MESSAGES,
    EEXIST: "File exists",
    EISDIR: "Is a directory",
    EPERM: "Operation not permitted",
  };

type InstallOption =
  | "backup"
  | "compare"
  | "context"
  | "debug"
  | "directory"
  | "group"
  | "mode"
  | "no-target-directory"
  | "owner"
  | "preserve-context"
  | "preserve-timestamps"
  | "strip"
  | "strip-program"
  | "suffix"
  | "target-directory"
  | "verbose"
  | "help"
  | "version"
  | "ignored"
  | "create-leading";

export const install = defineCommand<InstallOption>({
  name: "install",
  options: [
    { id: "backup", long: "backup", argument: "optional" },
    { id: "backup", short: "b", argument: "none" },
    { id: "compare", short: "C", long: "compare", argument: "none" },
    { id: "context", short: "Z", argument: "none" },
    { id: "context", long: "context", argument: "optional" },
    { id: "debug", long: "debug", argument: "none" },
    { id: "directory", short: "d", long: "directory", argument: "none" },
    { id: "group", short: "g", long: "group", argument: "required" },
    { id: "mode", short: "m", long: "mode", argument: "required" },
    { id: "no-target-directory", short: "T", long: "no-target-directory", argument: "none" },
    { id: "owner", short: "o", long: "owner", argument: "required" },
    { id: "preserve-context", long: "preserve-context", argument: "none" },
    { id: "preserve-timestamps", short: "p", long: "preserve-timestamps", argument: "none" },
    { id: "strip", short: "s", long: "strip", argument: "none" },
    { id: "strip-program", long: "strip-program", argument: "required" },
    { id: "suffix", short: "S", long: "suffix", argument: "required" },
    { id: "target-directory", short: "t", long: "target-directory", argument: "required" },
    { id: "verbose", short: "v", long: "verbose", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
    { id: "ignored", short: "c", argument: "none" },
    { id: "create-leading", short: "D", argument: "none" },
  ],
  simulated: [
    "directory",
    "group",
    "mode",
    "no-target-directory",
    "owner",
    "preserve-timestamps",
    "target-directory",
    "verbose",
    "ignored",
    "create-leading",
  ],
  usageErrorStatus: FAILURE,
  run: (invocation) => new Installation(invocation).run(),
});

/** One run of `install`. */
class Installation {
  private world: World;
  private exitStatus = 0;
  private mode: readonly ModeChange[] = [];
  private ownership: Ownership = {};

  constructor(private readonly invocation: CommandInvocation<InstallOption>) {
    this.world = invocation.world;
  }

  run(): CommandResult {
    const { operands, session } = this.invocation;
    const makesDirectories = this.has("directory");
    const targetOption = this.argument("target-directory");
    if (makesDirectories && targetOption !== undefined) {
      return this.end("target directory not allowed when installing a directory");
    }
    const [first, second] = operands;
    if (first === undefined) {
      return this.end("missing file operand", true);
    }
    const single = this.has("no-target-directory");
    if (single && operands.length > 2) {
      return this.end(`extra operand ${shellQuoteAlways(operands[2] ?? "")}`, true);
    }
    if (!makesDirectories && targetOption === undefined && second === undefined) {
      return this.end(`missing destination file operand after ${shellQuoteAlways(first)}`, true);
    }
    const problem = this.readAttributes();
    if (problem !== undefined) {
      return this.end(problem);
    }
    if (makesDirectories) {
      for (const directory of operands) {
        this.installDirectory(directory);
      }
      return this.result();
    }

    const destination = targetOption ?? operands.at(-1) ?? "";
    const sources = targetOption === undefined ? operands.slice(0, -1) : operands;
    if (
      targetOption !== undefined &&
      this.has("create-leading") &&
      !this.makeLeading(`${destination}/file`)
    ) {
      return this.result();
    }
    const target = statPath(this.world, session, destination);
    const isDirectory = !single && target.ok && target.node.kind === "directory";
    if (!isDirectory && (targetOption !== undefined || sources.length > 1)) {
      const reason = LOOKUP_ERROR_MESSAGES[target.ok ? "ENOTDIR" : target.error];
      const what = targetOption === undefined ? "target" : "target directory";
      return this.end(`${what} ${shellQuoteAlways(destination)}: ${reason}`);
    }
    for (const source of sources) {
      this.installFile(source, isDirectory ? nameInDirectory(destination, source) : destination);
    }
    return this.result();
  }

  private has(id: InstallOption): boolean {
    return this.invocation.options.some((option) => option.id === id);
  }

  private argument(id: InstallOption): string | undefined {
    return this.invocation.options.findLast((option) => option.id === id)?.argument;
  }

  private result(): CommandResult {
    return { exitStatus: this.exitStatus, world: this.world };
  }

  /** Ends before anything is installed. */
  private end(message: string, tryHelp = false): CommandResult {
    this.fail(message);
    if (tryHelp) {
      this.invocation.stderr(tryHelpMessage(this.invocation.name));
    }
    return this.result();
  }

  private fail(message: string): void {
    this.invocation.stderr(`${this.invocation.name}: ${message}\n`);
    this.exitStatus = FAILURE;
  }

  private announce(message: string): void {
    if (this.has("verbose")) {
      this.invocation.stdout(`${message}\n`);
    }
  }

  /** Reads `-m`, `-o` and `-g`; returns the message for an invalid one. */
  private readAttributes(): string | undefined {
    const modeText = this.argument("mode") ?? DEFAULT_MODE;
    const mode = parseMode(modeText);
    if (mode === undefined) {
      return `invalid mode ${localeQuote(modeText)}`;
    }
    this.mode = mode;
    const host = hostOf(this.world, this.invocation.session);
    const ownerText = this.argument("owner");
    const groupText = this.argument("group");
    const owner = ownerText === undefined ? undefined : parseOwner(host, ownerText);
    if (ownerText !== undefined && owner === undefined) {
      return `invalid user ${localeQuote(ownerText)}`;
    }
    const group = groupText === undefined ? undefined : parseGroup(host, groupText);
    if (groupText !== undefined && group === undefined) {
      return `invalid group ${localeQuote(groupText)}`;
    }
    this.ownership = { owner, group };
    return undefined;
  }

  /** `install -d DIR`: the directory with its parents; an existing one gets the mode, too. */
  private installDirectory(directory: string): void {
    const failure = this.makeParents(directory);
    if (failure !== undefined) {
      this.failDirectory(localeQuote(failure.prefix), failure.error);
      return;
    }
    const { session, clock } = this.invocation;
    const made = makeDirectory(this.world, session, directory, clock);
    if (made.ok) {
      this.world = made.world;
      this.announce(`${this.invocation.name}: creating directory ${shellQuoteAlways(directory)}`);
    } else {
      const found = statPath(this.world, session, directory);
      if (made.error !== "EEXIST" || !found.ok || found.node.kind !== "directory") {
        this.failDirectory(localeQuote(directory), made.error);
        return;
      }
    }
    this.setAttributes(directory, "directory");
  }

  private failDirectory(quoted: string, error: MakeDirectoryError): void {
    this.fail(`cannot create directory ${quoted}: ${ERROR_MESSAGES[error]}`);
  }

  /** `install -D`: the directories on the way to `path`; `false` after an error message. */
  private makeLeading(path: string): boolean {
    const failure = this.makeParents(path);
    if (failure !== undefined) {
      this.failDirectory(shellQuoteAlways(failure.prefix), failure.error);
    }
    return failure === undefined;
  }

  /** Creates the missing directories on the way to `path`. */
  private makeParents(path: string): AncestorFailure | undefined {
    const { world, failure } = makeAncestors(
      this.invocation,
      this.world,
      { operand: path, umask: 0o022 },
      (prefix) => {
        this.announce(`${this.invocation.name}: creating directory ${shellQuoteAlways(prefix)}`);
      },
    );
    this.world = world;
    return failure;
  }

  /**
   * copy.c's `same_file_ok` for a destination that is removed first: only another name of the
   * source, a symbolic link or a hard link, may give way.
   */
  private isSameFile(source: string, destination: string): boolean {
    const { session } = this.invocation;
    const from = statPath(this.world, session, source);
    const to = statPath(this.world, session, destination);
    const entry = lstatPath(this.world, session, destination);
    return from.ok && to.ok && from.path === to.path && entry.ok && entry.node.kind !== "symlink";
  }

  private installFile(source: string, destination: string): void {
    const { session, clock } = this.invocation;
    const from = shellQuoteAlways(source);
    const to = shellQuoteAlways(destination);
    const found = statPath(this.world, session, source);
    if (!found.ok) {
      this.fail(`cannot stat ${from}: ${LOOKUP_ERROR_MESSAGES[found.error]}`);
      return;
    }
    if (found.node.kind === "directory") {
      this.fail(`omitting directory ${from}`);
      return;
    }
    const opened = openForReading(this.world, session, source);
    if (!opened.ok) {
      this.fail(`cannot open ${from} for reading: ${LOOKUP_ERROR_MESSAGES[opened.error]}`);
      return;
    }
    if (
      this.has("create-leading") &&
      this.argument("target-directory") === undefined &&
      !this.makeLeading(destination)
    ) {
      return;
    }
    const existing = statPath(this.world, session, destination);
    if (existing.ok && this.isSameFile(source, destination)) {
      this.fail(`${from} and ${to} are the same file`);
      return;
    }
    if (existing.ok && existing.node.kind === "directory") {
      this.fail(`cannot overwrite directory ${to} with non-directory`);
      return;
    }
    if (lstatPath(this.world, session, destination).ok) {
      const removed = removeEntry(this.world, session, destination, "file", clock);
      if (!removed.ok) {
        this.fail(`cannot remove ${to}: ${REMOVE_ERROR_MESSAGES[removed.error]}`);
        return;
      }
      this.world = removed.world;
      this.announce(`removed ${to}`);
    }
    const content = opened.opened.kind === "file" ? opened.opened.content : "";
    const written = writeFile(
      this.world,
      session,
      { path: destination, text: content, mode: "truncate", createMode: 0o600 },
      clock,
    );
    if (!written.ok) {
      this.fail(`cannot create regular file ${to}: ${ERROR_MESSAGES[written.error]}`);
      return;
    }
    this.world = written.world;
    this.announce(`${from} -> ${to}`);
    if (this.has("preserve-timestamps")) {
      const update = { kind: "explicit", mtime: found.node.mtime } as const;
      const timed = setTimes(this.world, session, destination, update, clock);
      this.world = timed.ok ? timed.world : this.world;
    }
    this.setAttributes(destination, "file");
  }

  /** Sets the owner, the group and then the mode, because chown(2) clears the special bits. */
  private setAttributes(path: string, kind: FsNode["kind"]): void {
    const { session } = this.invocation;
    const owned = changeOwner(this.world, session, path, this.ownership);
    if (!owned.ok) {
      const reason = ERROR_MESSAGES[owned.error];
      this.fail(`cannot change ownership of ${shellQuoteAlways(path)}: ${reason}`);
      return;
    }
    this.world = owned.world;
    const mode = adjustMode(0, kind === "directory", 0, this.mode);
    const changed = changeMode(this.world, session, path, mode);
    if (!changed.ok) {
      const reason = ERROR_MESSAGES[changed.error];
      this.fail(`cannot change permissions of ${shellQuoteAlways(path)}: ${reason}`);
      return;
    }
    this.world = changed.world;
  }
}

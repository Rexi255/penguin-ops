// The coreutils command `chmod` 9.7, following `src/chmod.c`: changes the mode of files to an octal
// mode or by symbolic changes (`mode-spec.ts`), with `-R` for a whole tree. A directory changes
// before its contents, so `chmod -R a-x dir` locks itself out of `dir`, as on a real system. Modes
// that start with a minus sign, such as `chmod -w file`, look like options and are read as such.

import { type CommandInvocation, defineCommand } from "../command-registry";
import { modeString } from "../file-status";
import type { FsNode } from "../fs-node";
import { openDirectory } from "../fs-read";
import { changeMode, type ChangeModeError } from "../fs-write";
import type { CommandResult } from "../interpreter";
import type { OptionSpec } from "../options";
import { tryHelpMessage } from "../options";
import { localeQuote, shellQuoteAlways } from "../quote";
import type { World } from "../world";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { childPath, lstatPath, quotef, statPath } from "./file-details";
import { adjustMode, type ModeChange, parseMode } from "./mode-spec";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
const FAILURE = 1;

type ChmodOption =
  | "changes"
  | "dereference"
  | "recursive"
  | "no-dereference"
  | "no-preserve-root"
  | "preserve-root"
  | "quiet"
  | "reference"
  | "verbose"
  | "help"
  | "version"
  | "walk-links"
  | "mode";

/** The characters a mode such as `-w` or `-x,g+s` may start with after its minus sign. */
const MODE_CHARACTERS = "rwxXstugoa,+=01234567";

export const chmod = defineCommand<ChmodOption>({
  name: "chmod",
  options: [
    { id: "changes", short: "c", long: "changes", argument: "none" },
    { id: "dereference", long: "dereference", argument: "none" },
    { id: "recursive", short: "R", long: "recursive", argument: "none" },
    { id: "no-dereference", short: "h", long: "no-dereference", argument: "none" },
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
    ...Array.from(MODE_CHARACTERS, (short): OptionSpec<ChmodOption> => ({
      id: "mode",
      short,
      argument: "optional",
    })),
  ],
  simulated: [
    "changes",
    "dereference",
    "recursive",
    "no-preserve-root",
    "preserve-root",
    "quiet",
    "reference",
    "verbose",
    "mode",
  ],
  usageErrorStatus: FAILURE,
  run: runChmod,
});

function runChmod(invocation: CommandInvocation<ChmodOption>): CommandResult {
  const { world, session, name, options, operands, stderr } = invocation;
  const usageError = (message: string): CommandResult => {
    stderr(`${name}: ${message}\n${tryHelpMessage(name)}`);
    return { exitStatus: FAILURE };
  };
  const reference = options.findLast((option) => option.id === "reference")?.argument;
  const optionModes = options.filter((option) => option.id === "mode");
  const optionMode = optionModes.map((mode) => mode.name + (mode.argument ?? "")).join(",");
  if (reference !== undefined && optionMode !== "") {
    return usageError("cannot combine mode and --reference options");
  }
  const modeOperand = reference === undefined && optionMode === "";
  const mode = modeOperand ? operands[0] : optionMode;
  const files = modeOperand ? operands.slice(1) : operands;
  if (files.length === 0) {
    const after = operands.at(-1);
    return usageError(
      after === undefined || !modeOperand
        ? "missing operand"
        : `missing operand after ${localeQuote(after)}`,
    );
  }
  let changes: readonly ModeChange[] | undefined;
  if (reference === undefined) {
    changes = parseMode(mode ?? "");
    if (changes === undefined) {
      return usageError(`invalid mode: ${localeQuote(mode ?? "")}`);
    }
  } else {
    const found = statPath(world, session, reference);
    if (!found.ok) {
      const reason = LOOKUP_ERROR_MESSAGES[found.error];
      stderr(`${name}: failed to get attributes of ${shellQuoteAlways(reference)}: ${reason}\n`);
      return { exitStatus: FAILURE };
    }
    changes = parseMode(found.node.mode.toString(8).padStart(5, "0"));
  }
  return new ChangeModes(invocation, changes ?? [], optionMode !== "").run(files);
}

/** The mode as chmod's messages show it: `0644 (rw-r--r--)`. */
function describeMode(kind: FsNode["kind"], mode: number): string {
  return `${mode.toString(8).padStart(4, "0")} (${modeString(kind, mode).slice(1)})`;
}

/** One run of `chmod` over its files. */
class ChangeModes {
  private world: World;
  private exitStatus = 0;
  private readonly recursive: boolean;
  private readonly quiet: boolean;
  /** `-v` writes a line for every file, `-c` for every changed one; the last one counts. */
  private readonly report: "all" | "changes" | "nothing";
  private readonly preserveRoot: boolean;

  /** @param surprises Whether the mode was an option, so the umask may surprise the user. */
  constructor(
    private readonly invocation: CommandInvocation<ChmodOption>,
    private readonly changes: readonly ModeChange[],
    private readonly surprises: boolean,
  ) {
    const last = (...ids: ChmodOption[]) =>
      invocation.options.findLast((option) => ids.includes(option.id))?.id;
    this.world = invocation.world;
    this.recursive = last("recursive") !== undefined;
    this.quiet = last("quiet") !== undefined;
    const report = last("verbose", "changes");
    this.report = report === undefined ? "nothing" : report === "verbose" ? "all" : "changes";
    this.preserveRoot = last("preserve-root", "no-preserve-root") === "preserve-root";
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

  /**
   * Changes `path`, and with `-R` then everything below it. A symbolic link among the operands leads
   * to its target; `-R` passes over the links it meets (`inside`).
   */
  private change(path: string, inside = false): void {
    const { session, stdout, stderr, name } = this.invocation;
    const itself = lstatPath(this.world, session, path);
    const found = statPath(this.world, session, path);
    if (itself.ok && itself.node.kind === "symlink") {
      if (inside) {
        if (this.report === "all") {
          stdout(`neither symbolic link ${shellQuoteAlways(path)} nor referent has been changed\n`);
        }
        return;
      }
      if (!found.ok && found.error === "ENOENT") {
        this.fail(`cannot operate on dangling symlink ${shellQuoteAlways(path)}`);
        this.couldNotAccess(path);
        return;
      }
    }
    if (!found.ok) {
      this.fail(`cannot access ${shellQuoteAlways(path)}: ${LOOKUP_ERROR_MESSAGES[found.error]}`);
      this.couldNotAccess(path);
      return;
    }
    const { node } = found;
    const isDirectory = node.kind === "directory";
    const wanted = adjustMode(node.mode, isDirectory, session.umask, this.changes);
    const before = describeMode(node.kind, node.mode);
    const changed = changeMode(this.world, session, path, wanted);
    if (!changed.ok) {
      this.fail(`changing permissions of ${shellQuoteAlways(path)}: ${this.reason(changed.error)}`);
      if (this.report === "all") {
        stdout(
          `failed to change mode of ${shellQuoteAlways(path)} from ${before} ` +
            `to ${describeMode(node.kind, wanted)}\n`,
        );
      }
    } else {
      this.world = changed.world;
      const after = statPath(this.world, session, path);
      const mode = after.ok ? after.node.mode : wanted;
      if (mode !== node.mode && this.report !== "nothing") {
        stdout(
          `mode of ${shellQuoteAlways(path)} changed from ${before} ` +
            `to ${describeMode(node.kind, mode)}\n`,
        );
      } else if (this.report === "all") {
        stdout(`mode of ${shellQuoteAlways(path)} retained as ${before}\n`);
      }
      const naive = adjustMode(node.mode, isDirectory, 0, this.changes);
      if (this.surprises && (mode & ~naive) !== 0) {
        const shown = (value: number) => modeString(node.kind, value).slice(1);
        stderr(
          `${name}: ${quotef(path)}: new permissions are ${shown(mode)}, not ${shown(naive)}\n`,
        );
        this.exitStatus = FAILURE;
      }
    }
    if (isDirectory && this.recursive) {
      this.changeEntries(path);
    }
  }

  private changeEntries(path: string): void {
    const opened = openDirectory(this.world, this.invocation.session, path);
    if (!opened.ok) {
      const reason = LOOKUP_ERROR_MESSAGES[opened.error];
      this.fail(`cannot read directory ${shellQuoteAlways(path)}: ${reason}`);
      this.couldNotAccess(path);
      return;
    }
    for (const entry of opened.entries) {
      if (entry.name !== "." && entry.name !== "..") {
        this.change(childPath(path, entry.name), true);
      }
    }
  }

  private couldNotAccess(path: string): void {
    if (this.report === "all") {
      this.invocation.stdout(`${shellQuoteAlways(path)} could not be accessed\n`);
    }
  }

  private reason(error: ChangeModeError): string {
    return error === "EPERM" ? "Operation not permitted" : LOOKUP_ERROR_MESSAGES[error];
  }

  /** Writes `chmod: MESSAGE` unless `-f` is given; the exit status becomes 1. */
  private fail(message: string): void {
    if (!this.quiet) {
      this.invocation.stderr(`${this.invocation.name}: ${message}\n`);
    }
    this.exitStatus = FAILURE;
  }
}

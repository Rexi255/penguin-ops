// The coreutils commands `ln` and `link` 9.7 (ADR 0186), following `src/ln.c`. `ln TARGET NAME` gives
// a file a second name (a hard link), `ln -s TARGET NAME` creates a symbolic link that holds the
// text TARGET. When the last operand is a directory (or with `-t DIR`), every link goes into it
// under the last component of its target; a single operand gets its link in the working directory.
// `-f` replaces an existing name, `-n` treats a symbolic link to a directory as an ordinary name,
// `-r` works out the target as seen from the link, `-v` names every link. Backups (`-b`, `-S`) and
// hard links to directories (`-d`) are not simulated.

import { type CommandInvocation, defineCommand } from "../command-registry";
import { createHardLink, createSymlink, type LinkError } from "../fs-link";
import { removeEntry } from "../fs-remove";
import type { CommandResult } from "../interpreter";
import type { LookupError } from "../lookup";
import { tryHelpMessage } from "../options";
import { shellQuoteAlways } from "../quote";
import type { World } from "../world";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { lstatPath, quotef, statPath } from "./file-details";
import { fileNameConcat, lastComponent, stripTrailingSlashes } from "./file-names";
import { relativePath } from "./realpath";
import { canonicalize } from "./realpath-canonicalize";
import { REMOVE_ERROR_MESSAGES } from "./unlink";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
const FAILURE = 1;

type LnOption =
  | "backup"
  | "directory"
  | "force"
  | "interactive"
  | "logical"
  | "no-dereference"
  | "no-target-directory"
  | "physical"
  | "relative"
  | "suffix"
  | "symbolic"
  | "target-directory"
  | "verbose"
  | "help"
  | "version";

export const ln = defineCommand<LnOption>({
  name: "ln",
  options: [
    { id: "backup", long: "backup", argument: "optional" },
    { id: "directory", short: "d", long: "directory", argument: "none" },
    { id: "no-dereference", short: "n", long: "no-dereference", argument: "none" },
    { id: "no-target-directory", short: "T", long: "no-target-directory", argument: "none" },
    { id: "force", short: "f", long: "force", argument: "none" },
    { id: "interactive", short: "i", long: "interactive", argument: "none" },
    { id: "suffix", short: "S", long: "suffix", argument: "required" },
    { id: "target-directory", short: "t", long: "target-directory", argument: "required" },
    { id: "logical", short: "L", long: "logical", argument: "none" },
    { id: "physical", short: "P", long: "physical", argument: "none" },
    { id: "relative", short: "r", long: "relative", argument: "none" },
    { id: "symbolic", short: "s", long: "symbolic", argument: "none" },
    { id: "verbose", short: "v", long: "verbose", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
    { id: "backup", short: "b", argument: "none" },
    { id: "directory", short: "F", argument: "none" },
  ],
  simulated: [
    "force",
    "interactive",
    "logical",
    "no-dereference",
    "no-target-directory",
    "physical",
    "relative",
    "symbolic",
    "target-directory",
    "verbose",
  ],
  usageErrorStatus: FAILURE,
  checkOption: (option, before) =>
    option.id === "target-directory" && before.some((earlier) => earlier.id === option.id)
      ? { message: "multiple target directories specified", tryHelp: false }
      : undefined,
  run: (invocation) => new Linking(invocation).run(),
});

export const link = defineCommand({
  name: "link",
  options: [
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: [],
  usageErrorStatus: FAILURE,
  run: ({ name, world, session, clock, operands, stderr }) => {
    const [from, to, extra] = operands;
    if (from === undefined || to === undefined || extra !== undefined) {
      const problem =
        from === undefined
          ? "missing operand"
          : extra === undefined
            ? `missing operand after ${shellQuoteAlways(from)}`
            : `extra operand ${shellQuoteAlways(extra)}`;
      stderr(`${name}: ${problem}\n${tryHelpMessage(name)}`);
      return { exitStatus: FAILURE };
    }
    const linked = createHardLink(world, session, from, to, false, clock);
    if (!linked.ok) {
      const names = `${shellQuoteAlways(to)} to ${shellQuoteAlways(from)}`;
      stderr(`${name}: cannot create link ${names}: ${LINK_ERROR_MESSAGES[linked.error]}\n`);
      return { exitStatus: FAILURE };
    }
    return { exitStatus: 0, world: linked.world };
  },
});

/** The messages of the errors of symlink(2) and linkat(2), as `strerror(3)` writes them. */
export const LINK_ERROR_MESSAGES: Readonly<Record<LinkError, string>> = {
  ...LOOKUP_ERROR_MESSAGES,
  EEXIST: "File exists",
  EPERM: "Operation not permitted",
};

/** The result of the first try to create a link; `undefined` if `ln` has not tried yet. */
type Attempt = "ok" | LinkError | undefined;

/** `ln -i` asks a question on the terminal, which the game cannot answer. */
class Question extends Error {
  constructor() {
    super("ln asks a question");
  }
}

/** One run of `ln`. */
class Linking {
  private world: World;
  private failed = false;
  private readonly symbolic: boolean;
  private readonly relative: boolean;
  private readonly logical: boolean;
  /** Whether `-f` or `-i` lets the link replace an existing name. */
  private readonly replaces: "force" | "interactive" | undefined;
  /** The canonical paths of the links made with `-f` or `-i` in one directory (`dest_set`). */
  private created: Set<string> | undefined;

  constructor(private readonly invocation: CommandInvocation<LnOption>) {
    this.world = invocation.world;
    this.symbolic = this.has("symbolic");
    this.relative = this.has("relative");
    this.logical = this.last("logical", "physical") === "logical";
    const replaces = this.last("force", "interactive");
    this.replaces = replaces === "force" || replaces === "interactive" ? replaces : undefined;
  }

  run(): CommandResult {
    try {
      this.linkOperands();
    } catch (failure) {
      if (failure instanceof Question) {
        return { stop: { key: "terminal-input-not-simulated" }, world: this.world };
      }
      throw failure;
    }
    return { exitStatus: this.failed ? FAILURE : 0, world: this.world };
  }

  private has(id: LnOption): boolean {
    return this.last(id) !== undefined;
  }

  private last(...ids: LnOption[]): LnOption | undefined {
    return this.invocation.options.findLast((option) => ids.includes(option.id))?.id;
  }

  /** ln.c's `main` after the options: finds the directory for the links and creates each one. */
  private linkOperands(): void {
    const { name, options, operands } = this.invocation;
    const tryHelp = `\n${tryHelpMessage(name).trimEnd()}`;
    const [first, second, third] = operands;
    if (first === undefined) {
      this.fail(`missing file operand${tryHelp}`);
      return;
    }
    if (this.relative && !this.symbolic) {
      this.fail("cannot do --relative without --symbolic");
      return;
    }
    const target = options.find((option) => option.id === "target-directory")?.argument;
    if (this.has("no-target-directory")) {
      if (target !== undefined) {
        this.fail("cannot combine --target-directory and --no-target-directory");
      } else if (second === undefined) {
        this.fail(`missing destination file operand after ${q(first)}${tryHelp}`);
      } else if (third !== undefined) {
        this.fail(`extra operand ${q(third)}${tryHelp}`);
      } else {
        this.linkOne(first, second, undefined);
      }
      return;
    }
    if (target !== undefined) {
      const error = this.directoryError(target);
      if (error === undefined) {
        this.linkInto(target, operands);
      } else {
        this.fail(`target ${q(target)}: ${LOOKUP_ERROR_MESSAGES[error]}`);
      }
      return;
    }
    if (second === undefined) {
      this.linkInto(".", operands);
      return;
    }
    const last = operands.at(-1) ?? "";
    const attempt = third === undefined ? this.attempt(first, second) : undefined;
    if (attempt !== "ok") {
      const error = this.directoryError(last);
      if (error === undefined) {
        this.linkInto(last, operands.slice(0, -1));
        return;
      }
      if (third !== undefined) {
        this.fail(`target ${q(last)}: ${LOOKUP_ERROR_MESSAGES[error]}`);
        return;
      }
    }
    this.linkOne(first, second, attempt);
  }

  /** Why links cannot go into `name`: with `-n`, a symbolic link is no directory. */
  private directoryError(name: string): LookupError | undefined {
    const find = this.has("no-dereference") ? lstatPath : statPath;
    const found = find(this.world, this.invocation.session, name);
    if (!found.ok) {
      return found.error;
    }
    return found.node.kind === "directory" ? undefined : "ENOTDIR";
  }

  private linkInto(directory: string, sources: readonly string[]): void {
    if (sources.length >= 2 && this.replaces !== undefined) {
      this.created = new Set();
    }
    for (const source of sources) {
      const base = stripTrailingSlashes(lastComponent(source));
      this.linkOne(source, fileNameConcat(directory, base), undefined);
    }
  }

  /** `atomic_link`: creates the link if nothing is in the way; `-r` needs more work first. */
  private attempt(source: string, destination: string): Attempt {
    return this.relative ? undefined : this.create(source, destination);
  }

  /** symlink(2) or linkat(2); applies it to the world when it works. */
  private create(source: string, destination: string): "ok" | LinkError {
    const { session, clock } = this.invocation;
    const linked = this.symbolic
      ? createSymlink(this.world, session, source, destination, clock)
      : createHardLink(this.world, session, source, destination, this.logical, clock);
    if (!linked.ok) {
      return linked.error;
    }
    this.world = linked.world;
    return "ok";
  }

  /** ln.c's `do_link`: one link, after the first try `earlier`. */
  private linkOne(operand: string, destination: string, earlier: Attempt): void {
    let source = operand;
    let attempt = earlier ?? this.attempt(source, destination);
    if (attempt !== "ok") {
      if (!this.symbolic && !this.isLinkable(source)) {
        return;
      }
      if (this.relative) {
        source = this.relativeTarget(source, destination);
      }
      if (this.replaces !== undefined && !this.makeRoom(source, destination)) {
        return;
      }
      attempt = this.create(source, destination);
    }
    if (attempt === "ok") {
      if (this.has("verbose")) {
        const arrow = this.symbolic ? "->" : "=>";
        this.invocation.stdout(`${q(destination)} ${arrow} ${q(source)}\n`);
      }
      const entry = lstatPath(this.world, this.invocation.session, destination);
      if (entry.ok) {
        this.created?.add(entry.path);
      }
      return;
    }
    const reason = LINK_ERROR_MESSAGES[attempt];
    if (this.symbolic) {
      const target = source === "" ? " -> ''" : "";
      this.fail(`failed to create symbolic link ${q(destination)}${target}: ${reason}`);
    } else {
      const target = attempt === "EEXIST" ? "" : ` => ${q(source)}`;
      this.fail(`failed to create hard link ${q(destination)}${target}: ${reason}`);
    }
  }

  /** Whether a hard link to `source` is possible: it exists and is no directory. */
  private isLinkable(source: string): boolean {
    const find = this.logical ? statPath : lstatPath;
    const found = find(this.world, this.invocation.session, source);
    if (!found.ok) {
      this.fail(`failed to access ${q(source)}: ${LOOKUP_ERROR_MESSAGES[found.error]}`);
      return false;
    }
    if (found.node.kind === "directory") {
      this.fail(`${quotef(source)}: hard link not allowed for directory`);
      return false;
    }
    return true;
  }

  /** `convert_abs_rel`: `source` as seen from the directory of the link. */
  private relativeTarget(source: string, destination: string): string {
    const { session } = this.invocation;
    const base = stripTrailingSlashes(lastComponent(destination));
    const directory = destination.slice(0, stripTrailingSlashes(destination).length - base.length);
    const from = canonicalize(this.world, session, directory === "" ? "." : directory, "missing");
    const to = canonicalize(this.world, session, source, "missing");
    return from.ok && to.ok ? relativePath(to.path, from.path) : source;
  }

  /** Removes an existing `destination` for `-f` and `-i`; returns whether `ln` goes on. */
  private makeRoom(source: string, destination: string): boolean {
    const { name, session, clock, stderr } = this.invocation;
    const existing = lstatPath(this.world, session, destination);
    if (!existing.ok) {
      if (existing.error === "ENOENT") {
        return true;
      }
      this.fail(`failed to access ${q(destination)}: ${LOOKUP_ERROR_MESSAGES[existing.error]}`);
      return false;
    }
    if (existing.node.kind === "directory") {
      this.fail(`${quotef(destination)}: cannot overwrite directory`);
      return false;
    }
    if (this.created?.has(existing.path) === true) {
      this.fail(`will not overwrite just-created ${q(destination)} with ${q(source)}`);
      return false;
    }
    if (!this.symbolic || !this.relative) {
      const entry = lstatPath(this.world, session, source);
      if (entry.ok && entry.path === existing.path) {
        this.fail(`${q(source)} and ${q(destination)} are the same file`);
        return false;
      }
    }
    if (this.replaces === "interactive") {
      stderr(`${name}: replace ${q(destination)}? `);
      throw new Question();
    }
    const removed = removeEntry(this.world, session, destination, "file", clock);
    if (!removed.ok) {
      const kind = this.symbolic ? "symbolic" : "hard";
      const reason = REMOVE_ERROR_MESSAGES[removed.error];
      this.fail(`failed to create ${kind} link ${q(destination)}: ${reason}`);
      return false;
    }
    this.world = removed.world;
    return true;
  }

  private fail(message: string): void {
    this.invocation.stderr(`${this.invocation.name}: ${message}\n`);
    this.failed = true;
  }
}

function q(name: string): string {
  return shellQuoteAlways(name);
}

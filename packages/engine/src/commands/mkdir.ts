// The coreutils command `mkdir` 9.7 (ADR 0060), following `src/mkdir.c` and gnulib's
// `make_dir_parents` and `mkancesdirs`. `mkdir` creates each operand as a directory with the
// mode `0777 & ~umask`. With `-p` it first creates the missing directories on the way (each one
// also writable and searchable for its owner, whatever the umask says) and enters them like
// chdir(2), and an operand that already is a directory is no error. `-v` writes a line for every
// directory it creates, and `-m` sets the mode of the operands.

import { type CommandInvocation, defineCommand } from "../command-registry";
import {
  changeMode,
  makeDirectory,
  type MakeDirectoryError,
  type MakeDirectoryResult,
} from "../fs-write";
import type { CommandResult } from "../interpreter";
import { lookup } from "../lookup";
import { localeQuote, shellQuoteAlways } from "../quote";
import type { Session } from "../session";
import { hostOf } from "../fs-tree";
import { type World } from "../world";
import { changeDirectory, directoryView, LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { adjustMode, type ModeChange, parseMode } from "./mode-spec";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
const FAILURE = 1;

/** The owner's write and search bits, which `mkdir -p` keeps for the directories on the way. */
const OWNER_WRITE_SEARCH = 0o300;

/** The mode that symbolic changes of `-m` such as `go-w` start from. */
const FULL_MODE = 0o777;

const SETUID_SETGID = 0o6000;

type MkdirOption = "context" | "mode" | "parents" | "verbose" | "help" | "version";

export const mkdir = defineCommand<MkdirOption>({
  name: "mkdir",
  // The `longopts` of coreutils 9.7; `-Z` takes no argument, `--context` an optional one.
  options: [
    { id: "context", short: "Z", argument: "none" },
    { id: "context", long: "context", argument: "optional" },
    { id: "mode", short: "m", long: "mode", argument: "required" },
    { id: "parents", short: "p", long: "parents", argument: "none" },
    { id: "verbose", short: "v", long: "verbose", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["mode", "parents", "verbose"],
  usageErrorStatus: FAILURE,
  run: (invocation) => {
    if (invocation.operands.length === 0) {
      invocation.stderr(
        `${invocation.name}: missing operand\n` +
          `Try '${invocation.name} --help' for more information.\n`,
      );
      return { exitStatus: FAILURE };
    }
    const modeText = invocation.options.findLast(({ id }) => id === "mode")?.argument;
    const changes = modeText === undefined ? undefined : parseMode(modeText);
    if (modeText !== undefined && changes === undefined) {
      invocation.stderr(`${invocation.name}: invalid mode ${localeQuote(modeText)}\n`);
      return { exitStatus: FAILURE };
    }
    return new MakeDirectories(invocation, changes).run();
  },
});

/** The messages of the errors of mkdir(2) and chdir(2), as `strerror(3)` writes them. */
const ERROR_MESSAGES: Readonly<Record<MakeDirectoryError, string>> = {
  ...LOOKUP_ERROR_MESSAGES,
  EEXIST: "File exists",
};

/** A directory on the way to an operand: the operand up to it, and its own name. */
export interface Ancestor {
  /** The operand up to the end of this component, such as `./a/b` for `./a/b/c`. */
  readonly prefix: string;
  /** The component itself, such as `b`. */
  readonly component: string;
}

/**
 * The directories on the way to `file` and the rest after them, as gnulib's `mkancesdirs`
 * scans the name from left to right: every component that a slash and a further component
 * follow is an ancestor. Repeated slashes belong to the separator, a leading slash to the
 * first ancestor, and trailing slashes to the rest.
 */
export function ancestorsOf(file: string): {
  readonly ancestors: readonly Ancestor[];
  readonly rest: string;
} {
  const ancestors: Ancestor[] = [];
  /** The index of the slash after the last component that ended, or -1. */
  let separator = -1;
  /** The index where the component that is not processed yet starts. */
  let start = 0;
  for (let index = 0; index < file.length; index++) {
    const character = file[index];
    const next = file[index + 1];
    if (next === "/") {
      if (character !== "/") {
        separator = index + 1;
      }
    } else if (character === "/" && next !== undefined && separator !== -1) {
      ancestors.push({
        prefix: file.slice(0, separator),
        component: file.slice(start, separator),
      });
      start = index + 1;
    }
  }
  return { ancestors, rest: file.slice(start) };
}

/** A directory that could not be created: the operand up to its name, and why. */
export interface AncestorFailure {
  readonly prefix: string;
  readonly error: MakeDirectoryError;
}

/**
 * Creates the missing directories on the way to `operand` with the umask of `ancestorSession`, as
 * gnulib's `mkancesdirs` does for `mkdir -p` and `install -d`, and calls `announce` for each new one.
 */
export function makeAncestors(
  { session, clock }: Pick<CommandInvocation, "session" | "clock">,
  world: World,
  { operand, umask }: { readonly operand: string; readonly umask: number },
  announce: (prefix: string) => void,
): { readonly world: World; readonly failure: AncestorFailure | undefined } {
  const ancestorSession: Session = { ...session, umask };
  let current = world;
  for (const { prefix, component } of ancestorsOf(operand).ancestors) {
    if (component === ".") {
      continue;
    }
    let makeError: MakeDirectoryError | undefined;
    // ".." exists whenever the directory before it does.
    if (component !== "..") {
      const made = makeDirectory(current, ancestorSession, prefix, clock);
      if (made.ok) {
        current = made.world;
        announce(prefix);
      } else {
        makeError = made.error;
      }
    }
    const entered = changeDirectory(directoryView(current, session), prefix);
    if (!entered.ok) {
      // A missing directory is better explained by why mkdir(2) could not create it. The message
      // names the operand up to here, where `mkancesdirs` cut it.
      const error =
        makeError !== undefined && entered.error === "ENOENT" ? makeError : entered.error;
      return { world: current, failure: { prefix, error } };
    }
  }
  return { world: current, failure: undefined };
}

/** One run of `mkdir` over its operands. */
class MakeDirectories {
  private world: World;
  private readonly parents: boolean;
  private readonly verbose: boolean;
  private failed = false;

  /** @param changes The mode of `-m`, which counts for the operands and not for their parents. */
  constructor(
    private readonly invocation: CommandInvocation<MkdirOption>,
    private readonly changes: readonly ModeChange[] | undefined,
  ) {
    this.world = invocation.world;
    this.parents = invocation.options.some((option) => option.id === "parents");
    this.verbose = invocation.options.some((option) => option.id === "verbose");
  }

  run(): CommandResult {
    for (const operand of this.invocation.operands) {
      if (this.parents) {
        this.makeWithParents(operand);
      } else {
        this.make(operand);
      }
    }
    return { exitStatus: this.failed ? FAILURE : 0, world: this.world };
  }

  /** `mkdir DIR`: one mkdir(2) of the whole operand. */
  private make(operand: string): void {
    const made = this.makeOperand(operand);
    if (!made.ok) {
      this.fail(operand, made.error);
      return;
    }
    this.world = made.world;
    this.announce(operand);
  }

  /** Creates the directory `operand` itself, with the mode of `-m` whatever the umask says. */
  private makeOperand(operand: string): MakeDirectoryResult {
    const { session, clock } = this.invocation;
    if (this.changes === undefined) {
      return makeDirectory(this.world, session, operand, clock);
    }
    const mode = adjustMode(FULL_MODE, true, session.umask, this.changes);
    const made = makeDirectory(this.world, { ...session, umask: 0 }, operand, clock, mode);
    if (!made.ok || (mode & SETUID_SETGID) === 0) {
      return made;
    }
    // mkdir(2) ignores these bits, so mkdir sets them afterwards.
    const changed = changeMode(made.world, session, made.path, mode);
    return changed.ok ? { ...made, world: changed.world } : made;
  }

  /** `mkdir -p DIR`: the directories on the way first, then the operand itself. */
  private makeWithParents(operand: string): void {
    const { session } = this.invocation;
    const umask = session.umask & ~OWNER_WRITE_SEARCH;
    const ancestors = makeAncestors(this.invocation, this.world, { operand, umask }, (prefix) => {
      this.announce(prefix);
    });
    this.world = ancestors.world;
    if (ancestors.failure !== undefined) {
      this.fail(ancestors.failure.prefix, ancestors.failure.error);
      return;
    }
    const made = this.makeOperand(operand);
    if (made.ok) {
      this.world = made.world;
      this.announce(operand);
      return;
    }
    if (made.error === "EEXIST" && this.isDirectory(operand)) {
      return;
    }
    this.fail(operand, made.error);
  }

  /** Whether stat(2) finds a directory at `path`. */
  private isDirectory(path: string): boolean {
    const { session } = this.invocation;
    const host = hostOf(this.world, session);
    const found = lookup(host.root, session.credentials, session.cwd, path);
    return found.ok && found.node.kind === "directory";
  }

  /** Writes `mkdir: created directory 'DIR'` for `-v`. */
  private announce(directory: string): void {
    if (this.verbose) {
      this.invocation.stdout(
        `${this.invocation.name}: created directory ${shellQuoteAlways(directory)}\n`,
      );
    }
  }

  /** Writes `mkdir: cannot create directory ‘DIR’: MESSAGE`. */
  private fail(operand: string, error: MakeDirectoryError): void {
    this.invocation.stderr(
      `${this.invocation.name}: cannot create directory ${localeQuote(operand)}: ${ERROR_MESSAGES[error]}\n`,
    );
    this.failed = true;
  }
}

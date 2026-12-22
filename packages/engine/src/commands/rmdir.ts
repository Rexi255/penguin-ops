// The coreutils command `rmdir` 9.7 (ADR 0147), following `src/rmdir.c`. `rmdir` removes each
// operand with rmdir(2), so only empty directories. With `-p` it then removes the directories
// named on the way in the operand, from the innermost one outwards, and stops at the first that
// fails. `--ignore-fail-on-non-empty` stays silent when a directory could not be removed only
// because it is not empty. `-v` writes a line before every removal it tries.
//
// A trailing slash after a symbolic link to a directory has a message of its own ("Symbolic link not
// followed").

import { type CommandInvocation, defineCommand } from "../command-registry";
import { removeEntry, type RemoveError } from "../fs-remove";
import { hostOf } from "../fs-tree";
import type { CommandResult } from "../interpreter";
import { lookup, lookupLink } from "../lookup";
import { hasPermission } from "../permissions";
import { shellQuoteAlways } from "../quote";
import type { World } from "../world";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { stripTrailingSlashes } from "./file-names";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
const FAILURE = 1;

type RmdirOption = "ignore-fail-on-non-empty" | "parents" | "verbose" | "help" | "version";

export const rmdir = defineCommand<RmdirOption>({
  name: "rmdir",
  // The `longopts` of coreutils 9.7; `--path` is the deprecated, undocumented name of `-p`.
  options: [
    { id: "ignore-fail-on-non-empty", long: "ignore-fail-on-non-empty", argument: "none" },
    { id: "parents", long: "path", argument: "none" },
    { id: "parents", short: "p", long: "parents", argument: "none" },
    { id: "verbose", short: "v", long: "verbose", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["ignore-fail-on-non-empty", "parents", "verbose"],
  usageErrorStatus: FAILURE,
  run: (invocation) => {
    if (invocation.operands.length === 0) {
      invocation.stderr(
        `${invocation.name}: missing operand\n` +
          `Try '${invocation.name} --help' for more information.\n`,
      );
      return { exitStatus: FAILURE };
    }
    return new RemoveDirectories(invocation).run();
  },
});

/** The messages of the errors of rmdir(2), as `strerror(3)` writes them. */
const ERROR_MESSAGES: Readonly<Record<RemoveError, string>> = {
  ...LOOKUP_ERROR_MESSAGES,
  EISDIR: "Is a directory",
  ENOTEMPTY: "Directory not empty",
  EPERM: "Operation not permitted",
  EBUSY: "Device or resource busy",
  EINVAL: "Invalid argument",
};

/**
 * The directories that `rmdir -p` removes after the operand, from the innermost outwards, as
 * rmdir.c's `remove_parents` cuts the name: trailing slashes are stripped first, then each step
 * cuts the name at its last slash together with the slashes in a row before it. A name that is
 * only slashes after its first character keeps the first one, so `/a` leads to `/`, where the
 * removal always fails and ends.
 */
export function parentsOf(operand: string): readonly string[] {
  const parents: string[] = [];
  let name = stripTrailingSlashes(operand);
  for (;;) {
    let slash = name.lastIndexOf("/");
    if (slash === -1) {
      return parents;
    }
    while (slash > 0 && name[slash] === "/") {
      slash--;
    }
    name = name.slice(0, slash + 1);
    parents.push(name);
    // rmdir.c would cut `/` to `/` again; rmdir(2) of `/` always fails, which ends its loop.
    if (name === "/") {
      return parents;
    }
  }
}

/** One run of `rmdir` over its operands. */
class RemoveDirectories {
  private world: World;
  private readonly parents: boolean;
  private readonly verbose: boolean;
  private readonly ignoreNonEmpty: boolean;
  private failed = false;

  constructor(private readonly invocation: CommandInvocation<RmdirOption>) {
    this.world = invocation.world;
    const has = (id: RmdirOption) => invocation.options.some((option) => option.id === id);
    this.parents = has("parents");
    this.verbose = has("verbose");
    this.ignoreNonEmpty = has("ignore-fail-on-non-empty");
  }

  run(): CommandResult {
    for (const operand of this.invocation.operands) {
      const error = this.remove(operand);
      if (error === undefined) {
        if (this.parents) {
          this.removeParents(operand);
        }
      } else if (!this.ignorable(error, operand)) {
        if (error === "ENOTDIR" && this.isLinkWithSlash(operand)) {
          const { name, stderr } = this.invocation;
          const quoted = shellQuoteAlways(operand);
          stderr(`${name}: failed to remove ${quoted}: Symbolic link not followed\n`);
          this.failed = true;
        } else {
          this.fail(`failed to remove ${shellQuoteAlways(operand)}`, error);
        }
      }
    }
    return { exitStatus: this.failed ? FAILURE : 0, world: this.world };
  }

  /** Whether `path` is a symbolic link to a directory with a slash after it. */
  private isLinkWithSlash(path: string): boolean {
    const { session } = this.invocation;
    const { root } = hostOf(this.world, session);
    const { credentials, cwd } = session;
    const target = lookup(root, credentials, cwd, path);
    const link = lookupLink(root, credentials, cwd, path.replace(/\/+$/u, ""));
    return path.endsWith("/") && link.ok && link.node.kind === "symlink" && target.ok;
  }

  /** `-p`: the directories on the way, until the first that cannot be removed. */
  private removeParents(operand: string): void {
    for (const parent of parentsOf(operand)) {
      const error = this.remove(parent);
      if (error !== undefined) {
        if (!this.ignorable(error, parent)) {
          this.fail(`failed to remove directory ${shellQuoteAlways(parent)}`, error);
        }
        return;
      }
    }
  }

  /** One rmdir(2), announced first with `-v`; the error, or `undefined` if it worked. */
  private remove(path: string): RemoveError | undefined {
    const { session, clock, stdout, name } = this.invocation;
    if (this.verbose) {
      stdout(`${name}: removing directory, ${shellQuoteAlways(path)}\n`);
    }
    const removed = removeEntry(this.world, session, path, "directory", clock);
    if (!removed.ok) {
      return removed.error;
    }
    this.world = removed.world;
    return undefined;
  }

  /**
   * rmdir.c's `ignorable_failure`: with `--ignore-fail-on-non-empty`, a directory that is not
   * empty, and an error that a full directory may hide (EACCES, EPERM, EBUSY) when the
   * directory can be read and has entries.
   */
  private ignorable(error: RemoveError, path: string): boolean {
    if (!this.ignoreNonEmpty) {
      return false;
    }
    switch (error) {
      case "ENOTEMPTY":
        return true;
      case "EACCES":
      case "EPERM":
      case "EBUSY":
        return this.isNonEmptyDirectory(path);
      case "ENOENT":
      case "ENOTDIR":
      case "EISDIR":
      case "EINVAL":
      case "ELOOP":
        return false;
    }
  }

  /** gnulib's `directory_status` is `DS_NONEMPTY`: the directory opens and has an entry. */
  private isNonEmptyDirectory(path: string): boolean {
    const { session } = this.invocation;
    const host = hostOf(this.world, session);
    const found = lookup(host.root, session.credentials, session.cwd, path);
    return (
      found.ok &&
      found.node.kind === "directory" &&
      hasPermission(found.node, session.credentials, "read") &&
      found.node.entries.size > 0
    );
  }

  /** Writes `rmdir: TEXT: MESSAGE` and remembers the failure. */
  private fail(text: string, error: RemoveError): void {
    this.invocation.stderr(`${this.invocation.name}: ${text}: ${ERROR_MESSAGES[error]}\n`);
    this.failed = true;
  }
}

// The coreutils command `realpath` 9.7: the canonical absolute path of each operand, or with
// `--relative-to` and `--relative-base` the way to it from another directory. `-s` keeps symbolic
// links in the path, and `-L` takes out `..` before it resolves them.

import { type CommandInvocation, defineCommand } from "../command-registry";
import type { CommandResult } from "../interpreter";
import type { LookupError } from "../lookup";
import { tryHelpMessage } from "../options";
import { splitPath } from "../path";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { quotef, statPath } from "./file-details";
import { canonicalize, type CanonicalizeMode } from "./realpath-canonicalize";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
const FAILURE = 1;

type RealpathOption =
  | "canonicalize"
  | "canonicalize-existing"
  | "canonicalize-missing"
  | "relative-to"
  | "relative-base"
  | "quiet"
  | "strip"
  | "zero"
  | "logical"
  | "physical"
  | "help"
  | "version";

export const realpath = defineCommand<RealpathOption>({
  name: "realpath",
  options: [
    { id: "canonicalize", short: "E", long: "canonicalize", argument: "none" },
    { id: "canonicalize-existing", short: "e", long: "canonicalize-existing", argument: "none" },
    { id: "canonicalize-missing", short: "m", long: "canonicalize-missing", argument: "none" },
    { id: "relative-to", long: "relative-to", argument: "required" },
    { id: "relative-base", long: "relative-base", argument: "required" },
    { id: "quiet", short: "q", long: "quiet", argument: "none" },
    { id: "strip", short: "s", long: "strip", argument: "none" },
    { id: "strip", long: "no-symlinks", argument: "none" },
    { id: "zero", short: "z", long: "zero", argument: "none" },
    { id: "logical", short: "L", long: "logical", argument: "none" },
    { id: "physical", short: "P", long: "physical", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: [
    "canonicalize",
    "canonicalize-existing",
    "canonicalize-missing",
    "relative-to",
    "relative-base",
    "quiet",
    "strip",
    "zero",
    "logical",
    "physical",
  ],
  usageErrorStatus: FAILURE,
  run: runRealpath,
});

/** The options that decide what happens to symbolic links; the last one counts. */
const LINK_MODES: ReadonlySet<RealpathOption> = new Set(["strip", "logical", "physical"]);

function runRealpath(invocation: CommandInvocation<RealpathOption>): CommandResult {
  const { world, session, name, options, operands, stdout, stderr } = invocation;
  if (operands.length === 0) {
    stderr(`${name}: missing operand\n${tryHelpMessage(name)}`);
    return { exitStatus: FAILURE };
  }
  const has = (id: RealpathOption) => options.some((option) => option.id === id);
  const last = (id: RealpathOption) => options.findLast((option) => option.id === id)?.argument;
  const mode = canonicalizeMode(options.map((option) => option.id));
  const links = options.findLast(({ id }) => LINK_MODES.has(id))?.id;
  const resolve = (path: string) => {
    if (links !== "strip" && links !== "logical") {
      return canonicalize(world, session, path, mode);
    }
    const kept = canonicalize(world, session, path, mode, true);
    return links === "strip" || !kept.ok ? kept : canonicalize(world, session, kept.path, mode);
  };
  const end = has("zero") ? "\0" : "\n";
  const fail = (file: string, error: LookupError): CommandResult => {
    stderr(`${name}: ${quotef(file)}: ${LOOKUP_ERROR_MESSAGES[error]}\n`);
    return { exitStatus: FAILURE };
  };

  // The directories of --relative-to and --relative-base. With -e they must be directories.
  const resolveDirectory = (directory: string) => {
    const resolved = resolve(directory);
    if (!resolved.ok || mode !== "existing") {
      return resolved;
    }
    const found = statPath(world, session, directory);
    return found.ok && found.node.kind !== "directory"
      ? { ok: false as const, error: "ENOTDIR" as const }
      : resolved;
  };
  const baseOption = last("relative-base");
  const toOption = last("relative-to") ?? baseOption;
  let relativeTo: string | undefined;
  let relativeBase: string | undefined;
  if (toOption !== undefined) {
    const to = resolveDirectory(toOption);
    if (!to.ok) {
      return fail(toOption, to.error);
    }
    relativeTo = to.path;
    if (baseOption !== undefined) {
      const base = resolveDirectory(baseOption);
      if (!base.ok) {
        return fail(baseOption, base.error);
      }
      relativeBase = base.path;
      // --relative-to counts only below --relative-base.
      if (!isAtOrBelow(relativeTo, relativeBase)) {
        relativeTo = undefined;
      }
    }
  }

  let exitStatus = 0;
  for (const operand of operands) {
    const resolved = resolve(operand);
    if (!resolved.ok) {
      exitStatus = FAILURE;
      if (!has("quiet")) {
        fail(operand, resolved.error);
      }
      continue;
    }
    const absolute =
      relativeTo === undefined ||
      (relativeBase !== undefined && !isAtOrBelow(resolved.path, relativeBase));
    stdout((absolute ? resolved.path : relativePath(resolved.path, relativeTo ?? "/")) + end);
  }
  return { exitStatus };
}

/** The mode of the last of `-E`, `-e` and `-m`. */
function canonicalizeMode(ids: readonly RealpathOption[]): CanonicalizeMode {
  const last = ids.findLast((id) => id.startsWith("canonicalize"));
  if (last === "canonicalize-existing") {
    return "existing";
  }
  return last === "canonicalize-missing" ? "missing" : "but-last";
}

/** Whether the canonical `path` is `directory` or below it. */
function isAtOrBelow(path: string, directory: string): boolean {
  return directory === "/" || path === directory || path.startsWith(`${directory}/`);
}

/** The way from the canonical directory `from` to the canonical `path`, such as `../b`. */
export function relativePath(path: string, from: string): string {
  const target = splitPath(path).components;
  const start = splitPath(from).components;
  let common = 0;
  while (common < start.length && start[common] === target[common]) {
    common++;
  }
  const steps = [...start.slice(common).map(() => ".."), ...target.slice(common)];
  return steps.length === 0 ? "." : steps.join("/");
}

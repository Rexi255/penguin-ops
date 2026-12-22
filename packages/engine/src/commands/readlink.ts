// The coreutils command `readlink` 9.7. Without options it writes the target of a symbolic link and
// fails silently for every other file. With `-f`, `-e` or `-m` it writes canonical paths like `realpath`, but also fails silently.

import { defineCommand } from "../command-registry";
import type { LookupError } from "../lookup";
import { tryHelpMessage } from "../options";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { lstatPath, quotef } from "./file-details";
import { canonicalize, type CanonicalizeMode } from "./realpath-canonicalize";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
const FAILURE = 1;

type ReadlinkOption =
  CanonicalizeMode | "no-newline" | "quiet" | "silent" | "verbose" | "zero" | "help" | "version";

export const readlink = defineCommand<ReadlinkOption>({
  name: "readlink",
  options: [
    { id: "but-last", short: "f", long: "canonicalize", argument: "none" },
    { id: "existing", short: "e", long: "canonicalize-existing", argument: "none" },
    { id: "missing", short: "m", long: "canonicalize-missing", argument: "none" },
    { id: "no-newline", short: "n", long: "no-newline", argument: "none" },
    { id: "quiet", short: "q", long: "quiet", argument: "none" },
    { id: "silent", short: "s", long: "silent", argument: "none" },
    { id: "verbose", short: "v", long: "verbose", argument: "none" },
    { id: "zero", short: "z", long: "zero", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: [
    "but-last",
    "existing",
    "missing",
    "no-newline",
    "quiet",
    "silent",
    "verbose",
    "zero",
  ],
  usageErrorStatus: FAILURE,
  run: ({ world, session, name, options, operands, stdout, stderr }) => {
    if (operands.length === 0) {
      stderr(`${name}: missing operand\n${tryHelpMessage(name)}`);
      return { exitStatus: FAILURE };
    }
    let mode: CanonicalizeMode | undefined;
    let verbose = false;
    let end = "\n";
    let noNewline = false;
    for (const { id } of options) {
      switch (id) {
        case "but-last":
        case "existing":
        case "missing":
          mode = id;
          break;
        case "no-newline":
          noNewline = true;
          break;
        case "quiet":
        case "silent":
          verbose = false;
          break;
        case "verbose":
          verbose = true;
          break;
        case "zero":
          end = "\0";
          break;
        case "help":
        case "version":
          break;
      }
    }
    if (noNewline) {
      if (operands.length > 1) {
        stderr(`${name}: ignoring --no-newline with multiple arguments\n`);
      } else {
        end = "";
      }
    }
    let exitStatus = 0;
    for (const operand of operands) {
      let reason: string;
      if (mode === undefined) {
        const found = lstatPath(world, session, operand);
        if (found.ok && found.node.kind === "symlink") {
          stdout(found.node.target + end);
          continue;
        }
        // readlink(2) gives EINVAL for a file that is no symbolic link.
        reason = found.ok ? "Invalid argument" : message(found.error);
      } else {
        const resolved = canonicalize(world, session, operand, mode);
        if (resolved.ok) {
          stdout(resolved.path + end);
          continue;
        }
        reason = message(resolved.error);
      }
      exitStatus = FAILURE;
      if (verbose) {
        stderr(`${name}: ${quotef(operand)}: ${reason}\n`);
      }
    }
    return { exitStatus };
  },
});

function message(error: LookupError): string {
  return LOOKUP_ERROR_MESSAGES[error];
}

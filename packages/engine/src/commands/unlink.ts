// The coreutils command `unlink` 9.7: removes one file with unlink(2), without options and without
// questions, also if the file is write-protected.

import { defineCommand } from "../command-registry";
import { removeEntry, type RemoveError } from "../fs-remove";
import { tryHelpMessage } from "../options";
import { localeQuote, shellQuoteAlways } from "../quote";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
const FAILURE = 1;

/** The messages of the errors of unlink(2), as `strerror(3)` writes them. */
export const REMOVE_ERROR_MESSAGES: Readonly<Record<RemoveError, string>> = {
  ...LOOKUP_ERROR_MESSAGES,
  EISDIR: "Is a directory",
  ENOTEMPTY: "Directory not empty",
  EPERM: "Operation not permitted",
  EBUSY: "Device or resource busy",
  EINVAL: "Invalid argument",
};

export const unlink = defineCommand({
  name: "unlink",
  options: [
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: [],
  usageErrorStatus: FAILURE,
  run: ({ name, world, session, clock, operands, stderr }) => {
    const [file, extra] = operands;
    if (file === undefined || extra !== undefined) {
      const problem =
        extra === undefined ? "missing operand" : `extra operand ${localeQuote(extra)}`;
      stderr(`${name}: ${problem}\n${tryHelpMessage(name)}`);
      return { exitStatus: FAILURE };
    }
    const removed = removeEntry(world, session, file, "file", clock);
    if (!removed.ok) {
      const reason = REMOVE_ERROR_MESSAGES[removed.error];
      stderr(`${name}: cannot unlink ${shellQuoteAlways(file)}: ${reason}\n`);
      return { exitStatus: FAILURE };
    }
    return { exitStatus: 0, world: removed.world };
  },
});

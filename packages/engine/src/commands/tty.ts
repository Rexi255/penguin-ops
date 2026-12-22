// The coreutils command `tty` 9.7: the name of the terminal that is the standard input.

import { defineCommand } from "../command-registry";
import { findProcess, sessionSystem } from "../host-system";
import { rejectOperands } from "./uname";

/** The exit status if standard input is not a terminal. */
const NOT_A_TERMINAL = 1;

/** The exit status after a usage error, `TTY_FAILURE`. */
const USAGE_ERROR = 2;

export const tty = defineCommand({
  name: "tty",
  options: [
    { id: "silent", short: "s", long: "silent", argument: "none" },
    { id: "silent", long: "quiet", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["silent"],
  usageErrorStatus: USAGE_ERROR,
  run: (invocation) => {
    const { world, session, clock, stdin, options, stdout } = invocation;
    const rejected = rejectOperands(invocation, 0, USAGE_ERROR);
    if (rejected !== undefined) {
      return rejected;
    }
    const isTerminal = stdin.kind === "terminal";
    if (options.length === 0) {
      const system = sessionSystem(world, session, clock.now());
      const name = findProcess(system, system.shellPid)?.tty ?? "pts/0";
      stdout(isTerminal ? `/dev/${name}\n` : "not a tty\n");
    }
    return { exitStatus: isTerminal ? 0 : NOT_A_TERMINAL };
  },
});

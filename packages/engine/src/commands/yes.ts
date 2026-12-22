// The coreutils command `yes` 9.7, which writes a line until it is stopped. The game runs the
// commands of a pipeline one after the other, so nobody can stop it: in a pipe it writes what the
// pipe's buffer holds, 64 KiB, which is plenty for `yes | head`. On the terminal and into a file
// it would never end, so it stops with a game notice.

import { defineCommand } from "../command-registry";
import { encodeUtf8 } from "../utf8";

/** The size of a pipe's buffer on Linux in bytes. */
const PIPE_SIZE = 65_536;

export const yes = defineCommand({
  name: "yes",
  options: [
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: [],
  usageErrorStatus: 1,
  run: ({ operands, terminal, stdoutFile, stdout }) => {
    if (terminal !== undefined || stdoutFile !== undefined) {
      return { stop: { key: "large-output-not-simulated" } };
    }
    const line = `${operands.length === 0 ? "y" : operands.join(" ")}\n`;
    const count = Math.max(1, Math.floor(PIPE_SIZE / encodeUtf8(line).length));
    stdout(line.repeat(count));
    return { exitStatus: 0 };
  },
});

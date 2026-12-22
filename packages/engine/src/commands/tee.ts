// The coreutils command `tee` 9.7, following `src/tee.c`: copies standard input to standard output
// and to every file operand, whose old content it replaces, or keeps with `-a`. A file that
// cannot be opened gives a message; the others still get the text. `-i` and `-p` concern signals
// and broken pipes, which the game does not have, so they are not simulated.

import { defineCommand } from "../command-registry";
import { writeFile } from "../fs-write";
import { shellQuote } from "../quote";
import { TERMINAL_INPUT } from "./head-tail";
import {
  complain,
  FAILURE,
  hasOption,
  HELP_AND_VERSION,
  IS_A_DIRECTORY,
  WRITE_ERROR_MESSAGES,
} from "./text-input";

export const tee = defineCommand({
  name: "tee",
  options: [
    { id: "append", short: "a", long: "append", argument: "none" },
    { id: "ignore-interrupts", short: "i", long: "ignore-interrupts", argument: "none" },
    { id: "output-error", long: "output-error", argument: "optional" },
    { id: "output-error", short: "p", argument: "none" },
    ...HELP_AND_VERSION,
  ],
  simulated: ["append"],
  usageErrorStatus: FAILURE,
  run: (invocation) => {
    const { session, stdin, clock, operands } = invocation;
    if (stdin.kind === "terminal") {
      return TERMINAL_INPUT;
    }
    const text = stdin.kind === "text" ? stdin.text : "";
    const append = hasOption(invocation, "append");
    let { world } = invocation;
    let failed = false;
    const opened: string[] = [];
    for (const path of operands) {
      const mode = append ? "append" : "truncate";
      const result = writeFile(world, session, { path, text: "", mode }, clock);
      if (result.ok) {
        world = result.world;
        opened.push(path);
      } else {
        complain(invocation, `${shellQuote(path)}: ${WRITE_ERROR_MESSAGES[result.error]}`);
        failed = true;
      }
    }
    if (stdin.kind === "directory") {
      complain(invocation, `read error: ${IS_A_DIRECTORY}`);
      return { exitStatus: FAILURE, world };
    }
    invocation.stdout(text);
    for (const path of opened) {
      const result = writeFile(world, session, { path, text, mode: "append" }, clock);
      world = result.ok ? result.world : world;
    }
    return { exitStatus: failed ? FAILURE : 0, world };
  },
});

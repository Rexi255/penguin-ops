// The bash builtin `command`, following bash 5.2's `command.def`: runs a command, or says with
// `-v` and `-V` what a name means. The command runs in the shell itself, so `command cd /tmp`
// changes the working directory.

import { builtinError, defineBuiltin } from "../builtins";
import { meaningsOf } from "./type";

/** The exit status of a command that does not exist. */
const NOT_FOUND = 127;

export const command = defineBuiltin({
  name: "command",
  options: ["p", "v", "V"],
  simulated: ["p", "v", "V"],
  usage: "command [-pVv] command [arg ...]",
  run: (context) => {
    const { name, world, session, stdin, options, operands, stdout, stderr } = context;
    const [program, ...args] = operands;
    const verbose = options.findLast((letter) => letter !== "p");
    if (program === undefined) {
      return { exitStatus: 0 };
    }
    if (verbose !== undefined) {
      let found = false;
      for (const operand of operands) {
        const [meaning] = meaningsOf(context, operand);
        found ||= meaning !== undefined;
        if (verbose === "V") {
          if (meaning === undefined) {
            stderr(builtinError(name, `${operand}: not found`));
          } else {
            stdout(`${operand} is ${meaning.description}\n`);
          }
        } else if (meaning !== undefined) {
          stdout(`${meaning.kind === "file" ? meaning.description : operand}\n`);
        }
      }
      return { exitStatus: found ? 0 : 1 };
    }
    const child = context.runCommand(
      { name: program, args, world, session, stdin },
      { inShell: true },
    );
    switch (child.kind) {
      case "exit":
        return { exitStatus: child.exitStatus, world: child.world, session: child.session };
      case "not-found":
        stderr(`bash: ${program}: command not found\n`);
        return { exitStatus: NOT_FOUND };
      case "stop":
        return child.stop;
    }
  },
});

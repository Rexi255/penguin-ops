// `egrep` and `fgrep` of grep 3.11: old names for `grep -E` and `grep -F`. Both are small shell
// scripts that warn on standard error and then run `grep` with the option in front.

import type { RegisteredCommand } from "../command-registry";
import type { CommandContext, CommandResult } from "../interpreter";

/** The exit status of a shell that cannot find a command. */
const NOT_FOUND = 127;

function runGrep(context: CommandContext, option: "-E" | "-F"): CommandResult {
  const { name, args, world, session, stdin, stderr } = context;
  stderr(`${name}: warning: ${name} is obsolescent; using grep ${option}\n`);
  const child = context.runCommand({
    name: "grep",
    args: [option, ...args],
    world,
    session,
    stdin,
  });
  switch (child.kind) {
    case "exit":
      return { exitStatus: child.exitStatus, world: child.world };
    case "stop":
      return child.stop;
    case "not-found":
      stderr(`/usr/bin/${name}: 3: exec: grep: not found\n`);
      return { exitStatus: NOT_FOUND };
  }
}

export const egrep: RegisteredCommand = {
  name: "egrep",
  run: (context) => runGrep(context, "-E"),
};

export const fgrep: RegisteredCommand = {
  name: "fgrep",
  run: (context) => runGrep(context, "-F"),
};

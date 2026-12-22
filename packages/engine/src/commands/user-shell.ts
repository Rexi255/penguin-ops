// How `su` and `sudo` run the shell of another user (ADR 0188): with arguments like any program,
// and without them as a new interactive shell in the terminal, which `exit` leaves again.

import type { CommandContext, CommandResult } from "../interpreter";
import type { Session } from "../session";
import type { World } from "../world";

const NOT_FOUND = 127;

/** The program at the end of a path. */
function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Programs that stand in the place of a shell and end at once. */
const NO_SHELLS: ReadonlySet<string> = new Set(["nologin", "false", "true"]);

/** Runs the program `shell` as `session`; `isLogin` marks a new interactive shell like `su -`. */
export function runUserShell(
  context: CommandContext,
  shell: string,
  args: readonly string[],
  child: { readonly world: World; readonly session: Session; readonly isLogin: boolean },
): CommandResult {
  const { name, stdin, stderr, session } = context;
  const { world, isLogin } = child;
  const program = baseName(shell);
  if (args.length === 0 && stdin.kind === "terminal" && !NO_SHELLS.has(program)) {
    if (!context.shell.canStartShell || program !== "bash") {
      return { stop: { key: "shell-not-simulated", shell }, world };
    }
  }
  const result = context.runCommand(
    { name: shell, args, world, session: child.session, stdin },
    { startsShell: true },
  );
  switch (result.kind) {
    case "not-found":
      stderr(`${name}: failed to execute ${shell}: No such file or directory\n`);
      return { exitStatus: NOT_FOUND, world };
    case "stop":
      return result.stop;
    case "exit": {
      const { exitStatus } = result;
      const started = result.session;
      return started.parent === undefined
        ? { exitStatus, world: result.world }
        : {
            exitStatus,
            world: result.world,
            session: { ...started, parent: session, ...(isLogin ? { isLogin } : {}) },
          };
    }
  }
}

/** `nologin`, the shell of accounts that nobody may log in to. */
export const nologin = {
  name: "nologin",
  run: ({ stdout }: CommandContext): CommandResult => {
    stdout("This account is currently not available.\n");
    return { exitStatus: 1 };
  },
};

// The bash builtins that run other commands in the shell itself (ADR 0187), following bash 5.2's
// `eval.def`, `source.def` and `builtin.def`: `eval` runs its arguments as an input, `source` (or
// `.`) the lines of a file, and `builtin` a builtin, even if a function has its name.

import { BUILTIN_USAGE_STATUS, builtinError, defineBuiltin } from "../builtins";
import type { RegisteredCommand } from "../command-registry";
import { openForReading } from "../fs-read";
import type { Session } from "../session";
import { isBuiltin } from "./command-names";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";

export const evalCommand = defineBuiltin({
  name: "eval",
  options: [],
  simulated: [],
  usage: "eval [arg ...]",
  run: ({ world, session, operands, shell }) => {
    const text = operands.join(" ");
    if (text.trim() === "") {
      return { exitStatus: 0 };
    }
    const after = shell.runText(text, { world, session });
    return { ...after, exitStatus: after.session.exitStatus };
  },
});

function defineSource(name: string): RegisteredCommand {
  return defineBuiltin({
    name,
    options: ["p"],
    withArgument: ["p"],
    simulated: [],
    usage: `${name} filename [arguments]`,
    run: ({ world, session, operands, shell, stderr }) => {
      const [file, ...args] = operands;
      if (file === undefined) {
        const usage = `${name}: usage: ${name} filename [arguments]\n`;
        stderr(builtinError(name, "filename argument required") + usage);
        return { exitStatus: BUILTIN_USAGE_STATUS };
      }
      const inPath = file.includes("/")
        ? undefined
        : findInPath(
            file,
            (path) => {
              const read = openForReading(world, session, path);
              return read.ok && read.opened.kind === "file";
            },
            session,
          );
      const read = openForReading(world, session, inPath ?? file);
      if (!read.ok) {
        stderr(`bash: ${file}: ${LOOKUP_ERROR_MESSAGES[read.error]}\n`);
        return { exitStatus: 1 };
      }
      if (read.opened.kind === "directory") {
        stderr(builtinError(name, `${file}: is a directory`));
        return { exitStatus: 1 };
      }
      const { content } = read.opened;
      const start = args.length === 0 ? session : { ...session, positional: args };
      const after = shell.runText(content, { world, session: start }, file);
      const { exitStatus } = after.session;
      const changed =
        args.length === 0 ? after.session : { ...after.session, positional: session.positional };
      return { world: after.world, session: changed, exitStatus };
    },
  });
}

/** The first directory of `PATH` with a file that `fits`, as a path. */
export function findInPath(
  name: string,
  fits: (path: string) => boolean,
  session: Session,
): string | undefined {
  return (session.variables.get("PATH") ?? "")
    .split(":")
    .map((directory) => `${directory === "" ? "." : directory}/${name}`)
    .find(fits);
}

export const source = defineSource("source");

export const dot = defineSource(".");

export const builtin = defineBuiltin({
  name: "builtin",
  options: [],
  simulated: [],
  usage: "builtin [shell-builtin [arg ...]]",
  run: (context) => {
    const { name, world, session, stdin, operands, stderr } = context;
    const [program, ...args] = operands;
    if (program === undefined) {
      return { exitStatus: 0 };
    }
    if (!isBuiltin(context, program)) {
      stderr(builtinError(name, `${program}: not a shell builtin`));
      return { exitStatus: 1 };
    }
    const child = context.runCommand(
      { name: program, args, world, session, stdin },
      { inShell: true },
    );
    switch (child.kind) {
      case "exit":
        return { exitStatus: child.exitStatus, world: child.world, session: child.session };
      case "stop":
        return child.stop;
      case "not-found":
        throw new Error(`the builtin "${program}" is not registered`);
    }
  },
});

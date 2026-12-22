// The bash builtins `dirs`, `pushd` and `popd`, following bash 5.2's `pushd.def`. The directory
// stack is the working directory followed by the directories that `pushd` saved. Changing the
// directory works like `cd`, through the builtin itself.

import { legalNumber } from "../bash-number";
import { BUILTIN_USAGE_STATUS, builtinError } from "../builtins";
import type { RegisteredCommand } from "../command-registry";
import type { CommandContext, CommandResult } from "../interpreter";
import type { Session } from "../session";
import { cd } from "./cd";

const FAILURE = 1;

const USAGE = {
  dirs: "dirs [-clpv] [+N] [-N]",
  pushd: "pushd [-n] [+N | -N | dir]",
  popd: "popd [-n] [+N | -N]",
} as const;

/** Ends a builtin with a message, and with its usage line for errors in the arguments. */
class StackError extends Error {
  constructor(
    message: string,
    readonly withUsage = false,
  ) {
    super(message);
  }
}

function stackOf(session: Session): readonly string[] {
  return [session.cwd, ...(session.directoryStack ?? [])];
}

/** A directory with the home directory written as `~`, like bash's `polite_directory_format`. */
function politeName(session: Session, directory: string): string {
  const home = session.variables.get("HOME") ?? "";
  const isBelow = directory === home || directory.startsWith(`${home}/`);
  return home.length > 1 && isBelow ? `~${directory.slice(home.length)}` : directory;
}

/** The index in a stack of `length` directories that `+N` or `-N` names. */
function stackIndex(argument: string, length: number): number {
  const number = legalNumber(argument.slice(1));
  if (number === undefined) {
    throw new StackError(`${argument}: invalid number`, true);
  }
  const index = argument.startsWith("+") ? Number(number) : length - 1 - Number(number);
  if (index < 0 || index >= length) {
    throw new StackError(
      length === 1
        ? "directory stack empty"
        : `${argument.slice(1)}: directory stack index out of range`,
    );
  }
  return index;
}

/** Whether `argument` has the form of `+N` or `-N`, also with something else than a number. */
function isIndex(argument: string): boolean {
  return argument.length > 1 && /^[-+]/u.test(argument);
}

function define(
  name: keyof typeof USAGE,
  run: (context: CommandContext) => CommandResult,
): RegisteredCommand {
  return {
    name,
    run: (context) => {
      if (context.args.includes("--help")) {
        return { stop: { key: "option-not-simulated", option: "--help" } };
      }
      try {
        return run(context);
      } catch (failure) {
        if (!(failure instanceof StackError)) {
          throw failure;
        }
        const usage = failure.withUsage ? `${name}: usage: ${USAGE[name]}\n` : "";
        context.stderr(builtinError(name, failure.message) + usage);
        return { exitStatus: failure.withUsage ? BUILTIN_USAGE_STATUS : FAILURE };
      }
    },
  };
}

/** The result with `stack` as the directory stack, which is written unless `cd` failed. */
function withStack(
  context: CommandContext,
  stack: readonly string[],
  changesDirectory: boolean,
): CommandResult {
  const [target = "/", ...saved] = stack;
  let session = context.session;
  if (changesDirectory) {
    const changed = cd.run({ ...context, args: ["--", target], stdout: () => undefined });
    if (!("exitStatus" in changed) || changed.exitStatus !== 0) {
      return changed;
    }
    session = changed.session ?? session;
  }
  session = { ...session, directoryStack: saved };
  const names = stackOf(session).map((directory) => politeName(session, directory));
  context.stdout(`${names.join(" ")}\n`);
  return { exitStatus: 0, session };
}

export const dirs = define("dirs", ({ session, args, stdout }) => {
  const letters = new Set<string>();
  let index: string | undefined;
  for (const argument of args) {
    if (argument === "--") {
      break;
    }
    if (/^-[clpv]$/u.test(argument)) {
      letters.add(argument.slice(1));
    } else if (isIndex(argument)) {
      index = argument;
    } else {
      throw new StackError(`${argument}: invalid option`, true);
    }
  }
  if (letters.has("c")) {
    return { exitStatus: 0, session: { ...session, directoryStack: [] } };
  }
  const stack = stackOf(session);
  const names = stack.map((directory) =>
    letters.has("l") ? directory : politeName(session, directory),
  );
  const position = index === undefined ? undefined : stackIndex(index, stack.length);
  const numbered = letters.has("v");
  const lines = names
    .map((directory, number) => (numbered ? `${String(number).padStart(2)}  ` : "") + directory)
    .filter((_, number) => position === undefined || number === position);
  stdout(`${lines.join(numbered || letters.has("p") ? "\n" : " ")}\n`);
  return { exitStatus: 0 };
});

/** The arguments without `-n`, which keeps the working directory. */
function withoutNoChange(args: readonly string[]): {
  readonly words: readonly string[];
  readonly changes: boolean;
} {
  const words = args[0] === "-n" ? args.slice(1) : args;
  return {
    words: words[0] === "--" ? words.slice(1) : words,
    changes: args[0] !== "-n",
  };
}

export const pushd = define("pushd", (context) => {
  const { words, changes } = withoutNoChange(context.args);
  const [argument, ...more] = words;
  const stack = stackOf(context.session);
  const [current = "/", next, ...rest] = stack;
  if (more.length > 0) {
    throw new StackError("too many arguments");
  }
  if (argument === undefined) {
    if (next === undefined) {
      throw new StackError("no other directory");
    }
    return withStack(context, [next, current, ...rest], changes);
  }
  if (isIndex(argument)) {
    const index = stackIndex(argument, stack.length);
    return withStack(context, [...stack.slice(index), ...stack.slice(0, index)], changes);
  }
  if (!changes) {
    return withStack(context, [current, argument, ...stack.slice(1)], false);
  }
  const target = argument === "-" ? context.session.variables.get("OLDPWD") : argument;
  if (target === undefined) {
    throw new StackError("OLDPWD not set");
  }
  return withStack(context, [target, ...stack], true);
});

export const popd = define("popd", (context) => {
  const { words, changes } = withoutNoChange(context.args);
  const [argument = "+0"] = words;
  if (!isIndex(argument)) {
    throw new StackError(`${argument}: invalid argument`, true);
  }
  const stack = stackOf(context.session);
  const index = stackIndex(argument, stack.length);
  if (stack.length === 1) {
    throw new StackError("directory stack empty");
  }
  if (index === 0 && !changes) {
    // Without changing the directory, the newest saved directory goes.
    return withStack(context, [context.session.cwd, ...stack.slice(2)], false);
  }
  return withStack(
    context,
    stack.filter((_, position) => position !== index),
    index === 0,
  );
});

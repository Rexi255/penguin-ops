// The bash builtins that leave the commands around them (ADR 0187), following bash 5.2's
// `break.def`, `return.def` and `exit.def`: `break` and `continue` for loops, `return` for
// functions and files that `source` runs, `exit` and `logout` for the shell.

import { BUILTIN_USAGE_STATUS, builtinError } from "../builtins";
import { legalNumber } from "../bash-number";
import type { RegisteredCommand } from "../command-registry";
import type { CommandContext, CommandResult } from "../interpreter";

/** The number in the first argument, the default without one, or the result after an error. */
function numberArgument(
  { name, args, stderr }: CommandContext,
  otherwise: number,
): { readonly value: number } | { readonly failed: "number" | "count" } {
  const operands = args[0] === "--" ? args.slice(1) : args;
  const [first, ...more] = operands;
  if (first === undefined) {
    return { value: otherwise };
  }
  const value = legalNumber(first);
  if (value === undefined) {
    stderr(builtinError(name, `${first}: numeric argument required`));
    return { failed: "number" };
  }
  if (more.length > 0) {
    stderr(builtinError(name, "too many arguments"));
    return { failed: "count" };
  }
  return { value: Number(value) };
}

/** `--help` stops with a notice, as for every builtin. */
function withHelp(
  name: string,
  run: (context: CommandContext) => CommandResult,
): RegisteredCommand {
  return {
    name,
    run: (context) =>
      context.args[0] === "--help"
        ? { stop: { key: "option-not-simulated", option: "--help" } }
        : run(context),
  };
}

function defineLoopJump(kind: "break" | "continue"): RegisteredCommand {
  return withHelp(kind, (context) => {
    const { shell, stderr } = context;
    if (shell.loops === 0) {
      const loops = "only meaningful in a `for', `while', or `until' loop";
      stderr(builtinError(kind, loops));
      return { exitStatus: 0 };
    }
    const count = numberArgument(context, 1);
    if ("failed" in count) {
      return { discard: true };
    }
    if (count.value <= 0) {
      stderr(builtinError(kind, `${String(count.value)}: loop count out of range`));
      return { jump: { kind: "break", count: shell.loops } };
    }
    return { jump: { kind, count: Math.min(count.value, shell.loops) } };
  });
}

export const breakCommand = defineLoopJump("break");

export const continueCommand = defineLoopJump("continue");

/** An exit status has eight bits. */
function toStatus(value: number): number {
  return ((value % 256) + 256) % 256;
}

export const returnCommand = withHelp("return", (context) => {
  const { name, session, shell, stderr } = context;
  const status = numberArgument(context, session.exitStatus);
  if (!shell.canReturn) {
    stderr(builtinError(name, "can only `return' from a function or sourced script"));
    return { exitStatus: BUILTIN_USAGE_STATUS };
  }
  if ("failed" in status) {
    return status.failed === "count"
      ? { discard: true }
      : { jump: { kind: "return", exitStatus: BUILTIN_USAGE_STATUS } };
  }
  return { jump: { kind: "return", exitStatus: toStatus(status.value) } };
});

function exitShell(context: CommandContext): CommandResult {
  const status = numberArgument(context, context.session.exitStatus);
  if ("failed" in status) {
    return status.failed === "count"
      ? { discard: true }
      : { jump: { kind: "exit", exitStatus: BUILTIN_USAGE_STATUS } };
  }
  return { jump: { kind: "exit", exitStatus: toStatus(status.value) } };
}

export const exitCommand = withHelp("exit", exitShell);

export const logout = withHelp("logout", (context) => {
  const { name, session, stderr } = context;
  const isLogin =
    session.shellName === undefined && (session.parent === undefined || session.isLogin === true);
  if (!isLogin) {
    stderr(builtinError(name, "not login shell: use `exit'"));
    return { exitStatus: 1 };
  }
  return exitShell(context);
});

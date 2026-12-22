// What the commands of the package `passwd` share, following shadow 4.17 (ADR 0188): their exit
// statuses, the check of names and IDs, and the lock on the account files, which only root gets.

import type { CommandInvocation, RegisteredCommand } from "../command-registry";
import { hostOf } from "../fs-tree";
import { sessionSystem } from "../host-system";
import { MAX_ID } from "../ids";
import type { CommandContext, CommandExit } from "../interpreter";
import type { User } from "../world";
import { defineUsageCommand, type UsageCommandDefinition } from "./system-options";

/** The exit statuses in the manual pages of the commands. */
export const STATUS = {
  success: 0,
  passwdLocked: 1,
  usage: 2,
  badArgument: 3,
  idInUse: 4,
  notFound: 6,
  inUse: 8,
  nameInUse: 9,
  groupLocked: 10,
} as const;

/**
 * Defines a command of the package `passwd`. Its messages start with the program's name also if it
 * was started by its path, unlike those of getopt.
 */
export function defineAccountCommand<Id extends string>(
  definition: UsageCommandDefinition<Id>,
): RegisteredCommand {
  return defineUsageCommand<Id>({
    ...definition,
    run: (invocation) => definition.run({ ...invocation, name: definition.name }),
  });
}

/** Writes `NAME: MESSAGE` and returns the exit status `status`. */
export function fail(
  { name, stderr }: Pick<CommandContext, "name" | "stderr">,
  message: string,
  status: number,
): CommandExit {
  stderr(`${name}: ${message}\n`);
  return { exitStatus: status };
}

/** The error of a user who may not lock `/etc/FILE`, which only root may change. */
export function lockError(
  context: CommandContext,
  file: "passwd" | "group",
): CommandExit | undefined {
  if (context.session.credentials.uid === 0) {
    return undefined;
  }
  context.stderr(`${context.name}: Permission denied.\n`);
  const status = file === "passwd" ? STATUS.passwdLocked : STATUS.groupLocked;
  return fail(context, `cannot lock /etc/${file}; try again later.`, status);
}

/** Whether shadow accepts `name` for a new user or group. */
export function isValidAccountName(name: string): boolean {
  return /^[a-zA-Z0-9_.][a-zA-Z0-9_.-]{0,31}\$?$/u.test(name) && !/^(?:\d+|\.\.?)$/u.test(name);
}

/** The ID that `text` writes as a decimal number. */
export function parseId(text: string): number | undefined {
  const value = /^\d+$/u.test(text) ? Number(text) : Number.NaN;
  return value <= MAX_ID ? value : undefined;
}

/** The argument of the last option `id`. */
export function lastArgument<Id extends string>(
  { options }: Pick<CommandInvocation<Id>, "options">,
  id: Id,
): string | undefined {
  return options.findLast((option) => option.id === id)?.argument;
}

/** The error if a process of `user` runs: such an account cannot be removed or renamed. */
export function busyError(context: CommandContext, user: User): CommandExit | undefined {
  const { world, session, clock } = context;
  const system = sessionSystem(world, session, clock.now());
  const process = system.processes.find(({ uid }) => uid === user.uid);
  return process === undefined
    ? undefined
    : fail(
        context,
        `user ${user.name} is currently used by process ${String(process.pid)}`,
        STATUS.inUse,
      );
}

/** Checks the groups in a list such as `sudo,users`; writes an error for each unknown one. */
export function readGroupList(
  context: CommandContext,
  list: string,
): readonly string[] | undefined {
  const host = hostOf(context.world, context.session);
  const names: string[] = [];
  let ok = true;
  for (const text of list.split(",").filter((part) => part !== "")) {
    const id = parseId(text);
    const group = host.groups.find(({ name, gid }) => name === text || gid === id);
    if (group === undefined) {
      fail(context, `group '${text}' does not exist`, STATUS.notFound);
      ok = false;
    } else {
      names.push(group.name);
    }
  }
  return ok ? names : undefined;
}

/** The error of a value that cannot stand in a line of `/etc/passwd`. */
export function fieldError(
  context: CommandContext,
  kind: "comment" | "home directory" | "shell",
  value: string | undefined,
): CommandExit | undefined {
  const needsPath = kind !== "comment";
  return value === undefined || (!/[:\n]/u.test(value) && (!needsPath || value.startsWith("/")))
    ? undefined
    : fail(context, `invalid ${kind} '${value}'`, STATUS.badArgument);
}

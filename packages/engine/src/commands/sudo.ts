// The command `sudo` 1.9.16 as Debian 13 sets it up (ADR 0188): members of the group `sudo` may run
// every command as every user. In the game they need no password (`NOPASSWD`), and only a
// sufficient rank brings the player into the group (`packages/gameplay/src/sudo-rank.ts`).

import type { CommandInvocation } from "../command-registry";
import { hostOf } from "../fs-tree";
import { type CommandResult, SHELL_ONLY_BUILTINS } from "../interpreter";
import { environmentOf, ROOT_PATH, type Session, sessionAs } from "../session";
import { findGroup, findUser, findUserByUid, type Host, type User } from "../world";
import { lastArgument, parseId } from "./account-tools";
import { loginSession } from "./su";
import { defineUsageCommand, flag, withValue } from "./system-options";
import { runUserShell } from "./user-shell";

const FAILURE = 1;

/** The group whose members may use `sudo`. */
export const SUDO_GROUP = "sudo";

const USAGE = `usage: sudo -h | -K | -k | -V
usage: sudo -v [-ABkNnS] [-g group] [-h host] [-p prompt] [-u user]
usage: sudo -l [-ABkNnS] [-g group] [-h host] [-p prompt] [-U user]
            [-u user] [command [arg ...]]
usage: sudo [-ABbEHkNnPS] [-r role] [-t type] [-C num] [-D directory]
            [-g group] [-h host] [-p prompt] [-R directory] [-T timeout]
            [-u user] [VAR=value] [-i | -s] [command [arg ...]]
usage: sudo -e [-ABkNnS] [-r role] [-t type] [-C num] [-D directory]
            [-g group] [-h host] [-p prompt] [-R directory] [-T timeout]
            [-u user] file ...
`;

type SudoOption =
  | "askpass"
  | "background"
  | "bell"
  | "chdir"
  | "chroot"
  | "close-from"
  | "command-timeout"
  | "edit"
  | "group"
  | "help"
  | "list"
  | "login"
  | "no-update"
  | "non-interactive"
  | "other-user"
  | "preserve-env"
  | "preserve-groups"
  | "prompt"
  | "remove-timestamp"
  | "reset-timestamp"
  | "set-home"
  | "shell"
  | "stdin"
  | "user"
  | "validate"
  | "version";

export const sudo = defineUsageCommand<SudoOption>({
  name: "sudo",
  order: "require-order",
  options: [
    flag("askpass", "A"),
    flag("background", "b"),
    flag("bell", "B"),
    withValue("close-from", "C"),
    withValue("chdir", "D"),
    flag("preserve-env", "E"),
    flag("edit", "e"),
    withValue("group", "g"),
    flag("set-home", "H"),
    flag("help", "h"),
    flag("login", "i"),
    flag("remove-timestamp", "K"),
    flag("reset-timestamp", "k"),
    flag("list", "l"),
    flag("no-update", "N"),
    flag("non-interactive", "n"),
    flag("preserve-groups", "P"),
    withValue("prompt", "p"),
    withValue("chroot", "R"),
    flag("shell", "s"),
    flag("stdin", "S"),
    withValue("command-timeout", "T"),
    withValue("other-user", "U"),
    withValue("user", "u"),
    flag("validate", "v"),
    flag("version", "V"),
  ],
  simulated: [
    "list",
    "login",
    "no-update",
    "non-interactive",
    "preserve-env",
    "remove-timestamp",
    "reset-timestamp",
    "set-home",
    "shell",
    "user",
    "validate",
  ],
  usageErrorStatus: FAILURE,
  usage: () => USAGE,
  run: (invocation) => {
    const { world, session, name, options, operands, stdout, stderr } = invocation;
    const host = hostOf(world, session);
    const has = (id: SudoOption): boolean => options.some((option) => option.id === id);
    const caller = findUserByUid(host, session.credentials.uid);
    if (caller === undefined) {
      stderr(`${name}: you do not exist in the passwd database\n`);
      return { exitStatus: FAILURE };
    }
    const isAllowed = mayUseSudo(host, caller);
    const refusal = `Sorry, user ${caller.name} may not run sudo on ${host.name}.\n`;
    if (has("list")) {
      if (operands.length > 0) {
        return { stop: { key: "option-not-simulated", option: "-l COMMAND" } };
      }
      stdout(isAllowed ? privileges(host, caller, invocation.terminal?.columns) : refusal);
      return { exitStatus: isAllowed ? 0 : FAILURE };
    }
    if (has("validate")) {
      if (!isAllowed) {
        stderr(refusal);
      }
      return { exitStatus: isAllowed ? 0 : FAILURE };
    }
    const isShell = has("login") || has("shell");
    const assignments = operands.slice(0, commandStart(operands));
    const [command, ...args] = operands.slice(assignments.length);
    if (command === undefined && !isShell) {
      if (has("remove-timestamp") || has("reset-timestamp")) {
        return { exitStatus: 0 };
      }
      stderr(USAGE);
      return { exitStatus: FAILURE };
    }
    const targetName = lastArgument(invocation, "user") ?? "root";
    const uid = targetName.startsWith("#") ? parseId(targetName.slice(1)) : undefined;
    const target =
      findUser(host, targetName) ?? host.users.find((candidate) => candidate.uid === uid);
    if (target === undefined) {
      stderr(`${name}: unknown user ${targetName}\n`);
      return { exitStatus: FAILURE };
    }
    if (!isAllowed) {
      stderr(`${caller.name} is not in the sudoers file.\n`);
      return { exitStatus: FAILURE };
    }
    const words = command === undefined ? [] : [command, ...args];
    if (isShell) {
      return runShell(invocation, caller, target, words, assignments, has("login"));
    }
    const child = targetSession(invocation, caller, target, words, assignments);
    return runProgram(invocation, words, child);
  },
});

/** Whether the sudoers file of Debian lets `user` run every command. */
export function mayUseSudo(host: Host, user: User): boolean {
  const group = findGroup(host, SUDO_GROUP);
  return (
    user.uid === 0 ||
    (group !== undefined && (group.members.includes(user.name) || group.gid === user.gid))
  );
}

/** How many operands before the command set variables, as in `sudo LANG=C ls`. */
function commandStart(operands: readonly string[]): number {
  const index = operands.findIndex((word) => !/^[A-Za-z_][A-Za-z0-9_]*=/u.test(word));
  return index === -1 ? operands.length : index;
}

const INDENT = 4;

/** What `sudo -l` prints for a user who may use it. */
function privileges(host: Host, { name, uid }: User, columns: number | undefined): string {
  const rules = [
    ...(uid === 0 ? ["    (ALL : ALL) ALL\n"] : []),
    ...(findGroup(host, SUDO_GROUP)?.members.includes(name) === true
      ? ["    (ALL : ALL) NOPASSWD: ALL\n"]
      : []),
  ];
  const securePath = `secure_path=${ROOT_PATH.replaceAll(":", "\\:")}`;
  let defaults = "   ";
  let width = defaults.length;
  for (const word of ["env_reset,", "mail_badpass,", `${securePath},`, "use_pty"]) {
    const fits = columns === undefined || width + 1 + word.length < columns;
    defaults += fits ? ` ${word}` : `\n    ${word}`;
    width = fits ? width + 1 + word.length : INDENT + word.length;
  }
  return (
    `Matching Defaults entries for ${name} on ${host.name}:\n` +
    `${defaults}\n\n` +
    `User ${name} may run the following commands on ${host.name}:\n${rules.join("")}`
  );
}

/** The session of a command that `sudo` runs as `target`, with a fresh environment. */
function targetSession(
  { world, session, options }: CommandInvocation<SudoOption>,
  caller: User,
  target: User,
  command: readonly string[],
  assignments: readonly string[],
): Session {
  const before = environmentOf(session);
  const keeps = options.some(({ id }) => id === "preserve-env");
  const environment = new Map(keeps ? before : []);
  const terminal = before.get("TERM");
  if (terminal !== undefined) {
    environment.set("TERM", terminal);
  }
  environment.set("PATH", ROOT_PATH);
  if (!keeps || options.some(({ id }) => id === "set-home")) {
    environment.set("HOME", target.home);
  }
  environment.set("LOGNAME", target.name);
  environment.set("USER", target.name);
  environment.set("SHELL", target.shell);
  environment.set("MAIL", `/var/mail/${target.name}`);
  environment.set("SUDO_COMMAND", command.length === 0 ? target.shell : command.join(" "));
  environment.set("SUDO_USER", caller.name);
  environment.set("SUDO_UID", String(caller.uid));
  environment.set("SUDO_GID", String(caller.gid));
  for (const assignment of assignments) {
    const separator = assignment.indexOf("=");
    environment.set(assignment.slice(0, separator), assignment.slice(separator + 1));
  }
  // `sudo` only adds bits to the umask of the user, never takes them away.
  const child = sessionAs(world, session, target, environment, session.umask | 0o022);
  if (keeps) {
    return child;
  }
  // Unlike a shell, sudo gives its command neither `PWD` nor `_`; the latter stays without a value.
  return { ...child, exported: new Set([...environment.keys(), "_"]) };
}

function runProgram(
  invocation: CommandInvocation<SudoOption>,
  [command = "", ...args]: readonly string[],
  child: Session,
): CommandResult {
  const { world, session, name, stdin, stderr } = invocation;
  const result = invocation.runCommand(
    { name: command, args, world, session: child, stdin },
    { startsShell: true },
  );
  switch (result.kind) {
    case "not-found":
      stderr(`${name}: ${command}: command not found\n`);
      if (SHELL_ONLY_BUILTINS.has(command)) {
        stderr(
          `${name}: "${command}" is a shell built-in command, it cannot be run directly.\n` +
            `${name}: the -s option may be used to run a privileged shell.\n` +
            `${name}: the -D option may be used to run a command in a specific directory.\n`,
        );
      }
      return { exitStatus: FAILURE };
    case "stop":
      return result.stop;
    case "exit": {
      const { exitStatus } = result;
      const started = result.session;
      return started.parent === undefined
        ? { exitStatus, world: result.world }
        : { exitStatus, world: result.world, session: { ...started, parent: session } };
    }
  }
}

/** `sudo -s` and `sudo -i`: a shell, or a command in it. */
function runShell(
  invocation: CommandInvocation<SudoOption>,
  caller: User,
  target: User,
  words: readonly string[],
  assignments: readonly string[],
  isLogin: boolean,
): CommandResult {
  const { world, session } = invocation;
  const shell = isLogin ? target.shell : (session.variables.get("SHELL") ?? caller.shell);
  // Like sudo, protect everything but letters, digits, `_`, `-` and `$` from the shell.
  const text = words.map((word) => word.replace(/[^\w$-]/gu, "\\$&")).join(" ");
  const args = words.length === 0 ? [] : ["-c", text];
  let child = targetSession(invocation, caller, target, [shell, ...args], assignments);
  if (isLogin) {
    const login = loginSession(invocation, target, shell);
    const added = [...child.variables].filter(([name]) => name.startsWith("SUDO_"));
    const exported = new Set([...login.exported, ...added.map(([name]) => name)]);
    child = { ...login, variables: new Map([...login.variables, ...added]), exported };
  }
  return runUserShell(invocation, shell, args, { world, session: child, isLogin });
}

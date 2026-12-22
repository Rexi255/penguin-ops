// The command `su` of util-linux 2.41 (ADR 0188): a shell or, with `-c`, a command as another user,
// after that user's password, which root does not need. `su -` starts a login shell.

import { passwordOf } from "../accounts";
import type { CommandInvocation } from "../command-registry";
import { hostOf } from "../fs-tree";
import { lookup } from "../lookup";
import { createSession, environmentOf, type Session, sessionAs } from "../session";
import { findUser, type User, type World } from "../world";
import { lastArgument } from "./account-tools";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { askLine, isPassword } from "./passwords";
import { UnansweredQuestion, unansweredStop } from "./question";
import { defineUsageCommand, flag, withValue } from "./system-options";
import { runUserShell } from "./user-shell";

const FAILURE = 1;

const USAGE = `
Usage:
 su [options] [-] [<user> [<argument>...]]

Change the effective user ID and group ID to that of <user>.
A mere - implies -l.  If <user> is not given, root is assumed.

Options:
 -m, -p, --preserve-environment      do not reset environment variables
 -w, --whitelist-environment <list>  don't reset specified variables

 -g, --group <group>             specify the primary group
 -G, --supp-group <group>        specify a supplemental group

 -, -l, --login                  make the shell a login shell
 -c, --command <command>         pass a single command to the shell with -c
 --session-command <command>     pass a single command to the shell with -c
                                   and do not create a new session
 -f, --fast                      pass -f to the shell (for csh or tcsh)
 -s, --shell <shell>             run <shell> if /etc/shells allows it
 -P, --pty                       create a new pseudo-terminal
 -T, --no-pty                    do not create a new pseudo-terminal (bad security!)

 -h, --help                      display this help
 -V, --version                   display version

For more details see su(1).
`;

type SuOption =
  | "command"
  | "fast"
  | "group"
  | "help"
  | "login"
  | "no-pty"
  | "preserve-environment"
  | "pty"
  | "session-command"
  | "shell"
  | "supp-group"
  | "version"
  | "whitelist-environment";

export const su = defineUsageCommand<SuOption>({
  name: "su",
  options: [
    withValue("command", "c"),
    flag("fast", "f"),
    withValue("group", "g"),
    withValue("supp-group", "G"),
    flag("help", "h"),
    flag("login", "l"),
    flag("preserve-environment", "m", ""),
    flag("preserve-environment", "p"),
    flag("pty", "P"),
    flag("no-pty", "T"),
    withValue("session-command", undefined),
    withValue("shell", "s"),
    flag("version", "V"),
    withValue("whitelist-environment", "w"),
  ],
  simulated: ["command", "help", "login", "no-pty", "preserve-environment", "shell"],
  usageErrorStatus: FAILURE,
  usage: (name) => `Try '${name} --help' for more information.\n`,
  run: (invocation) => {
    const { world, session, name, options, operands, stdout, stderr } = invocation;
    const has = (id: SuOption): boolean => options.some((option) => option.id === id);
    if (has("help")) {
      stdout(USAGE);
      return { exitStatus: 0 };
    }
    const dash = operands[0] === "-";
    const [userName = "root", ...args] = dash ? operands.slice(1) : operands;
    const user = findUser(hostOf(world, session), userName);
    if (user === undefined) {
      stderr(
        `${name}: user ${userName} does not exist or the user entry does not contain all the required fields\n`,
      );
      return { exitStatus: FAILURE };
    }
    try {
      if (!isAllowed(invocation, user)) {
        stderr(`${name}: Authentication failure\n`);
        return { exitStatus: FAILURE };
      }
    } catch (failure) {
      if (failure instanceof UnansweredQuestion) {
        return unansweredStop(world);
      }
      throw failure;
    }
    const isLogin = dash || has("login");
    const keeps = has("preserve-environment") && !isLogin;
    const shell =
      lastArgument(invocation, "shell") ??
      (keeps ? session.variables.get("SHELL") : undefined) ??
      user.shell;
    const command = lastArgument(invocation, "command");
    const shellArgs = [...(command === undefined ? [] : ["-c", command]), ...args];
    const target = isLogin
      ? loginSession(invocation, user, shell)
      : switchedSession(world, session, user, shell, keeps);
    return runUserShell(invocation, shell, shellArgs, { world, session: target, isLogin });
  },
});

/** Asks for the password of `user`; root and accounts without a password need none. */
function isAllowed(invocation: CommandInvocation<SuOption>, user: User): boolean {
  const field = passwordOf(user);
  if (invocation.session.credentials.uid === 0 || field === "") {
    return true;
  }
  const password = askLine(invocation, "Password: ", true);
  return password !== undefined && isPassword(password, field);
}

/** The session of `su`: the environment stays but for the variables that name the user. */
function switchedSession(
  world: World,
  session: Session,
  user: User,
  shell: string,
  keeps: boolean,
): Session {
  const environment = new Map(environmentOf(session));
  if (!keeps) {
    environment.set("HOME", user.home);
    environment.set("SHELL", shell);
    if (user.uid !== 0) {
      environment.set("USER", user.name);
      environment.set("LOGNAME", user.name);
    }
  }
  return sessionAs(world, session, user, environment);
}

/** The session of `su -`: a new login in the home directory of `user`. */
export function loginSession(
  {
    world,
    session,
    name,
    stderr,
  }: Pick<CommandInvocation, "world" | "session" | "name" | "stderr">,
  user: User,
  shell: string,
): Session {
  const login = createSession(world, session.host, user.name);
  const { root } = hostOf(world, session);
  const home = lookup(root, login.credentials, "/", user.home);
  const environment = new Map(environmentOf(login)).set("SHELL", shell);
  if (!home.ok) {
    const reason = LOOKUP_ERROR_MESSAGES[home.error];
    stderr(`${name}: warning: cannot change directory to ${user.home}: ${reason}\n`);
    environment.set("PWD", session.cwd);
    return { ...login, cwd: session.cwd, variables: new Map([...login.variables, ...environment]) };
  }
  return { ...login, variables: new Map([...login.variables, ...environment]) };
}

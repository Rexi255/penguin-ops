// A login session (ADR 0009, ADR 0041, ADR 0042, ADR 0048): the shell of one user on one host. Like a
// Linux process, a session keeps the user and group IDs it got at login. A group change made
// later (for example with `usermod -aG`) reaches only sessions started after it, as in real
// Linux.

import type { Credentials } from "./credentials";
import { applyHistorySize, EMPTY_HISTORY, type History } from "./history";
import { lookup } from "./lookup";
import { hasPermission } from "./permissions";
import { hostOf } from "./fs-tree";
import type { FunctionDefinition } from "./parser";
import type { ShellSource } from "./shell-source";
import {
  findGroupByGid,
  findHost,
  findUser,
  findUserByUid,
  groupIdsOf,
  type Host,
  type User,
  type World,
} from "./world";

/** The state of one shell. */
export interface Session {
  /** The name of the host the session runs on. */
  readonly host: string;
  readonly credentials: Credentials;
  /**
   * The current working directory as an absolute path, as bash remembers it (ADR 0053): without
   * `.` and `..`, but possibly with a leading `//`, and possibly removed since.
   */
  readonly cwd: string;
  /**
   * The shell variables by name (ADR 0046). A variable that is missing is unset; a variable with
   * the empty string is set but empty.
   */
  readonly variables: ReadonlyMap<string, string>;
  /**
   * The names with bash's export attribute, whose variables the programs the shell starts find in
   * their environment (`environmentOf`). A name may be exported while it is unset, like `OLDPWD`
   * before the first `cd`.
   */
  readonly exported: ReadonlySet<string>;
  /**
   * The names with bash's readonly attribute (ADR 0192), whose variables cannot be changed or unset;
   * missing means none. A name may be readonly while it is unset. `local` marks a variable that is
   * local to a function: a function that this one calls may have its own.
   */
  readonly readonlyNames?: ReadonlyMap<string, ReadonlyScope>;
  /** The exit status of the last command, which `$?` expands to. A new shell starts with 0. */
  readonly exitStatus: number;
  /**
   * The file mode creation mask (ADR 0048): permission bits from 0 to 0o777 that new files and
   * directories do not get. A new file gets the mode `0o666 & ~umask`.
   */
  readonly umask: number;
  /** The history list of the shell (ADR 0057), which `history` shows. */
  readonly history: History;
  /**
   * The directories that `pushd` saved below the working directory, the newest first; missing
   * means none. `dirs` shows the working directory and then these.
   */
  readonly directoryStack?: readonly string[];
  /**
   * The positional parameters `$1`, `$2` and so on of a script or a function (ADR 0187); missing
   * means none, as in a new interactive shell.
   */
  readonly positional?: readonly string[] | undefined;
  /** What `$0` expands to in a script: its name; missing in an interactive shell. */
  readonly shellName?: string;
  /** The functions of the shell by name; missing means none. */
  readonly functions?: ReadonlyMap<string, ShellFunction>;
  /** The aliases of the shell by name with their text; missing means none. */
  readonly aliases?: ReadonlyMap<string, string>;
  /**
   * The earlier values of the variables that `local` made local to the running function; missing
   * outside functions.
   */
  readonly locals?: ReadonlyMap<string, SavedVariable> | undefined;
  /**
   * The shell that waits until this one ends, after `bash` or `su` started a new interactive
   * shell; missing in the login shell of the terminal.
   */
  readonly parent?: Session;
  /** Whether a shell with a `parent` is a login shell, like the one of `su -`. */
  readonly isLogin?: true;
}

/** A function of the shell and the text it was defined in, for its error messages. */
export interface ShellFunction {
  readonly definition: FunctionDefinition;
  readonly source: ShellSource;
}

/** Whether a readonly variable is one of the shell or local to a function. */
export type ReadonlyScope = "global" | "local";

/** The value of a variable and its attributes. */
export interface SavedVariable {
  readonly value: string | undefined;
  readonly isExported: boolean;
  readonly readonlyScope: ReadonlyScope | undefined;
}

/**
 * The variables a login shell exports on Debian 13. `HOSTNAME`, `IFS` and the history variables
 * stay in the shell; bash gives `PWD` and `OLDPWD` the attribute itself.
 */
const LOGIN_EXPORTS: readonly string[] = [
  "SHELL",
  "PWD",
  "LOGNAME",
  "HOME",
  "TERM",
  "USER",
  "PATH",
  "OLDPWD",
];

/** Debian 13's `PATH` from `/etc/profile` for root and for all other users. */
export const ROOT_PATH = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";
const USER_PATH = "/usr/local/bin:/usr/bin:/bin:/usr/local/games:/usr/games";

/**
 * The terminal type of the game's terminal (ADR 0056): an xterm-compatible terminal emulator,
 * as most of them (and SSH clients) report it on Debian 13.
 */
export const TERMINAL_TYPE = "xterm-256color";

/** Bash's default `IFS`: space, tab and line break. */
export const DEFAULT_IFS = " \t\n";

/**
 * The history variables of Debian 13's `/etc/skel/.bashrc`, which every user but root gets. Root's
 * `.bashrc` from `base-files` sets none, so bash's default `HISTSIZE` applies.
 */
const USER_HISTORY_CONTROL = "ignoreboth";
const USER_HISTORY_SIZE = "1000";

/** The `HISTSIZE` bash sets when no startup file did, `HISTSIZE_DEFAULT`. */
const DEFAULT_HISTORY_SIZE = "500";

/** The `UMASK` of Debian 13's `/etc/login.defs`. */
const LOGIN_UMASK = 0o022;

/** The umask of a user with a private group: the group bits copied from the owner bits. */
const PRIVATE_GROUP_UMASK = 0o002;

/**
 * Returns the umask a login gives `user`, like Debian 13's `pam_umask` with the `usergroups`
 * option: a user other than root whose primary group has the user's name gets 0o002, so the
 * members of a shared group can write the files; everybody else gets 0o022.
 */
function loginUmask(host: Host, user: User): number {
  const primaryGroup = findGroupByGid(host, user.gid);
  const hasPrivateGroup = user.uid !== 0 && primaryGroup?.name === user.name;
  return hasPrivateGroup ? PRIVATE_GROUP_UMASK : LOGIN_UMASK;
}

/**
 * Starts a session for the user `userName` on the host `hostName`. Like `login`, it starts in
 * the user's home directory if the user can change into it, and in `/` otherwise (the home is
 * missing, not a directory, or not searchable for the user). Throws an Error if the host or the
 * user does not exist.
 *
 * The shell variables are those that `login`, `/etc/profile` and bash set on Debian 13: `HOME`
 * (the home from the user list, as written there), `USER`, `LOGNAME`, `SHELL`, `PATH`, `PWD`,
 * `HOSTNAME` and `IFS`, and `TERM` from the terminal (`TERMINAL_TYPE`). `OLDPWD` is unset until
 * the first `cd`. The umask comes from `loginUmask`, the exported names are `LOGIN_EXPORTS`.
 *
 * The history (ADR 0057) starts empty, because the history file is not simulated. Users other
 * than root get `HISTCONTROL=ignoreboth` and `HISTSIZE=1000` from Debian's `/etc/skel/.bashrc`;
 * root gets bash's default `HISTSIZE=500` and no `HISTCONTROL`.
 */
export function createSession(world: World, hostName: string, userName: string): Session {
  const host = findHost(world, hostName);
  if (host === undefined) {
    throw new Error(`cannot start a session: no host "${hostName}"`);
  }
  const user = findUser(host, userName);
  if (user === undefined) {
    throw new Error(`cannot start a session: no user "${userName}" on host "${hostName}"`);
  }
  const credentials: Credentials = {
    uid: user.uid,
    gid: user.gid,
    groups: groupIdsOf(host, user),
  };
  const home = lookup(host.root, credentials, "/", user.home);
  const canEnterHome =
    home.ok && home.node.kind === "directory" && hasPermission(home.node, credentials, "execute");
  const cwd = canEnterHome ? home.path : "/";
  const variables = new Map([
    ["HOME", user.home],
    ["HISTSIZE", user.uid === 0 ? DEFAULT_HISTORY_SIZE : USER_HISTORY_SIZE],
    ["HOSTNAME", host.name],
    ["IFS", DEFAULT_IFS],
    ["LOGNAME", user.name],
    ["PATH", user.uid === 0 ? ROOT_PATH : USER_PATH],
    ["PWD", cwd],
    ["SHELL", user.shell],
    ["TERM", TERMINAL_TYPE],
    ["USER", user.name],
  ]);
  if (user.uid !== 0) {
    variables.set("HISTCONTROL", USER_HISTORY_CONTROL);
  }
  return {
    host: host.name,
    credentials,
    cwd,
    variables,
    exported: new Set(LOGIN_EXPORTS),
    exitStatus: 0,
    umask: loginUmask(host, user),
    history: applyHistorySize(EMPTY_HISTORY, variables.get("HISTSIZE")),
  };
}

/**
 * A new interactive shell that `session` starts and waits for, such as `bash`: it finds the
 * exported variables, and `~/.bashrc` sets the history variables again. Aliases, functions and the
 * history of the old shell stay there.
 */
export function childShell(session: Session): Session {
  const { host, credentials, cwd, umask } = session;
  const environment = environmentOf(session);
  return { ...sessionWith({ host, credentials, cwd, umask }, environment), parent: session };
}

/** A new session of a process with the variables `environment` and no shell above it. */
function sessionWith(
  { host, credentials, cwd, umask }: Pick<Session, "host" | "credentials" | "cwd" | "umask">,
  environment: ReadonlyMap<string, string>,
): Session {
  const isRoot = credentials.uid === 0;
  const size = isRoot ? DEFAULT_HISTORY_SIZE : USER_HISTORY_SIZE;
  const variables = new Map([
    ["HISTSIZE", size],
    ["HOSTNAME", host],
    ["IFS", DEFAULT_IFS],
    ...environment,
    ["PWD", cwd],
  ]);
  if (!isRoot) {
    variables.set("HISTCONTROL", USER_HISTORY_CONTROL);
  }
  return {
    host,
    credentials,
    cwd,
    variables,
    exported: new Set([...environment.keys(), "PWD"]),
    exitStatus: 0,
    umask,
    history: applyHistorySize(EMPTY_HISTORY, size),
  };
}

/**
 * The session of a program that runs as `user`, started from `session` (ADR 0188), such as by `su`
 * or `sudo`: it has the user's IDs and today's groups, and keeps the working directory.
 */
export function sessionAs(
  world: World,
  session: Session,
  user: User,
  environment: ReadonlyMap<string, string>,
  umask?: number,
): Session {
  const host = hostOf(world, session);
  const credentials = { uid: user.uid, gid: user.gid, groups: groupIdsOf(host, user) };
  const process = {
    host: host.name,
    credentials,
    cwd: session.cwd,
    umask: umask ?? loginUmask(host, user),
  };
  return sessionWith(process, environment);
}

/**
 * Sets the shell variable `name` to `value`, or unsets it if `value` is `undefined`, which also
 * takes its export attribute. Like bash's special variables, a new `HISTSIZE` applies to the
 * history at once (`applyHistorySize`). It does not look at the readonly attribute: commands use
 * `assignVariable`.
 */
export function setVariable(session: Session, name: string, value: string | undefined): Session {
  const variables = new Map(session.variables);
  if (value === undefined) {
    variables.delete(name);
  } else {
    variables.set(name, value);
  }
  const history = name === "HISTSIZE" ? applyHistorySize(session.history, value) : session.history;
  const changed = { ...session, variables, history };
  return value === undefined ? setExported(changed, name, false) : changed;
}

/** `setVariable` for a command: `undefined` if the variable is readonly. */
export function assignVariable(
  session: Session,
  name: string,
  value: string | undefined,
): Session | undefined {
  return session.readonlyNames?.has(name) === true ? undefined : setVariable(session, name, value);
}

/** Bash's message for a change of the readonly variable `name`, without the shell's name. */
export function readonlyMessage(name: string): string {
  return `${name}: readonly variable`;
}

/** Gives the shell variable `name` the readonly attribute, or takes it away without a `scope`. */
function setReadonlyScope(
  session: Session,
  name: string,
  scope: ReadonlyScope | undefined,
): Session {
  if (session.readonlyNames?.get(name) === scope) {
    return session;
  }
  const readonlyNames = new Map(session.readonlyNames);
  if (scope === undefined) {
    readonlyNames.delete(name);
  } else {
    readonlyNames.set(name, scope);
  }
  return { ...session, readonlyNames };
}

/** Makes the shell variable `name` readonly; nothing takes this attribute away again. */
export function makeReadonly(session: Session, name: string): Session {
  return setReadonlyScope(session, name, session.locals?.has(name) === true ? "local" : "global");
}

/**
 * Makes the variable `name` local to the running function: it is unset until it gets a value.
 * Returns `undefined` if it is a readonly variable of the shell, which bash protects.
 */
export function makeLocal(session: Session, name: string): Session | undefined {
  if (session.locals === undefined || session.locals.has(name)) {
    return session;
  }
  const readonlyScope = session.readonlyNames?.get(name);
  if (readonlyScope === "global") {
    return undefined;
  }
  const locals = new Map(session.locals);
  locals.set(name, {
    value: session.variables.get(name),
    isExported: session.exported.has(name),
    readonlyScope,
  });
  const unset = setVariable(session, name, undefined);
  return { ...setReadonlyScope(unset, name, undefined), locals };
}

/** Gives the variables that `makeLocal` saved back their values and attributes. */
export function restoreLocals(session: Session): Session {
  let current = session;
  for (const [name, { value, isExported, readonlyScope }] of session.locals ?? []) {
    current = setExported(setVariable(current, name, value), name, isExported);
    current = setReadonlyScope(current, name, readonlyScope);
  }
  return current;
}

/** Gives the shell variable `name` the export attribute or takes it away. */
export function setExported(session: Session, name: string, isExported: boolean): Session {
  if (session.exported.has(name) === isExported) {
    return session;
  }
  const exported = new Set(session.exported);
  if (isExported) {
    exported.add(name);
  } else {
    exported.delete(name);
  }
  return { ...session, exported };
}

/**
 * The environment of a program the shell `session` starts: the exported variables that are set,
 * in the order in which they were exported.
 */
export function environmentOf(session: Session): ReadonlyMap<string, string> {
  const environment = new Map<string, string>();
  for (const name of session.exported) {
    const value = session.variables.get(name);
    if (value !== undefined) {
      environment.set(name, value);
    }
  }
  return environment;
}

/** What bash shows for `\u` when the session's user ID has no user, for example after `userdel`. */
const NO_NAME = "I have no name!";

/**
 * Returns the `user@host` part of the prompt (bash's `\u@\h`). Throws an Error if the session's
 * host is not part of `world`.
 */
export function userAtHost(world: World, session: Session): string {
  const host = hostOf(world, session);
  const user = findUserByUid(host, session.credentials.uid);
  return `${user?.name ?? NO_NAME}@${host.name}`;
}

// The command `usermod` of shadow 4.17 (ADR 0188): changes the groups, the shell, the home, the name
// and the lock of an account. Sessions that run keep the groups they got at login.

import { changeAccounts, LOCKED_PASSWORD, passwordOf, withMembership, withUser } from "../accounts";
import type { CommandInvocation } from "../command-registry";
import { hostOf } from "../fs-tree";
import { toUid } from "../ids";
import type { CommandExit } from "../interpreter";
import { findGroup, findUser, type User, type World } from "../world";
import {
  defineAccountCommand,
  busyError,
  fail,
  fieldError,
  isValidAccountName,
  lastArgument,
  lockError,
  parseId,
  readGroupList,
  STATUS,
} from "./account-tools";
import { pathExists } from "./home-directory";
import { flag, withValue } from "./system-options";
import { isShellProgram } from "./useradd";

const USAGE = `Usage: usermod [options] LOGIN

Options:
  -a, --append                  append the user to the supplemental GROUPS
                                mentioned by the -G option without removing
                                the user from other groups
  -b, --badname                 allow bad names
  -c, --comment COMMENT         new value of the GECOS field
  -d, --home HOME_DIR           new home directory for the user account
  -e, --expiredate EXPIRE_DATE  set account expiration date to EXPIRE_DATE
  -f, --inactive INACTIVE       set password inactive after expiration
                                to INACTIVE
  -g, --gid GROUP               force use GROUP as new primary group
  -G, --groups GROUPS           new list of supplementary GROUPS
  -h, --help                    display this help message and exit
  -l, --login NEW_LOGIN         new value of the login name
  -L, --lock                    lock the user account
  -m, --move-home               move contents of the home directory to the
                                new location (use only with -d)
  -o, --non-unique              allow using duplicate (non-unique) UID
  -p, --password PASSWORD       use encrypted password for the new password
  -P, --prefix PREFIX_DIR       prefix directory where are located the /etc/* files
  -r, --remove                  remove the user from only the supplemental GROUPS
                                mentioned by the -G option without removing
                                the user from other groups
  -R, --root CHROOT_DIR         directory to chroot into
  -s, --shell SHELL             new login shell for the user account
  -u, --uid UID                 new UID for the user account
  -U, --unlock                  unlock the user account
  -v, --add-subuids FIRST-LAST  add range of subordinate uids
  -V, --del-subuids FIRST-LAST  remove range of subordinate uids
  -w, --add-subgids FIRST-LAST  add range of subordinate gids
  -W, --del-subgids FIRST-LAST  remove range of subordinate gids
  -Z, --selinux-user SEUSER     new SELinux user mapping for the user account

`;

type UsermodOption =
  | "append"
  | "badname"
  | "comment"
  | "home"
  | "expiredate"
  | "inactive"
  | "gid"
  | "groups"
  | "help"
  | "login"
  | "lock"
  | "move-home"
  | "non-unique"
  | "password"
  | "prefix"
  | "remove"
  | "root"
  | "shell"
  | "uid"
  | "unlock"
  | "add-subuids"
  | "del-subuids"
  | "add-subgids"
  | "del-subgids"
  | "selinux-user";

export const usermod = defineAccountCommand<UsermodOption>({
  name: "usermod",
  options: [
    flag("append", "a"),
    flag("badname", "b"),
    withValue("comment", "c"),
    withValue("home", "d"),
    withValue("expiredate", "e"),
    withValue("inactive", "f"),
    withValue("gid", "g"),
    withValue("groups", "G"),
    flag("help", "h"),
    withValue("login", "l"),
    flag("lock", "L"),
    flag("move-home", "m"),
    flag("non-unique", "o"),
    withValue("password", "p"),
    withValue("prefix", "P"),
    flag("remove", "r"),
    withValue("root", "R"),
    withValue("shell", "s"),
    withValue("uid", "u"),
    flag("unlock", "U"),
    withValue("add-subuids", "v"),
    withValue("del-subuids", "V"),
    withValue("add-subgids", "w"),
    withValue("del-subgids", "W"),
    withValue("selinux-user", "Z"),
  ],
  simulated: [
    "append",
    "comment",
    "gid",
    "groups",
    "help",
    "home",
    "lock",
    "login",
    "move-home",
    "remove",
    "shell",
    "uid",
    "unlock",
  ],
  usageErrorStatus: STATUS.usage,
  usage: () => USAGE,
  run: (invocation): CommandExit => {
    const { world, session, clock, options, operands, stdout, stderr } = invocation;
    const host = hostOf(world, session);
    const has = (id: UsermodOption): boolean => options.some((option) => option.id === id);
    if (has("help")) {
      stdout(USAGE);
      return { exitStatus: STATUS.success };
    }
    const [name] = operands;
    const needsOther =
      ((has("append") || has("remove")) && !has("groups")) ||
      (has("append") && has("remove")) ||
      (has("move-home") && !has("home")) ||
      (has("lock") && has("unlock"));
    if (name === undefined || operands.length > 1 || needsOther) {
      stderr(USAGE);
      return { exitStatus: STATUS.usage };
    }
    const user = findUser(host, name);
    if (user === undefined) {
      return fail(invocation, `user '${name}' does not exist`, STATUS.notFound);
    }
    const groupList = lastArgument(invocation, "groups");
    const listed = groupList === undefined ? undefined : readGroupList(invocation, groupList);
    if (groupList !== undefined && listed === undefined) {
      return { exitStatus: STATUS.notFound };
    }
    const changed = changedUser(invocation, user);
    if ("exitStatus" in changed) {
      return changed;
    }
    if (options.length === 0) {
      stderr(`${invocation.name}: no changes\n`);
      return { exitStatus: STATUS.success };
    }
    const changesIdentity =
      changed.name !== user.name || changed.uid !== user.uid || changed.home !== user.home;
    const refused =
      (changesIdentity ? busyError(invocation, user) : undefined) ??
      lockError(invocation, "passwd");
    if (refused !== undefined) {
      return refused;
    }
    const isMember = (groupName: string, isNow: boolean): boolean => {
      if (listed === undefined) {
        return isNow;
      }
      const isListed = listed.includes(groupName);
      return has("append") ? isNow || isListed : has("remove") ? isNow && !isListed : isListed;
    };
    const membership = withMembership(host.groups, user.name, (group) =>
      isMember(group.name, group.members.includes(user.name)),
    );
    const groups = membership.map((group) => ({
      ...group,
      members: group.members.map((member) => (member === user.name ? changed.name : member)),
    }));
    const users = withUser(host, user.name, changed);
    const next = changeAccounts(world, session, { users, groups }, clock.now());
    return withHomeChanges(invocation, next, user, changed, has("move-home"));
  },
});

/** `user` with the changes that the options ask for, or the error of an option. */
function changedUser(invocation: CommandInvocation<UsermodOption>, user: User): User | CommandExit {
  const { world, session, options, stderr } = invocation;
  const host = hostOf(world, session);
  const wrong =
    fieldError(invocation, "comment", lastArgument(invocation, "comment")) ??
    fieldError(invocation, "home directory", lastArgument(invocation, "home")) ??
    fieldError(invocation, "shell", lastArgument(invocation, "shell"));
  if (wrong !== undefined) {
    return wrong;
  }
  let changed = user;
  const name = lastArgument(invocation, "login");
  if (name !== undefined && name !== user.name) {
    if (!isValidAccountName(name)) {
      const message = `invalid user name '${name}': use --badname to ignore`;
      return fail(invocation, message, STATUS.badArgument);
    }
    if (findUser(host, name) !== undefined) {
      return fail(invocation, `user '${name}' already exists`, STATUS.nameInUse);
    }
    changed = { ...changed, name };
  }
  const uidText = lastArgument(invocation, "uid");
  if (uidText !== undefined) {
    const uid = parseId(uidText);
    if (uid === undefined) {
      return fail(invocation, `invalid user ID '${uidText}'`, STATUS.badArgument);
    }
    if (host.users.some((other) => other !== user && other.uid === uid)) {
      return fail(invocation, `UID '${String(uid)}' already exists`, STATUS.idInUse);
    }
    changed = { ...changed, uid: toUid(uid) };
  }
  const groupText = lastArgument(invocation, "gid");
  if (groupText !== undefined) {
    const id = parseId(groupText);
    const group =
      findGroup(host, groupText) ?? host.groups.find((candidate) => candidate.gid === id);
    if (group === undefined) {
      return fail(invocation, `group '${groupText}' does not exist`, STATUS.notFound);
    }
    changed = { ...changed, gid: group.gid };
  }
  const home = lastArgument(invocation, "home");
  if (home !== undefined) {
    changed = { ...changed, home };
  }
  const shell = lastArgument(invocation, "shell");
  if (shell !== undefined) {
    if (!isShellProgram(shell, invocation.isCommand)) {
      stderr(`${invocation.name}: Warning: missing or non-executable shell '${shell}'\n`);
    }
    changed = { ...changed, shell };
  }
  const comment = lastArgument(invocation, "comment");
  if (comment !== undefined) {
    changed = { ...changed, fullName: comment };
  }
  const password = passwordOf(user);
  if (options.some((option) => option.id === "lock") && !password.startsWith("!")) {
    changed = { ...changed, password: `!${password}` };
  }
  if (options.some((option) => option.id === "unlock") && password.startsWith("!")) {
    if (password === LOCKED_PASSWORD) {
      stderr(
        `${invocation.name}: unlocking the user's password would result in a passwordless account.\n` +
          "You should set a password with usermod -p to unlock this user's password.\n",
      );
    } else {
      changed = { ...changed, password: password.slice(1) };
    }
  }
  return changed;
}

/** The exit status if the home directory cannot move, `E_HOMEDIR`. */
const HOME_NOT_MOVED = 12;

/** Moves the home directory with `-m`, and gives its files to a new user ID. */
function withHomeChanges(
  invocation: CommandInvocation<UsermodOption>,
  world: World,
  before: User,
  after: User,
  moves: boolean,
): CommandExit {
  const { session, stdin } = invocation;
  let current = world;
  const run = (program: string, args: readonly string[]): void => {
    const child = invocation.runCommand({ name: program, args, world: current, session, stdin });
    current = child.kind === "exit" ? child.world : current;
  };
  if (moves && after.home !== before.home) {
    const parent = after.home.replace(/\/[^/]*\/*$/u, "") || "/";
    const problem = !pathExists(current, session, before.home)
      ? `The previous home directory (${before.home}) does not exist or is inaccessible. Move cannot be completed.`
      : pathExists(current, session, after.home)
        ? `directory ${after.home} exists`
        : !pathExists(current, session, parent)
          ? `cannot rename directory ${before.home} to ${after.home}`
          : undefined;
    if (problem !== undefined) {
      return { ...fail(invocation, problem, HOME_NOT_MOVED), world };
    }
    run("/usr/bin/mv", ["--", before.home, after.home]);
  }
  if (after.uid !== before.uid && pathExists(current, session, after.home)) {
    run("/usr/bin/chown", ["-R", String(after.uid), after.home]);
  }
  return { exitStatus: STATUS.success, world: current };
}

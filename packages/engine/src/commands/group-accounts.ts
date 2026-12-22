// The commands `groupadd`, `groupmod`, `groupdel` and `gpasswd` of shadow 4.17 (ADR 0188). The
// password of a group is not simulated.

import { changeAccounts, nextId, withMembership } from "../accounts";
import type { CommandInvocation, RegisteredCommand } from "../command-registry";
import { hostOf } from "../fs-tree";
import { toGid } from "../ids";
import type { CommandExit } from "../interpreter";
import { findGroup, findUser, type Group, type Host } from "../world";
import {
  defineAccountCommand,
  fail,
  isValidAccountName,
  lastArgument,
  lockError,
  parseId,
  STATUS,
} from "./account-tools";
import { flag, withValue } from "./system-options";

const GROUPADD_USAGE = `Usage: groupadd [options] GROUP

Options:
  -f, --force                   exit successfully if the group already exists,
                                and cancel -g if the GID is already used
  -g, --gid GID                 use GID for the new group
  -h, --help                    display this help message and exit
  -K, --key KEY=VALUE           override /etc/login.defs defaults
  -o, --non-unique              allow to create groups with duplicate
                                (non-unique) GID
  -p, --password PASSWORD       use this encrypted password for the new group
  -r, --system                  create a system account
  -R, --root CHROOT_DIR         directory to chroot into
  -P, --prefix PREFIX_DIR       directory prefix
  -U, --users USERS             list of user members of this group

`;

const GROUPMOD_USAGE = `Usage: groupmod [options] GROUP

Options:
  -a, --append                  append the users mentioned by -U option to the group
                                without removing existing user members
  -g, --gid GID                 change the group ID to GID
  -h, --help                    display this help message and exit
  -n, --new-name NEW_GROUP      change the name to NEW_GROUP
  -o, --non-unique              allow to use a duplicate (non-unique) GID
  -p, --password PASSWORD       change the password to this (encrypted)
                                PASSWORD
  -R, --root CHROOT_DIR         directory to chroot into
  -P, --prefix PREFIX_DIR       prefix directory where are located the /etc/* files
  -U, --users USERS             list of user members of this group

`;

const GROUPDEL_USAGE = `Usage: groupdel [options] GROUP

Options:
  -h, --help                    display this help message and exit
  -R, --root CHROOT_DIR         directory to chroot into
  -P, --prefix PREFIX_DIR       prefix directory where are located the /etc/* files
  -f, --force                   delete group even if it is the primary group of a user

`;

const GPASSWD_USAGE = `Usage: gpasswd [option] GROUP

Options:
  -a, --add USER                add USER to GROUP
  -d, --delete USER             remove USER from GROUP
  -h, --help                    display this help message and exit
  -Q, --root CHROOT_DIR         directory to chroot into
  -r, --delete-password         remove the GROUP's password
  -R, --restrict                restrict access to GROUP to its members
  -M, --members USER,...        set the list of members of GROUP
  -A, --administrators ADMIN,...
                                set the list of administrators for GROUP
Except for the -A and -M options, the options cannot be combined.
`;

/** The one operand of the command and its host, or the exit after `--help` or a usage error. */
function oneGroup(
  invocation: CommandInvocation,
  usage: string,
): { readonly host: Host; readonly name: string } | CommandExit {
  const { world, session, options, operands, stdout, stderr } = invocation;
  if (options.some(({ id }) => id === "help")) {
    stdout(usage);
    return { exitStatus: STATUS.success };
  }
  const [name] = operands;
  if (name === undefined || operands.length > 1) {
    stderr(usage);
    return { exitStatus: STATUS.usage };
  }
  return { host: hostOf(world, session), name };
}

/** The exit of a command that changed the groups of the host. */
function withGroups(
  { world, session, clock }: CommandInvocation,
  groups: readonly Group[],
): CommandExit {
  return {
    exitStatus: STATUS.success,
    world: changeAccounts(world, session, { groups }, clock.now()),
  };
}

const ROOT_OPTIONS = [withValue("root", "R"), withValue("prefix", "P")] as const;

export const groupadd: RegisteredCommand = defineAccountCommand({
  name: "groupadd",
  options: [
    flag("force", "f"),
    withValue("gid", "g"),
    flag("help", "h"),
    withValue("key", "K"),
    flag("non-unique", "o"),
    withValue("password", "p"),
    flag("system", "r"),
    withValue("users", "U"),
    ...ROOT_OPTIONS,
  ],
  simulated: ["force", "gid", "help", "system"],
  usageErrorStatus: STATUS.usage,
  usage: () => GROUPADD_USAGE,
  run: (invocation) => {
    const gidText = lastArgument(invocation, "gid");
    const wanted = gidText === undefined ? undefined : parseId(gidText);
    if (gidText !== undefined && wanted === undefined) {
      return fail(invocation, `invalid group ID '${gidText}'`, STATUS.badArgument);
    }
    const target = oneGroup(invocation, GROUPADD_USAGE);
    if ("exitStatus" in target) {
      return target;
    }
    const { host, name } = target;
    const has = (id: string): boolean => invocation.options.some((option) => option.id === id);
    if (!isValidAccountName(name)) {
      return fail(invocation, `'${name}' is not a valid group name`, STATUS.badArgument);
    }
    if (findGroup(host, name) !== undefined) {
      return has("force")
        ? { exitStatus: STATUS.success }
        : fail(invocation, `group '${name}' already exists`, STATUS.nameInUse);
    }
    const gids = host.groups.map((group) => Number(group.gid));
    const isTaken = wanted !== undefined && gids.includes(wanted);
    if (isTaken && !has("force")) {
      return fail(invocation, `GID '${String(wanted)}' already exists`, STATUS.idInUse);
    }
    const gid = wanted === undefined || isTaken ? nextId(gids, has("system")) : wanted;
    return (
      lockError(invocation, "group") ??
      withGroups(invocation, [...host.groups, { name, gid: toGid(gid), members: [] }])
    );
  },
});

export const groupmod: RegisteredCommand = defineAccountCommand({
  name: "groupmod",
  options: [
    flag("append", "a"),
    withValue("gid", "g"),
    flag("help", "h"),
    withValue("new-name", "n"),
    flag("non-unique", "o"),
    withValue("password", "p"),
    withValue("users", "U"),
    ...ROOT_OPTIONS,
  ],
  simulated: ["gid", "help", "new-name"],
  usageErrorStatus: STATUS.usage,
  usage: () => GROUPMOD_USAGE,
  run: (invocation) => {
    const { world, session, clock } = invocation;
    const gidText = lastArgument(invocation, "gid");
    const gid = gidText === undefined ? undefined : parseId(gidText);
    if (gidText !== undefined && gid === undefined) {
      return fail(invocation, `invalid group ID '${gidText}'`, STATUS.badArgument);
    }
    const target = oneGroup(invocation, GROUPMOD_USAGE);
    if ("exitStatus" in target) {
      return target;
    }
    const { host, name } = target;
    const group = findGroup(host, name);
    if (group === undefined) {
      return fail(invocation, `group '${name}' does not exist`, STATUS.notFound);
    }
    if (gid !== undefined && host.groups.some((other) => other !== group && other.gid === gid)) {
      return fail(invocation, `GID '${String(gid)}' already exists`, STATUS.idInUse);
    }
    const newName = lastArgument(invocation, "new-name") ?? name;
    if (newName !== name) {
      if (!isValidAccountName(newName)) {
        return fail(invocation, `invalid group name '${newName}'`, STATUS.badArgument);
      }
      if (findGroup(host, newName) !== undefined) {
        return fail(invocation, `group '${newName}' already exists`, STATUS.nameInUse);
      }
    }
    const locked = lockError(invocation, "group");
    if (locked !== undefined) {
      return locked;
    }
    const changed = { ...group, name: newName, gid: gid === undefined ? group.gid : toGid(gid) };
    const groups = host.groups.map((other) => (other === group ? changed : other));
    // Users with the group as their primary group follow it.
    const users = host.users.map((user) =>
      user.gid === group.gid ? { ...user, gid: changed.gid } : user,
    );
    return {
      exitStatus: STATUS.success,
      world: changeAccounts(world, session, { users, groups }, clock.now()),
    };
  },
});

export const groupdel: RegisteredCommand = defineAccountCommand({
  name: "groupdel",
  options: [flag("help", "h"), flag("force", "f"), ...ROOT_OPTIONS],
  simulated: ["force", "help"],
  usageErrorStatus: STATUS.usage,
  usage: () => GROUPDEL_USAGE,
  run: (invocation) => {
    const target = oneGroup(invocation, GROUPDEL_USAGE);
    if ("exitStatus" in target) {
      return target;
    }
    const { host, name } = target;
    const group = findGroup(host, name);
    if (group === undefined) {
      return fail(invocation, `group '${name}' does not exist`, STATUS.notFound);
    }
    const user = host.users.find(({ gid }) => gid === group.gid);
    if (user !== undefined && !invocation.options.some(({ id }) => id === "force")) {
      const message = `cannot remove the primary group of user '${user.name}'`;
      return fail(invocation, message, STATUS.inUse);
    }
    return (
      lockError(invocation, "group") ??
      withGroups(
        invocation,
        host.groups.filter((other) => other !== group),
      )
    );
  },
});

/** The exit statuses of `gpasswd`. */
const NOT_PERMITTED = 1;

export const gpasswd: RegisteredCommand = defineAccountCommand({
  name: "gpasswd",
  options: [
    withValue("add", "a"),
    withValue("administrators", "A"),
    withValue("delete", "d"),
    flag("help", "h"),
    withValue("members", "M"),
    withValue("root", "Q"),
    flag("delete-password", "r"),
    flag("restrict", "R"),
  ],
  simulated: ["add", "delete", "help", "members"],
  usageErrorStatus: STATUS.usage,
  usage: () => GPASSWD_USAGE,
  run: (invocation) => {
    const { session, options, stdout, stderr } = invocation;
    const target = oneGroup(invocation, GPASSWD_USAGE);
    if ("exitStatus" in target) {
      return target;
    }
    const { host, name } = target;
    const [option] = options;
    if (options.length > 1) {
      stderr(GPASSWD_USAGE);
      return { exitStatus: STATUS.usage };
    }
    const names = option?.id === "members" ? (option.argument ?? "").split(",") : [];
    const users = option?.id === "members" ? names.filter(Boolean) : [option?.argument ?? ""];
    const unknown =
      option === undefined ? undefined : users.find((user) => findUser(host, user) === undefined);
    if (unknown !== undefined) {
      return fail(invocation, `user '${unknown}' does not exist`, STATUS.badArgument);
    }
    const group = findGroup(host, name);
    if (group === undefined) {
      return fail(invocation, `group '${name}' does not exist in /etc/group`, NOT_PERMITTED);
    }
    if (session.credentials.uid !== 0) {
      return fail(invocation, "Permission denied.", NOT_PERMITTED);
    }
    const [user = ""] = users;
    switch (option?.id) {
      case "add":
        stdout(`Adding user ${user} to group ${name}\n`);
        return withGroups(
          invocation,
          withMembership(
            host.groups,
            user,
            (other) => other === group || other.members.includes(user),
          ),
        );
      case "delete":
        stdout(`Removing user ${user} from group ${name}\n`);
        if (!group.members.includes(user)) {
          return fail(
            invocation,
            `user '${user}' is not a member of '${name}'`,
            STATUS.badArgument,
          );
        }
        return withGroups(
          invocation,
          withMembership(
            host.groups,
            user,
            (other) => other !== group && other.members.includes(user),
          ),
        );
      case "members":
        return withGroups(
          invocation,
          host.groups.map((other) => (other === group ? { ...group, members: users } : other)),
        );
      case "administrators":
      case "delete-password":
      case "help":
      case "restrict":
      case "root":
      case undefined:
        // Without an option, `gpasswd` asks for a password of the group.
        return { stop: { key: "command-not-simulated" } };
    }
  },
});

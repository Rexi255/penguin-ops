// Debian's own commands `adduser`, `addgroup`, `deluser` and `delgroup` 3.152 (ADR 0188): friendlier
// than `useradd`, they make the home directory and ask for the password and the full name.

import { changeAccounts, withMembership, withUser } from "../accounts";
import type { CommandInvocation, RegisteredCommand } from "../command-registry";
import { hostOf } from "../fs-tree";
import { toGid, toUid } from "../ids";
import type { CommandContext, CommandResult } from "../interpreter";
import { findGroup, findUser, type Group, type User, type World } from "../world";
import { lastArgument, parseId } from "./account-tools";
import { createHome, pathExists } from "./home-directory";
import { changePassword } from "./passwd";
import { askLine } from "./passwords";
import { UnansweredQuestion, unansweredStop } from "./question";
import { defineUsageCommand, flag, notSimulated, withValue } from "./system-options";

const FAILURE = 1;

/** `FIRST_UID` and `LAST_UID` of Debian's `/etc/adduser.conf`. */
const FIRST_ID = 1000;
const LAST_ID = 59999;

/** The group that every new person gets, `EXTRA_GROUPS`. */
const EXTRA_GROUP = "users";

const NAME = /^[a-z][-a-z0-9_]*\$?$/u;

function info({ stdout }: CommandContext, message: string): void {
  stdout(`info: ${message}\n`);
}

function fatal({ stderr }: CommandContext, message: string): CommandResult {
  stderr(`fatal: ${message}\n`);
  return { exitStatus: FAILURE };
}

const USAGE_HINT = "Try the manual page adduser(8) for its options.\n";

/** The first ID that neither a user nor a group has. */
function freeId(users: readonly User[], groups: readonly Group[]): number {
  const used = new Set<number>([...users.map(({ uid }) => uid), ...groups.map(({ gid }) => gid)]);
  let id = FIRST_ID;
  while (used.has(id) && id < LAST_ID) {
    id += 1;
  }
  return id;
}

/** Runs `body`, which may ask questions that nobody can answer. */
function withQuestions(world: World, body: () => CommandResult): CommandResult {
  try {
    return body();
  } catch (failure) {
    if (failure instanceof UnansweredQuestion) {
      return unansweredStop(world);
    }
    throw failure;
  }
}

function invalidName(context: CommandContext, kind: "user" | "group"): CommandResult {
  return fatal(
    context,
    `Please enter a ${kind}name matching the regular expression\n` +
      "            configured via the NAME_REGEX configuration variable.  Use the `--allow-bad-names'\n" +
      "            option to relax this check or reconfigure NAME_REGEX in configuration.",
  );
}

export const adduser: RegisteredCommand = defineUsageCommand({
  name: "adduser",
  options: [
    withValue("comment", undefined),
    withValue("comment", undefined, "gecos"),
    flag("disabled-login", undefined),
    flag("disabled-password", undefined),
    flag("group", undefined),
    flag("help", "h"),
    withValue("home", undefined),
    withValue("ingroup", undefined),
    flag("no-create-home", undefined),
    withValue("shell", undefined),
    flag("system", undefined),
    withValue("uid", undefined),
    withValue("gid", undefined),
    flag("quiet", "q"),
    flag("version", "v"),
  ],
  simulated: ["comment", "disabled-password", "home", "ingroup", "no-create-home", "shell", "uid"],
  usageErrorStatus: FAILURE,
  usage: () => USAGE_HINT,
  run: (invocation) => {
    const { session, operands } = invocation;
    if (session.credentials.uid !== 0) {
      return fatal(invocation, "Only root may add a user or group to the system.");
    }
    if (operands.length > 2) {
      return fatal(invocation, "Only one or two names allowed.");
    }
    const [name, group] = operands;
    return group === undefined || name === undefined
      ? withQuestions(invocation.world, () => addPerson(invocation, name))
      : addMember(invocation, name, group);
  },
});

/** `adduser USER GROUP`. */
function addMember(context: CommandContext, name: string, groupName: string): CommandResult {
  const { world, session, clock } = context;
  const host = hostOf(world, session);
  if (findUser(host, name) === undefined) {
    return fatal(context, `The user \`${name}' does not exist.`);
  }
  const group = findGroup(host, groupName);
  if (group === undefined) {
    return fatal(context, `The group \`${groupName}' does not exist.`);
  }
  if (group.members.includes(name)) {
    info(context, `The user \`${name}' is already a member of \`${groupName}'.`);
    return { exitStatus: 0 };
  }
  info(context, `Adding user \`${name}' to group \`${groupName}' ...`);
  const groups = withMembership(
    host.groups,
    name,
    (other) => other === group || other.members.includes(name),
  );
  return { exitStatus: 0, world: changeAccounts(world, session, { groups }, clock.now()) };
}

type AdduserOption =
  | "comment"
  | "disabled-login"
  | "disabled-password"
  | "group"
  | "help"
  | "home"
  | "ingroup"
  | "no-create-home"
  | "shell"
  | "system"
  | "uid"
  | "gid"
  | "quiet"
  | "version";

/** `adduser [USER]`: a new account with group, home directory, password and full name. */
function addPerson(
  invocation: CommandInvocation<AdduserOption>,
  operand: string | undefined,
): CommandResult {
  const { world, session, clock, options, stdout } = invocation;
  const host = hostOf(world, session);
  const has = (id: AdduserOption): boolean => options.some((option) => option.id === id);
  const name = operand ?? askLine(invocation, "Enter a username to add: ", false) ?? "";
  if (!NAME.test(name)) {
    return invalidName(invocation, "user");
  }
  if (findUser(host, name) !== undefined) {
    return fatal(invocation, `The user \`${name}' already exists.`);
  }
  const inGroup = lastArgument(invocation, "ingroup");
  const existing = inGroup === undefined ? undefined : findGroup(host, inGroup);
  if (inGroup !== undefined && existing === undefined) {
    return fatal(invocation, `The group \`${inGroup}' does not exist.`);
  }
  if (inGroup === undefined && findGroup(host, name) !== undefined) {
    return fatal(invocation, `The group \`${name}' already exists.`);
  }
  const uidText = lastArgument(invocation, "uid");
  const wanted = uidText === undefined ? undefined : parseId(uidText);
  if (uidText !== undefined && wanted === undefined) {
    return notSimulated("--uid");
  }
  if (wanted !== undefined && host.users.some(({ uid }) => uid === wanted)) {
    return fatal(invocation, `The UID ${String(wanted)} is already in use.`);
  }
  const id = wanted ?? freeId(host.users, host.groups);
  const now = clock.now();
  info(invocation, `Adding user \`${name}' ...`);
  if (wanted === undefined) {
    info(invocation, `Selecting UID/GID from range ${String(FIRST_ID)} to ${String(LAST_ID)} ...`);
  }
  const group: Group = existing ?? { name, gid: toGid(id), members: [] };
  if (existing === undefined) {
    info(invocation, `Adding new group \`${name}' (${String(id)}) ...`);
  }
  const groupLabel = `${group.name} (${String(group.gid)})`;
  info(invocation, `Adding new user \`${name}' (${String(id)}) with group \`${groupLabel}' ...`);
  const home = lastArgument(invocation, "home") ?? `/home/${name}`;
  let user: User = {
    name,
    uid: toUid(id),
    gid: group.gid,
    home,
    shell: lastArgument(invocation, "shell") ?? "/bin/bash",
  };
  const groups = existing === undefined ? [...host.groups, group] : host.groups;
  let current = changeAccounts(world, session, { users: [...host.users, user], groups }, now);
  if (has("no-create-home")) {
    info(invocation, `Not creating \`${home}'.`);
  } else if (pathExists(current, session, home)) {
    invocation.stderr(
      `warn: The home directory \`${home}' already exists.  Not touching this directory.\n`,
    );
  } else {
    info(invocation, `Creating home directory \`${home}' ...`);
    current = createHome(current, session, user, now);
    if (pathExists(current, session, "/etc/skel")) {
      info(invocation, "Copying files from `/etc/skel' ...");
    }
  }
  if (!has("disabled-password")) {
    current = askUntilPassword({ ...invocation, world: current }, name);
  }
  user = findUser(hostOf(current, session), name) ?? user;
  const comment = lastArgument(invocation, "comment");
  if (comment !== undefined) {
    user = { ...user, fullName: comment };
  } else {
    stdout(
      `Changing the user information for ${name}\nEnter the new value, or press ENTER for the default\n`,
    );
    user = { ...user, fullName: askDetails(invocation) };
  }
  const changedHost = hostOf(current, session);
  const users = withUser(changedHost, name, user);
  let members = changedHost.groups;
  if (findGroup(changedHost, EXTRA_GROUP) !== undefined && group.name !== EXTRA_GROUP) {
    info(
      invocation,
      `Adding new user \`${name}' to supplemental / extra groups \`${EXTRA_GROUP}' ...`,
    );
    info(invocation, `Adding user \`${name}' to group \`${EXTRA_GROUP}' ...`);
    members = withMembership(members, name, (other) => other.name === EXTRA_GROUP);
  }
  return {
    exitStatus: 0,
    world: changeAccounts(current, session, { users, groups: members }, now),
  };
}

/** Asks for the password like `passwd`, again as long as the answer to `Try again?` is yes. */
function askUntilPassword(context: CommandContext, name: string): World {
  const { world, session } = context;
  for (;;) {
    const user = findUser(hostOf(world, session), name);
    if (user === undefined) {
      return world;
    }
    const changed = changePassword({ ...context, name: "passwd" }, user);
    if ("exitStatus" in changed && changed.exitStatus === 0) {
      return changed.world ?? world;
    }
    if (!/^y/iu.test(askLine(context, "Try again? [y/N] ", false) ?? "")) {
      return world;
    }
  }
}

/** The questions of `chfn`, until the player says that the answers are right. */
function askDetails(context: CommandContext): string {
  const labels = ["Full Name", "Room Number", "Work Phone", "Home Phone", "Other"];
  let values = labels.map(() => "");
  for (;;) {
    values = labels.map((label, index) => {
      const before = values[index] ?? "";
      const answer = askLine(context, `\t${label} [${before}]: `, false);
      return answer === undefined || answer === "" ? before : answer.replace(/[:,\n]/gu, "");
    });
    const answer = askLine(context, "Is the information correct? [Y/n] ", false) ?? "";
    if (!/^n/iu.test(answer)) {
      return values.some((value) => value !== "") ? values.join(",") : ",,,";
    }
  }
}

export const addgroup: RegisteredCommand = defineUsageCommand({
  name: "addgroup",
  options: [
    withValue("gid", undefined),
    flag("system", undefined),
    flag("help", "h"),
    flag("quiet", "q"),
  ],
  simulated: ["gid"],
  usageErrorStatus: FAILURE,
  usage: () => USAGE_HINT,
  run: (invocation) => {
    const { world, session, clock, operands } = invocation;
    const host = hostOf(world, session);
    if (session.credentials.uid !== 0) {
      return fatal(invocation, "Only root may add a user or group to the system.");
    }
    const [name, second] = operands;
    if (name === undefined || operands.length > 2) {
      return fatal(invocation, "Only one or two names allowed.");
    }
    if (second !== undefined) {
      return addMember(invocation, name, second);
    }
    if (!NAME.test(name)) {
      return invalidName(invocation, "group");
    }
    if (findGroup(host, name) !== undefined) {
      return fatal(invocation, `The group \`${name}' already exists.`);
    }
    const gidText = lastArgument(invocation, "gid");
    const wanted = gidText === undefined ? undefined : parseId(gidText);
    if (gidText !== undefined && wanted === undefined) {
      return notSimulated("--gid");
    }
    if (wanted !== undefined && host.groups.some(({ gid }) => gid === wanted)) {
      return fatal(invocation, `The GID ${String(wanted)} is already in use.`);
    }
    if (wanted === undefined) {
      info(invocation, `Selecting GID from range ${String(FIRST_ID)} to ${String(LAST_ID)} ...`);
    }
    const gid = wanted ?? freeId([], host.groups);
    info(invocation, `Adding group \`${name}' (GID ${String(gid)}) ...`);
    const groups = [...host.groups, { name, gid: toGid(gid), members: [] }];
    return { exitStatus: 0, world: changeAccounts(world, session, { groups }, clock.now()) };
  },
});

/** `deluser USER GROUP` and `delgroup USER GROUP`. */
function removeMember(context: CommandContext, name: string, groupName: string): CommandResult {
  const { world, session, clock } = context;
  const host = hostOf(world, session);
  const user = findUser(host, name);
  if (user === undefined) {
    return fatal(context, `The user \`${name}' does not exist.`);
  }
  const group = findGroup(host, groupName);
  if (group === undefined) {
    return fatal(context, `The group \`${groupName}' does not exist.`);
  }
  if (user.gid === group.gid) {
    return fatal(context, "You may not remove the user from their primary group.");
  }
  if (!group.members.includes(name)) {
    return fatal(context, `The user \`${name}' is not a member of group \`${groupName}'.`);
  }
  info(context, `Removing user \`${name}' from group \`${groupName}' ...`);
  const groups = withMembership(
    host.groups,
    name,
    (other) => other !== group && other.members.includes(name),
  );
  return { exitStatus: 0, world: changeAccounts(world, session, { groups }, clock.now()) };
}

const NOT_ROOT = "Only root may remove a user or group from the system.";

export const deluser: RegisteredCommand = defineUsageCommand({
  name: "deluser",
  options: [
    flag("remove-home", undefined),
    flag("remove-all-files", undefined),
    flag("backup", undefined),
    flag("group", undefined),
    flag("system", undefined),
    flag("help", "h"),
    flag("quiet", "q"),
  ],
  simulated: ["remove-home"],
  usageErrorStatus: FAILURE,
  usage: () => USAGE_HINT.replace("adduser", "deluser"),
  run: (invocation) => {
    const { world, session, options, operands, stdin } = invocation;
    if (session.credentials.uid !== 0) {
      return fatal(invocation, NOT_ROOT);
    }
    const [name, group] = operands;
    if (name === undefined || operands.length > 2) {
      return fatal(invocation, "Only one or two names allowed.");
    }
    if (group !== undefined) {
      return removeMember(invocation, name, group);
    }
    if (findUser(hostOf(world, session), name) === undefined) {
      return fatal(invocation, `The user \`${name}' does not exist.`);
    }
    const user = findUser(hostOf(world, session), name);
    let current = world;
    if (options.length > 0 && user !== undefined) {
      info(invocation, "Looking for files to backup/remove ...");
      info(invocation, "Removing files ...");
      const args = ["-rf", "--", user.home];
      const removed = invocation.runCommand({ name: "/usr/bin/rm", args, world, session, stdin });
      current = removed.kind === "exit" ? removed.world : world;
    }
    info(invocation, "Removing crontab ...");
    info(invocation, `Removing user \`${name}' ...`);
    const child = { name: "/usr/sbin/userdel", args: [name], world: current, session, stdin };
    const removed = invocation.runCommand(child);
    switch (removed.kind) {
      case "stop":
        return removed.stop;
      case "not-found":
        throw new Error("the game simulates userdel");
      case "exit":
        if (removed.exitStatus !== 0) {
          const status = String(removed.exitStatus);
          return {
            ...fatal(
              invocation,
              `\`/sbin/userdel ${name}' returned error code ${status}. Exiting.`,
            ),
            world: removed.world,
          };
        }
        return { exitStatus: 0, world: removed.world };
    }
  },
});

export const delgroup: RegisteredCommand = defineUsageCommand({
  name: "delgroup",
  options: [
    flag("only-if-empty", undefined),
    flag("system", undefined),
    flag("help", "h"),
    flag("quiet", "q"),
  ],
  simulated: [],
  usageErrorStatus: FAILURE,
  usage: () => USAGE_HINT.replace("adduser", "deluser"),
  run: (invocation) => {
    const { world, session, clock, operands } = invocation;
    const host = hostOf(world, session);
    if (session.credentials.uid !== 0) {
      return fatal(invocation, NOT_ROOT);
    }
    const [name, second] = operands;
    if (name === undefined || operands.length > 2) {
      return fatal(invocation, "Only one or two names allowed.");
    }
    if (second !== undefined) {
      return removeMember(invocation, name, second);
    }
    const group = findGroup(host, name);
    if (group === undefined) {
      return fatal(invocation, `The group \`${name}' does not exist.`);
    }
    const user = host.users.find(({ gid }) => gid === group.gid);
    if (user !== undefined) {
      return fatal(invocation, `\`${user.name}' still has \`${name}' as their primary group!`);
    }
    info(invocation, `Removing group \`${name}' ...`);
    const groups = host.groups.filter((other) => other !== group);
    return { exitStatus: 0, world: changeAccounts(world, session, { groups }, clock.now()) };
  },
});
